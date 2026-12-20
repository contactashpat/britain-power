/** Below this share of capacity a wind farm is drawn standing still. */
const TURNING_ABOVE = 0.02;
const SLOWEST_TURN_S = 9;
const FASTEST_TURN_S = 1.6;

/**
 * Seconds for one turn of a wind farm's blades: the nearer it is to full
 * output, the faster they go. `null` means still, either because there is no
 * reading or because it is making next to nothing.
 */
export function turnSeconds(mw: number | null, capacityMw: number): number | null {
  if (mw === null || capacityMw <= 0) return null;
  const load = Math.min(mw / capacityMw, 1);
  if (load < TURNING_ABOVE) return null;
  // Turns per second rise evenly with output, so twice the output looks twice as fast.
  const slowest = 1 / SLOWEST_TURN_S;
  const fastest = 1 / FASTEST_TURN_S;
  return 1 / (slowest + (fastest - slowest) * load);
}
