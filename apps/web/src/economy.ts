import type { EconomyLatest } from "@britain-power/api-contract";
import type { EconomyIndicator } from "@britain-power/events";

export type Indicator = EconomyLatest["indicators"][number];

/**
 * What a period's date stands for. Most monthly figures are for the month
 * itself, but the jobs figures are averages over three months, dated by
 * their middle month, and pay by the last of its three.
 */
type Span = "day" | "month" | "threeMonthsAround" | "threeMonthsTo" | "quarter";

interface Wording {
  label: string;
  /** One line under the heading: what the number is. */
  meaning: string;
  /** The longer explanation, folded away. */
  about: string;
  source: string;
  span: Span;
  /** How many decimal places the figure is quoted to. */
  places: number;
  prefix?: string;
  suffix?: string;
  /** Start the chart's scale at zero. False where the interest is in small moves around a level. */
  fromZero: boolean;
}

export const WORDING: Record<EconomyIndicator, Wording> = {
  bankRate: {
    label: "Bank Rate",
    meaning: "The interest rate the Bank of England sets",
    about:
      "The rate the Bank of England pays on money that banks keep with it. Mortgages, loans and savings rates follow it. The Bank raises it to slow price rises and cuts it to help the economy grow; a committee of nine decides eight times a year.",
    source: "Bank of England",
    span: "day",
    places: 2,
    suffix: "%",
    fromZero: true,
  },
  inflation: {
    label: "Inflation",
    meaning: "How much prices have risen in a year",
    about:
      "The Consumer Prices Index: the cost of a basket of things households buy, against the same month a year earlier. The Bank of England is asked to keep it at 2%.",
    source: "Office for National Statistics",
    span: "month",
    places: 1,
    suffix: "%",
    fromZero: true,
  },
  unemployment: {
    label: "Unemployment",
    meaning: "People who want a job and don't have one",
    about:
      "The share of people aged 16 and over who are out of work, looking for it and able to start. It comes from a survey of households, averaged over three months, so it moves slowly and is revised.",
    source: "Office for National Statistics",
    span: "threeMonthsAround",
    places: 1,
    suffix: "%",
    fromZero: true,
  },
  employment: {
    label: "Employment",
    meaning: "People aged 16 to 64 who are in work",
    about:
      "The share of people aged 16 to 64 with a job, from the same survey as unemployment. The two don't add up to 100%: students, carers, people who are ill and the early retired are in neither.",
    source: "Office for National Statistics",
    span: "threeMonthsAround",
    places: 1,
    suffix: "%",
    fromZero: false,
  },
  wageGrowth: {
    label: "Pay growth",
    meaning: "How much average pay has risen in a year",
    about:
      "Average weekly earnings including bonuses, over three months, against the same three months a year earlier. When this is above inflation, pay is buying more than it did; below, less.",
    source: "Office for National Statistics",
    span: "threeMonthsTo",
    places: 1,
    suffix: "%",
    fromZero: true,
  },
  gdpGrowth: {
    label: "Growth",
    meaning: "How much the economy grew in three months",
    about:
      "Gross domestic product, the value of everything made and done for pay in the UK, against the quarter before and with inflation taken out. Two quarters of shrinking in a row is called a recession. The spring of 2020, when the country was locked down, dwarfs every other quarter.",
    source: "Office for National Statistics",
    span: "quarter",
    places: 1,
    suffix: "%",
    fromZero: true,
  },
  usdPerGbp: {
    label: "Pound against the dollar",
    meaning: "US dollars one pound buys",
    about: "The Bank of England's daily spot rate. A weaker pound makes imports such as oil and gas, which are priced in dollars, dearer.",
    source: "Bank of England",
    span: "day",
    places: 2,
    prefix: "$",
    fromZero: false,
  },
  eurPerGbp: {
    label: "Pound against the euro",
    meaning: "Euros one pound buys",
    about: "The Bank of England's daily spot rate. The euro area is the UK's biggest trading partner.",
    source: "Bank of England",
    span: "day",
    places: 2,
    prefix: "€",
    fromZero: false,
  },
  giltYield10y: {
    label: "Cost of government borrowing",
    meaning: "Interest on a 10-year government bond",
    about:
      "The yearly return investors ask for lending to the UK government for ten years, by buying its bonds, called gilts. It sets the cost of new government debt and pulls fixed mortgage rates with it. Published a few days behind.",
    source: "Bank of England",
    span: "day",
    places: 2,
    suffix: "%",
    fromZero: true,
  },
};

/** The order the page shows them in: what people feel first, then what lies behind it. */
export const PAGE_ORDER: EconomyIndicator[] = [
  "inflation",
  "bankRate",
  "wageGrowth",
  "unemployment",
  "employment",
  "gdpGrowth",
  "giltYield10y",
  "usdPerGbp",
  "eurPerGbp",
];

