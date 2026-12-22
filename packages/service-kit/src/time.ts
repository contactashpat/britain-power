/** British public feeds mostly give clock times as the UK shows them, with no zone. */

const londonParts = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/London",
  hourCycle: "h23",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

/** A UK clock time with no zone, such as "2026-06-01T14:30:00", as an instant. Null if unreadable. */
export function fromLondonTime(local: string | null): string | null {
  if (!local) return null;
  const asUtc = Date.parse(`${local.replace(/Z$/, "")}Z`);
  if (Number.isNaN(asUtc)) return null;
  // What London's clocks showed at that instant tells us how far ahead of UTC they were.
  const shown = Object.fromEntries(londonParts.formatToParts(asUtc).map((part) => [part.type, part.value]));
  const offset =
    Date.UTC(+shown.year!, +shown.month! - 1, +shown.day!, +shown.hour!, +shown.minute!, +shown.second!) -
    Math.floor(asUtc / 1000) * 1000;
  return new Date(asUtc - offset).toISOString();
}
