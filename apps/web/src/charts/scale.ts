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

/** The start of each year a chart should label, at most about `most` of them. */
export function yearTicks(first: number, last: number, most = 6): { time: number; label: string }[] {
  const [from, to] = [new Date(first).getUTCFullYear() + 1, new Date(last).getUTCFullYear()];
  const every = [1, 2, 5, 10, 20].find((step) => (to - from) / step < most) ?? 20;
  const ticks = [];
  for (let year = Math.ceil(from / every) * every; year <= to; year += every) {
    ticks.push({ time: Date.UTC(year, 0, 1), label: String(year) });
  }
  return ticks;
}

const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Labels for a time axis covering months to decades: every third month for a short stretch, years otherwise. */
export function calendarTicks(first: number, last: number, most = 6): { time: number; label: string }[] {
  const start = new Date(first);
  const months = (new Date(last).getUTCFullYear() - start.getUTCFullYear()) * 12 + new Date(last).getUTCMonth() - start.getUTCMonth();
  if (months > 30) return yearTicks(first, last, most);
  const ticks = [];
  for (let month = Math.ceil((start.getUTCMonth() + 1) / 3) * 3; ; month += 3) {
    const time = Date.UTC(start.getUTCFullYear(), month, 1);
    if (time > last) break;
    const day = new Date(time);
    ticks.push({ time, label: `${SHORT_MONTHS[day.getUTCMonth()]} ${day.getUTCFullYear()}` });
  }
  return ticks;
}
