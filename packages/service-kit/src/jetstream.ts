import { EVENT_STREAM, parseEvent, type EventDefinition } from "@britain-power/events";
import {
  AckPolicy,
  jetstream,
  jetstreamManager,
  StorageType,
  type JetStreamClient,
  type JetStreamManager,
} from "@nats-io/jetstream";
import { nanos, type NatsConnection } from "@nats-io/transport-node";
import type { z } from "zod";
import { SpanKind, traceFrom, withSpan } from "./tracing.ts";

export type Log = (message: string, fields?: Record<string, unknown>) => void;

/** Longest wait before a failed message is redelivered. */
const MAX_RETRY_DELAY_MS = 30_000;

export interface Durable {
  js: JetStreamClient;
  jsm: JetStreamManager;
}

/** Create the event stream if it is missing, or bring its settings up to date. */
export async function openEventStream(nats: NatsConnection): Promise<Durable> {
  const jsm = await jetstreamManager(nats);
  const config = {
    name: EVENT_STREAM.name,
    subjects: [...EVENT_STREAM.subjects],
    storage: StorageType.File,
    max_age: nanos(EVENT_STREAM.maxAgeMs),
    duplicate_window: nanos(EVENT_STREAM.duplicateWindowMs),
  };
  try {
    await jsm.streams.add(config);
  } catch {
    // Already exists with older settings.
    await jsm.streams.update(EVENT_STREAM.name, config);
  }
  return { js: jetstream(nats), jsm };
}

/** The most recent stored event of this type, or null if there is none. */
export async function lastEvent<Type extends string, Data extends z.ZodType>(
  { jsm }: Durable,
  def: EventDefinition<Type, Data>,
): Promise<z.infer<EventDefinition<Type, Data>["schema"]> | null> {
  const stored = await jsm.streams.getMessage(EVENT_STREAM.name, {
    last_by_subj: def.subject,
  });
  return stored ? parseEvent(def, stored.string()) : null;
}

/**
 * Deliver each stored event of one type to `handler`, at least once.
 * The server remembers this consumer's position under `name`, so a restarted
 * service resumes where it stopped. Because delivery is at-least-once,
 * `handler` must be safe to run twice for the same event.
 */
export async function consumeEvents<Type extends string, Data extends z.ZodType>(
  { js, jsm }: Durable,
  def: EventDefinition<Type, Data>,
  options: {
    name: string;
    signal: AbortSignal;
    log: Log;
    reportProblem(check: string, problem: string | null): void;
  },
  handler: (event: z.infer<EventDefinition<Type, Data>["schema"]>) => Promise<void>,
): Promise<void> {
  const { name, signal, log, reportProblem } = options;
  const check = `handle ${def.type}`;
  await jsm.consumers.add(EVENT_STREAM.name, {
    durable_name: name,
    ack_policy: AckPolicy.Explicit,
    filter_subject: def.subject,
  });
  const consumer = await js.consumers.get(EVENT_STREAM.name, name);
  const messages = await consumer.consume();
  signal.addEventListener("abort", () => void messages.close(), { once: true });

  for await (const message of messages) {
    let event;
    try {
      event = parseEvent(def, message.string());
    } catch (error) {
      // Retrying cannot fix a malformed message, so stop redelivery.
      log("discarding invalid event", { seq: message.seq, error: String(error) });
      message.term("invalid event");
      continue;
    }
    try {
      // Continue the trace the publisher started, carried in the message headers.
      await withSpan(
        check,
        { kind: SpanKind.CONSUMER, parent: traceFrom((key) => message.headers?.get(key)) },
        () => handler(event),
      );
      message.ack();
      reportProblem(check, null);
    } catch (error) {
      const attempt = message.info.deliveryCount;
      const delayMs = Math.min(MAX_RETRY_DELAY_MS, 1000 * 2 ** (attempt - 1));
      log("handler failed, will retry", { seq: message.seq, attempt, delayMs, error: String(error) });
      reportProblem(check, `Could not process ${def.type}: ${String(error)}`);
      message.nak(delayMs);
    }
  }
}
