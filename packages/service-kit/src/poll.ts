import { setTimeout as sleep } from "node:timers/promises";
import type { Log } from "./jetstream.ts";

/**
 * Run `task` now and then every `intervalMs` until the service stops.
 * A failed run is logged and left for the next run to retry, so `task`
 * should work out what is missing each time rather than assume the last
 * run succeeded.
 */
export async function pollEvery(
  ctx: { signal: AbortSignal; log: Log },
  options: { name: string; intervalMs: number },
  task: () => Promise<void>,
): Promise<void> {
  while (!ctx.signal.aborted) {
    try {
      await task();
    } catch (error) {
      if (ctx.signal.aborted) break;
      ctx.log("poll failed", { poll: options.name, error: String(error) });
    }
    await sleep(options.intervalMs, undefined, { signal: ctx.signal }).catch(() => {});
  }
}
