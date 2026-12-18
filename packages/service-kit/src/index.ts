import {
  createEvent,
  serviceHeartbeat,
  type EventDefinition,
} from "@britain-power/events";
import { connect, type NatsConnection } from "@nats-io/transport-node";
import { z } from "zod";

const configSchema = z.object({
  NATS_URL: z.string().default("nats://localhost:4222"),
  HEARTBEAT_INTERVAL_MS: z.coerce.number().int().positive().default(10_000),
});

export interface ServiceContext {
  name: string;
  nats: NatsConnection;
  /** Validate `data` against the event's contract and publish it. */
  publish<Type extends string, Data extends z.ZodType>(
    def: EventDefinition<Type, Data>,
    data: z.input<Data>,
  ): void;
  log(message: string, fields?: Record<string, unknown>): void;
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

  const log: ServiceContext["log"] = (message, fields) =>
    console.log(
      JSON.stringify({ time: new Date().toISOString(), service: name, message, ...fields }),
    );

  const nats = await connect({
    servers: config.NATS_URL,
    name,
    // Keep retrying: the bus being briefly down should not kill the service.
    waitOnFirstConnect: true,
    maxReconnectAttempts: -1,
  });
  log("connected", { nats: nats.getServer(), instanceId });

  const ctx: ServiceContext = {
    name,
    nats,
    log,
    signal: stop.signal,
    publish: (def, data) =>
      nats.publish(def.subject, JSON.stringify(createEvent(def, name, data))),
  };

  const beat = () =>
    ctx.publish(serviceHeartbeat, {
      service: name,
      instanceId,
      startedAt: startedAt.toISOString(),
      uptimeSeconds: Math.round((Date.now() - startedAt.getTime()) / 1000),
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
    log("start failed", { error: String(error) });
    process.exitCode = 1;
    await shutdown("start failed");
  }

  const error = await nats.closed();
  if (error) {
    log("connection closed with error", { error: String(error) });
    process.exitCode = 1;
  }
  log("stopped");
}