export const indicatorsById = (economy: EconomyLatest) =>
  Object.fromEntries(economy.indicators.map((indicator) => [indicator.id, indicator])) as Partial<Record<EconomyIndicator, Indicator>>;

export function formatValue(id: EconomyIndicator, value: number): string {
  const { places, prefix = "", suffix = "" } = WORDING[id];
  // Bank Rate is quoted as 4% or 4.25%, never 4.00%.
  const text = value.toFixed(places).replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "");
  const shown = id === "bankRate" ? text : value.toFixed(places);
  return `${shown.startsWith("-") ? "−" : ""}${prefix}${shown.replace("-", "")}${suffix}`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const LONG_MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** "Aug–Oct 2026", or "Nov 2025–Jan 2026" when the months straddle a new year. */
function months(firstYear: number, firstMonth: number, count: number): string {
  const first = new Date(Date.UTC(firstYear, firstMonth, 1));
  const last = new Date(Date.UTC(firstYear, firstMonth + count - 1, 1));
  const start = MONTHS[first.getUTCMonth()]! + (first.getUTCFullYear() === last.getUTCFullYear() ? "" : ` ${first.getUTCFullYear()}`);
  return `${start}–${MONTHS[last.getUTCMonth()]} ${last.getUTCFullYear()}`;
}

/** The stretch of time a figure covers, in words: "November 2026", "Aug–Oct 2026", "23 Dec 2026". */
export function periodLabel(id: EconomyIndicator, period: string): string {
  const [year, month, day] = period.split("-").map(Number) as [number, number, number];
  switch (WORDING[id].span) {
    case "day":
      return `${day} ${MONTHS[month - 1]} ${year}`;
    case "month":
      return `${LONG_MONTHS[month - 1]} ${year}`;
    case "threeMonthsAround":
      return months(year, month - 2, 3);
    case "threeMonthsTo":
      return months(year, month - 3, 3);
    case "quarter":
      return months(year, month - 1, 3);
  }
}

/** The figure for a chart's axis, without the trailing zeros: "−10%", "$1.25". */
export function formatTick(id: EconomyIndicator, value: number): string {
  const { places, prefix = "", suffix = "" } = WORDING[id];
  const shown = prefix ? Math.abs(value).toFixed(places) : String(Number(Math.abs(value).toFixed(2)));
  return `${value < 0 ? "−" : ""}${prefix}${shown}${suffix}`;
}

const BEFORE: Record<Indicator["frequency"], string> = { daily: "the day before", monthly: "the month before", quarterly: "the quarter before" };

/** "Up from 3.5% the month before", comparing figures as they are quoted. */
export function changeLine(indicator: Indicator): string | null {
  const { previous, latest, id, frequency } = indicator;
  if (!previous) return null;
  if (id === "bankRate") {
    // The Bank moves its rate a few times a year at most, so the last move is the comparison that matters.
    const moved = indicator.history.findLastIndex((point, index, all) => index > 0 && point.value !== all[index - 1]!.value);
    if (moved < 0) return "Unchanged for as long as shown here";
    const [to, from] = [indicator.history[moved]!, indicator.history[moved - 1]!];
    return `${to.value > from.value ? "Raised" : "Cut"} from ${formatValue(id, from.value)} on ${periodLabel(id, to.period)}`;
  }
  const [now, then] = [formatValue(id, latest.value), formatValue(id, previous.value)];
  if (now === then) return `Unchanged from ${BEFORE[frequency]}`;
  return `${latest.value > previous.value ? "Up" : "Down"} from ${then} ${BEFORE[frequency]}`;
}

/** Pay growth less inflation: whether the average pay packet buys more or less than a year ago. Null when either is missing. */
export function realPayGrowth(economy: Partial<Record<EconomyIndicator, Indicator>>): number | null {
  const { wageGrowth, inflation } = economy;
  return wageGrowth && inflation ? Math.round((wageGrowth.latest.value - inflation.latest.value) * 10) / 10 : null;
}

export interface Extremes {
  highest: { period: string; value: number };
  lowest: { period: string; value: number };
  average: number;
}

/** The highest and lowest figures in a stretch, and the average. The first time a level was reached wins. Null for an empty stretch. */
export function extremes(points: { period: string; value: number }[]): Extremes | null {
  if (points.length === 0) return null;
  let [highest, lowest, sum] = [points[0]!, points[0]!, 0];
  for (const point of points) {
    if (point.value > highest.value) highest = point;
    if (point.value < lowest.value) lowest = point;
    sum += point.value;
  }
  return { highest, lowest, average: sum / points.length };
}

/**
 * How the compare page groups measures. Measures share a chart only when
 * they share a unit and a scale, so no chart ever needs two axes.
 */
