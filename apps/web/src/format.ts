const gw = new Intl.NumberFormat("en-GB", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const mw = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 0 });
const time = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/London",
});

const pence = new Intl.NumberFormat("en-GB", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

export const formatPence = (amount: number) => pence.format(amount);
/** Gigawatts once there is at least one, megawatts below that. */
export const formatPower = (megawatts: number) =>
  megawatts >= 1000 ? `${gw.format(megawatts / 1000)} GW` : `${mw.format(megawatts)} MW`;
export const formatGw = (megawatts: number) => gw.format(megawatts / 1000);
export const formatMw = (megawatts: number) => mw.format(megawatts);
export const formatPercent = (fraction: number) =>
  fraction > 0 && fraction < 0.01 ? "<1" : String(Math.round(fraction * 100));
/** UK clock time, fixed so the server and the browser render the same text. */
export const formatTime = (when: string | number) => time.format(new Date(when));

const day = new Intl.DateTimeFormat("en-GB", { weekday: "short", timeZone: "Europe/London" });
const date = new Intl.DateTimeFormat("en-GB", { dateStyle: "short", timeZone: "Europe/London" });
/** The time alone if it is on the same UK day as `asOf`, otherwise with the weekday: "Fri 23:10". */
export const formatWhen = (when: string | number, asOf: string | number) =>
  date.format(new Date(when)) === date.format(new Date(asOf))
    ? formatTime(when)
    : `${day.format(new Date(when))} ${formatTime(when)}`;
