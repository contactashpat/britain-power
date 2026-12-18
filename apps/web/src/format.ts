const gw = new Intl.NumberFormat("en-GB", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const mw = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 0 });
const time = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/London",
});

const pounds = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP", maximumFractionDigits: 0 });

export const formatPounds = (amount: number) => pounds.format(amount);
/** Gigawatts once there is at least one, megawatts below that. */
export const formatPower = (megawatts: number) =>
  megawatts >= 1000 ? `${gw.format(megawatts / 1000)} GW` : `${mw.format(megawatts)} MW`;
export const formatGw = (megawatts: number) => gw.format(megawatts / 1000);
export const formatMw = (megawatts: number) => mw.format(megawatts);
export const formatPercent = (fraction: number) =>
  fraction > 0 && fraction < 0.01 ? "<1" : String(Math.round(fraction * 100));
/** UK clock time, fixed so the server and the browser render the same text. */
export const formatTime = (when: string | number) => time.format(new Date(when));