export const COMPARE_PANELS: { title: string; note: string; measures: EconomyIndicator[] }[] = [
  {
    title: "Rates and rises, in percent",
    note: "These are all percentages of a similar size, so they share one scale.",
    measures: ["inflation", "bankRate", "wageGrowth", "unemployment", "giltYield10y"],
  },
  { title: "Growth in the economy, quarter on quarter", note: "", measures: ["gdpGrowth"] },
  { title: "People aged 16 to 64 in work", note: "", measures: ["employment"] },
  { title: "What a pound buys", note: "How much foreign currency one pound buys.", measures: ["usdPerGbp", "eurPerGbp"] },
];

/** One colour per measure, the same wherever it appears. Measures that share a chart never share a colour. */
export const MEASURE_COLOURS: Record<EconomyIndicator, string> = {
  inflation: "#e76624",
  bankRate: "#338ced",
  wageGrowth: "#00a888",
  unemployment: "#9887ef",
  giltYield10y: "#d28e05",
  gdpGrowth: "#338ced",
  employment: "#338ced",
  usdPerGbp: "#338ced",
  eurPerGbp: "#e76624",
};

export const COMPARE_DEFAULT: EconomyIndicator[] = ["inflation", "bankRate", "wageGrowth"];

/** The measures named in an address, in the page's order, without repeats or unknown names. The default when none is left. */
export function measuresFrom(text: unknown): EconomyIndicator[] {
  const asked = typeof text === "string" ? text.split(",") : [];
  const known = PAGE_ORDER.filter((id) => asked.includes(id));
  return known.length > 0 ? known : COMPARE_DEFAULT;
}

/** The selection with one measure switched on or off. The last one can't be switched off. */
export function toggled(shown: EconomyIndicator[], id: EconomyIndicator): EconomyIndicator[] {
  const next = shown.includes(id) ? shown.filter((each) => each !== id) : [...shown, id];
  return next.length === 0 ? shown : PAGE_ORDER.filter((each) => next.includes(each));
}

/** "2026-12-23" as the first day of its month. */
const monthOf = (period: string) => `${period.slice(0, 7)}-01`;

/**
 * Several measures on one shared row of months, so charts of them line up.
 * A month takes the measure's last figure within it: the month-end for a
 * daily measure, and nothing in the two months a quarterly one skips.
 */
export function onMonths(
  series: { id: EconomyIndicator; points: { period: string; value: number }[] }[],
): { months: string[]; values: Partial<Record<EconomyIndicator, (number | null)[]>> } {
  const byMonth = series.map(({ points }) => new Map(points.map((point) => [monthOf(point.period), point.value])));
  const all = byMonth.flatMap((each) => [...each.keys()]).sort();
  const [first, last] = [all[0], all.at(-1)];
  if (!first || !last) return { months: [], values: {} };

  const months: string[] = [];
  for (let [year, month] = [Number(first.slice(0, 4)), Number(first.slice(5, 7))]; ; month === 12 ? (year++, (month = 1)) : month++) {
    const key = `${year}-${String(month).padStart(2, "0")}-01`;
    months.push(key);
    if (key >= last) break;
  }
  return {
    months,
    values: Object.fromEntries(series.map(({ id }, index) => [id, months.map((month) => byMonth[index]!.get(month) ?? null)])),
  };
}

/**
 * A colour for each measure when all of them can share one chart. The first
 * five are the ones used when measures are charted in groups.
 */
export const ONE_CHART_COLOURS: Record<EconomyIndicator, string> = {
  inflation: "#e76624",
  bankRate: "#338ced",
  wageGrowth: "#00a888",
  unemployment: "#9887ef",
  giltYield10y: "#d28e05",
  gdpGrowth: "#e05a9c",
  employment: "#8bbf3f",
  usdPerGbp: "#3fc1d9",
  eurPerGbp: "#cfcfcf",
};

/**
 * A series stretched to run from 0 at its lowest figure to 100 at its
 * highest, so measures in different units can be drawn on one chart. Only
 * the timing of rises and falls can be compared this way, not the heights.
 * `back` turns a drawn value into the real figure again.
 */
export function rescaled(values: (number | null)[]): { values: (number | null)[]; back: (drawn: number) => number } {
  const real = values.filter((value) => value !== null);
  const [low, high] = [Math.min(...real), Math.max(...real)];
  const span = high - low;
  // A series that never moves is drawn along the middle.
  if (real.length === 0 || span === 0) return { values: values.map((value) => (value === null ? null : 50)), back: () => (real.length ? low : 0) };
  return { values: values.map((value) => (value === null ? null : ((value - low) / span) * 100)), back: (drawn) => low + (drawn / 100) * span };
}
