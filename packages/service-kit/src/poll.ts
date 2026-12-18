import { setTimeout as sleep } from "node:timers/promises";
import type { Log } from "./jetstream.ts";
import { withSpan } from "./tracing.ts";

const FIRST_RETRY_MS = 10_000;
const MAX_RETRY_MS = 10 * 60 * 1000;

/**
 * How long to wait after the nth failure in a row. Starts short, so a blip
 * recovers quickly, and doubles, so a feed that is down is not hammered.
 * `random` spreads retries out so many clients do not all return at once.
 */
export function retryDelay(failures: number, random = Math.random()): number {
  const delay = Math.min(MAX_RETRY_MS, FIRST_RETRY_MS * 2 ** (failures - 1));
  return Math.round(delay * (0.8 + 0.4 * random));
}

interface PollContext {
  signal: AbortSignal;
  log: Log;
  reportProblem(check: string, problem: string | null): void;
}

/**
 * Run `task` now and then every `intervalMs` until the service stops.
 * A failed run is logged, shown in the service's health, and retried with a
 * growing delay. `task` should work out what is missing each time rather
 * than assume the last run succeeded.
 */
export async function pollEvery(
  ctx: PollContext,
  options: { name: string; intervalMs: number },
  task: () => Promise<void>,
): Promise<void> {
  const check = `poll ${options.name}`;
  let failures = 0;
  while (!ctx.signal.aborted) {
    try {
      await withSpan(check, {}, task);
      failures = 0;
      ctx.reportProblem(check, null);
    } catch (error) {
      if (ctx.signal.aborted) break;
      failures++;
      ctx.log("poll failed", { poll: options.name, failures, error: String(error) });
      const reason = error instanceof Error ? error.message : String(error);
      ctx.reportProblem(check, `The ${options.name} feed is failing (${reason}).`);
    }
    const delay = failures > 0 ? retryDelay(failures) : options.intervalMs;
    await sleep(delay, undefined, { signal: ctx.signal }).catch(() => {});
  }
}
