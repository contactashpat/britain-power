/** Round tick values (multiples of 1, 2 or 5) covering min..max in about `count` steps. */
export function niceTicks(min: number, max: number, count = 4): number[] {
  if (max <= min) max = min + 1;
  const rough = (max - min) / count;
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const step = ([1, 2, 5, 10].find((m) => m * magnitude >= rough) ?? 10) * magnitude;
  const ticks: number[] = [];
  // Stop at the first tick that reaches max, so there is no empty band above the data.
  for (let i = Math.floor(min / step); ; i++) {
    ticks.push(i * step);
    if (i * step >= max) break;
  }
  return ticks;
}

const ukHour = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone: "Europe/London" });
const HOUR_MS = 60 * 60 * 1000;

/** Times between start and end that fall on a UK clock hour divisible by `everyHours`. */
export function hourTicks(start: number, end: number, everyHours: number): number[] {
  const ticks: number[] = [];
  for (let time = Math.ceil(start / HOUR_MS) * HOUR_MS; time <= end; time += HOUR_MS) {
    if (Number(ukHour.format(time)) % everyHours === 0) ticks.push(time);
  }
  return ticks;
}
