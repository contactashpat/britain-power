import type { Status } from "@britain-power/api-contract";
import { parseEvent, serviceHeartbeat, SERVICES } from "@britain-power/events";
import type { ServiceContext } from "@britain-power/service-kit";

/** Three missed heartbeats (they are sent every ten seconds) and a bit. */
const SILENT_AFTER_MS = 35_000;
const FORGET_AFTER_MS = 5 * 60 * 1000;

interface Instance {
  service: string;
  lastSeen: number;
  problems: string[];
}

/**
 * Listens to every service's heartbeat and answers "what is running?".
 * The answer is held in memory: after a restart it is rebuilt from the next
 * round of heartbeats, and until then services are reported as unknown.
 */
export function watchServices(ctx: ServiceContext): () => Status {
  const listeningSince = Date.now();
  const instances = new Map<string, Instance>();

  void (async () => {
    for await (const message of ctx.nats.subscribe(serviceHeartbeat.subject)) {
      try {
        const { data } = parseEvent(serviceHeartbeat, message.string());
        instances.set(data.instanceId, {
          service: data.service,
          lastSeen: Date.now(),
          problems: data.problems,
        });
      } catch (error) {
        ctx.log("ignoring invalid heartbeat", { error: String(error) });
      }
    }
  })();

  return () => {
    const now = Date.now();
    for (const [id, instance] of instances) {
      if (now - instance.lastSeen > FORGET_AFTER_MS) instances.delete(id);
    }

    return {
      services: SERVICES.map((name) => {
        const mine = [...instances.values()].filter((i) => i.service === name);
        const alive = mine.filter((i) => now - i.lastSeen <= SILENT_AFTER_MS);
        const lastSeen = Math.max(0, ...mine.map((i) => i.lastSeen));
        const problems = [...new Set(alive.flatMap((i) => i.problems))];

        let state: Status["services"][number]["state"];
        if (alive.length > 0) state = problems.length > 0 ? "degraded" : "up";
        else if (mine.length === 0 && now - listeningSince < SILENT_AFTER_MS) state = "unknown";
        else state = "down";

        return { name, state, lastSeen: lastSeen ? new Date(lastSeen).toISOString() : null, problems };
      }),
    };
  };
}
