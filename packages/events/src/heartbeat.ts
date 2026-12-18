import { z } from "zod";
import { defineEvent } from "./envelope.ts";

/** Published by every service on an interval, so others can see it is alive. */
export const serviceHeartbeat = defineEvent(
  "service.heartbeat",
  z.object({
    service: z.string().min(1),
    /** Unique per process, so two replicas of one service can be told apart. */
    instanceId: z.uuid(),
    startedAt: z.iso.datetime(),
    uptimeSeconds: z.number().nonnegative(),
  }),
);
