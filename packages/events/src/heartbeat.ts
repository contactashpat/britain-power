import { z } from "zod";
import { defineEvent } from "./envelope.ts";

/** Every service that should be running. A status view reports any that are silent. */
export const SERVICES = ["ingest-generation", "ingest-market", "ingest-outages", "ingest-gas", "ingest-water", "ingest-weather", "ingest-europe", "ingest-parliament", "ingest-economy", "ingest-health", "ingest-finances", "ingest-economy-us", "ingest-economy-de", "highlights", "recorder", "api"] as const;

/** Published by every service on an interval, so others can see it is alive. */
export const serviceHeartbeat = defineEvent(
  "service.heartbeat",
  z.object({
    service: z.string().min(1),
    /** Unique per process, so two replicas of one service can be told apart. */
    instanceId: z.uuid(),
    startedAt: z.iso.datetime(),
    uptimeSeconds: z.number().nonnegative(),
    /** What is currently going wrong, in plain words. Empty when healthy. */
    problems: z.array(z.string()).default([]),
  }),
);
