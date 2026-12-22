import {
  createEvent,
  serviceHeartbeat,
  type EventDefinition,
} from "@britain-power/events";
import { connect, headers, type NatsConnection } from "@nats-io/transport-node";
import { z } from "zod";
import { consumeEvents, lastEvent, openEventStream, type Durable, type Log } from "./jetstream.ts";

import { currentTraceId, SpanKind, startTracing, traceHeaders, withSpan } from "./tracing.ts";

export { pollEvery } from "./poll.ts";
export { fromLondonTime } from "./time.ts";
export { SpanKind, traceFrom, withSpan } from "./tracing.ts";
export type { Log };

const configSchema = z.object({
  NATS_URL: z.string().default("nats://localhost:4222"),
  HEARTBEAT_INTERVAL_MS: z.coerce.number().int().positive().default(10_000),
});

type Event<Type extends string, Data extends z.ZodType> = z.infer<
  EventDefinition<Type, Data>["schema"]
>;

export interface ServiceContext {
  name: string;
  nats: NatsConnection;
  /**
   * Validate `data` against the event's contract and publish it.
   * For durable events, resolves once the server has stored the event.
   * `dedupeKey` names the fact being reported: publishing the same key twice
   * within the stream's duplicate window stores it once.
   */
  publish<Type extends string, Data extends z.ZodType>(
    def: EventDefinition<Type, Data>,
    data: z.input<Data>,
    options?: { dedupeKey?: string },
  ): Promise<void>;
  /** The most recent stored event of a durable type, or null. */
  lastEvent<Type extends string, Data extends z.ZodType>(
    def: EventDefinition<Type, Data>,
  ): Promise<Event<Type, Data> | null>;
  /**
   * Receive every stored event of a durable type, at least once, resuming
   * where this service last stopped. Resolves when the service is stopping.
   */
  consume<Type extends string, Data extends z.ZodType>(
    def: EventDefinition<Type, Data>,
    handler: (event: Event<Type, Data>) => Promise<void>,
  ): Promise<void>;
  log: Log;
  /**
   * Record that something is going wrong (or, with null, that it has
   * recovered). Current problems are sent with every heartbeat.
   */
  reportProblem(check: string, problem: string | null): void;
  /** Aborted when the service is asked to stop. */
  signal: AbortSignal;
}

/**
 * The part every service shares: connect to the bus, publish a heartbeat,
 * and shut down cleanly on SIGINT/SIGTERM. `start` holds the service's own work.
 */
export async function runService(
  name: string,
  start?: (ctx: ServiceContext) => void | Promise<void>,
): Promise<void> {
  const config = configSchema.parse(process.env);
  const instanceId = crypto.randomUUID();
  const startedAt = new Date();
  const stop = new AbortController();

  const stopTracing = startTracing(name);
  const problems = new Map<string, string>();

  // The trace id ties a log line to the same work seen in other services.
  const log: Log = (message, fields) =>
    console.log(
      JSON.stringify({
        time: new Date().toISOString(),
        service: name,
        message,
        traceId: currentTraceId(),
        ...fields,
      }),
    );

  const nats = await connect({
    servers: config.NATS_URL,
    name,
    // Keep retrying: the bus being briefly down should not kill the service.
    waitOnFirstConnect: true,
    maxReconnectAttempts: -1,
  });
  log("connected", { nats: nats.getServer(), instanceId });

  // Opened on first use, so services with no durable events never touch it.
  let stream: Promise<Durable> | undefined;
  const durable = () => (stream ??= openEventStream(nats));

  const ctx: ServiceContext = {
    name,
    nats,
    log,
    signal: stop.signal,
    reportProblem: (check, problem) => {
      if (problem === null) problems.delete(check);
      else problems.set(check, problem);
    },
    publish: async (def, data, options) => {
      const event = createEvent(def, name, data);
      const body = JSON.stringify(event);
      if (!def.durable) {
        nats.publish(def.subject, body);
        return;
      }
      const { js } = await durable();
      const msgID = options?.dedupeKey ? `${def.type}:${options.dedupeKey}` : event.id;
      await withSpan(`publish ${def.type}`, { kind: SpanKind.PRODUCER }, async () => {
        const traced = headers();
        for (const [key, value] of Object.entries(traceHeaders())) traced.set(key, value);
        await js.publish(def.subject, body, { msgID, headers: traced });
      });
    },
    lastEvent: async (def) => lastEvent(await durable(), def),
    consume: async (def, handler) =>
      consumeEvents(
        await durable(),
        def,
        {
          name: `${name}-${def.type.replaceAll(".", "-")}`,
          signal: stop.signal,
          log,
          reportProblem: ctx.reportProblem,
        },
        handler,
      ),
  };

  const beat = () =>
    void ctx.publish(serviceHeartbeat, {
      service: name,
      instanceId,
      startedAt: startedAt.toISOString(),
      uptimeSeconds: Math.round((Date.now() - startedAt.getTime()) / 1000),
      problems: [...problems.values()],
    });
  beat();
  const timer = setInterval(beat, config.HEARTBEAT_INTERVAL_MS);

  const shutdown = async (reason: string) => {
    if (stop.signal.aborted) return;
    log("stopping", { reason });
    stop.abort();
    clearInterval(timer);
    // drain() flushes anything still buffered before closing.
    await nats.drain();
  };
  process.once("SIGINT", () => void shutdown("SIGINT"));
  process.once("SIGTERM", () => void shutdown("SIGTERM"));

  try {
    await start?.(ctx);
  } catch (error) {
    if (!stop.signal.aborted) {
      log("start failed", { error: String(error) });
      process.exitCode = 1;
      await shutdown("start failed");
    }
  }

  const error = await nats.closed();
  if (error) {
    log("connection closed with error", { error: String(error) });
    process.exitCode = 1;
  }
  await stopTracing().catch(() => {});
  log("stopped");
}
