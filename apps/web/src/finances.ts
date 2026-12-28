import type { FinancesLatest } from "@britain-power/api-contract";
import type { FinancesIndicator } from "@britain-power/events";
import { FINANCES_EVENTS } from "./finances-events";
import type { ComparePanel, MeasureKit } from "./measures";

export type Indicator = FinancesLatest["indicators"][number];

/** "billions": pounds over twelve months. "level": billions of pounds owed at a moment. "percent": of a year's economic output. */
type Unit = "billions" | "level" | "percent";

interface Wording {
  label: string;
  /** One line under the heading: what the number is. */
  meaning: string;
  /** The longer explanation, folded away. */
  about: string;
  source: string;
  unit: Unit;
  /** Start the chart's scale at zero. */
  fromZero: boolean;
}

const ONS = "Office for National Statistics";

export const WORDING: Record<FinancesIndicator, Wording> = {
  borrowing: {
    label: "Borrowing",
    meaning: "What the state spent beyond what it took in over twelve months, in £ billion",
    about:
      "Often called the deficit. It covers central and local government and public bodies, leaving out the banks the state owns. When it is below zero the state took in more than it spent, which last happened around 2000.",
    source: ONS,
    unit: "billions",
    fromZero: true,
  },
  debt: {
    label: "Debt",
    meaning: "Everything the state owes, less the cash it holds, in £ billion",
    about:
      "Each year's borrowing adds to the debt. Most of it is owed to pension funds, insurers, banks and overseas investors who have bought government bonds, called gilts.",
    source: ONS,
    unit: "level",
    fromZero: true,
  },
  debtShare: {
    label: "Debt against the economy",
    meaning: "Debt as a share of what the economy produces in a year",
    about:
      "The same debt, set against the size of the economy, which is what decides how hard it is to carry. This is the figure used to compare countries and periods. It was above 200% after the Second World War and near 35% before the 2008 financial crisis.",
    source: ONS,
    unit: "percent",
    fromZero: true,
  },
  receipts: {
    label: "Money coming in",
    meaning: "All the state's income over twelve months, mostly taxes, in £ billion",
    about: "Taxes, national insurance, and smaller amounts such as interest and rents the public sector receives.",
    source: ONS,
    unit: "billions",
    fromZero: true,
  },
  spending: {
    label: "Money going out",
    meaning: "Everything the state spent over twelve months, in £ billion",
    about:
      "Day-to-day spending on public services, benefits and debt interest, together with investment in things such as roads and hospitals. Not adjusted for rising prices, so it grows in most years even when services are squeezed.",
    source: ONS,
    unit: "billions",
    fromZero: true,
  },
  debtInterest: {
    label: "Interest on the debt",
    meaning: "What central government paid in interest over twelve months, in £ billion",
    about:
      "About a quarter of government debt pays interest that rises with prices, so this jumps when inflation is high as well as when interest rates rise. It is money that can't be spent on anything else.",
    source: ONS,
    unit: "billions",
    fromZero: true,
  },
  benefits: {
    label: "Pensions and benefits",
    meaning: "What central government paid out to people over twelve months, in £ billion",
    about:
      "The state pension is the largest part, followed by universal credit and the benefits for disability and housing. Also counts pensions paid to retired public servants, less what those still working paid in.",
    source: ONS,
    unit: "billions",
    fromZero: true,
  },
  incomeTax: {
    label: "Income tax",
    meaning: "Taken from pay and through self assessment over twelve months, in £ billion",
    about: "The largest single tax. The amount taken from pay follows wages and employment closely; self-assessed tax arrives mostly in January and July.",
    source: ONS,
    unit: "billions",
    fromZero: true,
  },
  nationalInsurance: {
    label: "National insurance",
    meaning: "Paid by workers and their employers over twelve months, in £ billion",
    about: "Charged on earnings, with employers paying the larger share. Despite the name it is not kept in a separate pot: it pays for today's pensions and the health service.",
    source: ONS,
    unit: "billions",
    fromZero: true,
  },
  vat: {
    label: "VAT",
    meaning: "Tax on most things people buy, over twelve months, in £ billion",
    about: "Charged at 20% on most goods and services, with food, children's clothes and some other things free of it. It rises with prices, so high inflation brings more in.",
    source: ONS,
    unit: "billions",
    fromZero: true,
  },
  corporationTax: {
    label: "Corporation tax",
    meaning: "Tax on company profits over twelve months, in £ billion",
    about:
      "Rises and falls with profits, so it moves more than other taxes when the economy turns. The official line this follows is \"other taxes on income, mainly corporation tax\".",
    source: ONS,
    unit: "billions",
    fromZero: true,
  },
};

/** The order the page shows them in: the balance, then what is owed, then where money comes from and goes. */
export const PAGE_ORDER: FinancesIndicator[] = [
  "borrowing",
  "debtShare",
  "debt",
  "receipts",
  "spending",
  "debtInterest",
  "benefits",
  "incomeTax",
  "nationalInsurance",
  "vat",
  "corporationTax",
];

/** The taxes shown on their own, biggest first as a rule. */
export const TAXES: FinancesIndicator[] = ["incomeTax", "nationalInsurance", "vat", "corporationTax"];

export const indicatorsById = (finances: FinancesLatest) =>
  Object.fromEntries(finances.indicators.map((indicator) => [indicator.id, indicator])) as Partial<Record<FinancesIndicator, Indicator>>;

const TRILLION = 1000;
const whole = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 0 });

/** Billions of pounds as people say them: "£119.9 billion", "£1.25 trillion", "−£4.2 billion". */
function pounds(billions: number): string {
  const sign = billions < 0 ? "−" : "";
  const size = Math.abs(billions);
  return size >= TRILLION ? `${sign}£${(size / TRILLION).toFixed(2)} trillion` : `${sign}£${size.toFixed(1)} billion`;
}

export const formatValue = (id: FinancesIndicator, value: number): string => (WORDING[id].unit === "percent" ? `${value.toFixed(1)}%` : pounds(value));

/** The figure for a chart's axis. Money is a bare number of billions, "1,500" or "−50": the axis has no room for more, and the heading gives the unit. */
export function formatTick(id: FinancesIndicator, value: number): string {
  if (WORDING[id].unit === "percent") return `${Number(value.toFixed(1))}%`;
  return `${value < 0 ? "−" : ""}${whole.format(Math.abs(value))}`;
}

const LONG_MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const monthYear = (period: string) => `${LONG_MONTHS[Number(period.slice(5, 7)) - 1]} ${period.slice(0, 4)}`;

/** The stretch of time a figure covers, in words: "the year to November 2026" for money that flows, "end of November 2026" for debt. */
export const periodLabel = (id: FinancesIndicator, period: string): string =>
  WORDING[id].unit === "billions" ? `the year to ${monthYear(period)}` : `end of ${monthYear(period)}`;

/**
 * "Up from £131.2 billion a year earlier". Money measures are compared with
 * a year before, not a month: two twelve-month totals a month apart share
 * eleven of their months.
 */
export function changeLine(indicator: Indicator): string | null {
  const { id, latest, yearAgo } = indicator;
  if (!yearAgo) return null;
  const [now, then] = [formatValue(id, latest.value), formatValue(id, yearAgo.value)];
  if (now === then) return "Unchanged from a year earlier";
  return `${latest.value > yearAgo.value ? "Up" : "Down"} from ${then} a year earlier`;
}

/** One measure as a share of another, for the same month: 0.27 for 27%. Null when either is missing or the months differ. */
export function shareOf(part: Indicator | undefined, total: Indicator | undefined): number | null {
  if (!part || !total || part.latest.period !== total.latest.period || !(total.latest.value > 0)) return null;
  return part.latest.value / total.latest.value;
}

/** How the compare page groups measures: only ones in the same unit and of a similar size share a chart. */
export const COMPARE_PANELS: ComparePanel<FinancesIndicator>[] = [
  {
    title: "Coming in and going out, £ billion over twelve months",
    note: "The gap between the two lines is roughly what is borrowed.",
    measures: ["receipts", "spending"],
  },
  { title: "Borrowing and debt interest, £ billion over twelve months", note: "", measures: ["borrowing", "debtInterest"] },
  { title: "Debt as a share of the economy", note: "", measures: ["debtShare"] },
  { title: "Debt, £ billion", note: "Not adjusted for rising prices or a growing economy.", measures: ["debt"] },
  {
    title: "The biggest taxes and benefits, £ billion over twelve months",
    note: "Not adjusted for rising prices.",
    measures: ["incomeTax", "nationalInsurance", "vat", "corporationTax", "benefits"],
  },
];

export const MEASURE_COLOURS: Record<FinancesIndicator, string> = {
  receipts: "#338ced",
  spending: "#e76624",
  borrowing: "#338ced",
  debtInterest: "#e76624",
  debtShare: "#338ced",
  debt: "#338ced",
  incomeTax: "#338ced",
  nationalInsurance: "#e76624",
  vat: "#00a888",
  corporationTax: "#9887ef",
  benefits: "#d28e05",
};

export const ONE_CHART_COLOURS: Record<FinancesIndicator, string> = {
  borrowing: "#338ced",
  debtShare: "#e76624",
  debt: "#00a888",
  receipts: "#9887ef",
  spending: "#d28e05",
  debtInterest: "#e05a9c",
  benefits: "#8bbf3f",
  incomeTax: "#3fc1d9",
  nationalInsurance: "#cfcfcf",
  vat: "#b07a4f",
  corporationTax: "#7f8ea3",
};

/** Everything the shared history and compare pages need to know about the public finances. */
export const FINANCES_KIT: MeasureKit<FinancesIndicator> = {
  basePath: "/finances",
  name: "public money",
  compareTitle: "The UK's public finances, side by side",
  order: PAGE_ORDER,
  compareDefault: ["receipts", "spending", "borrowing", "debtShare"],
  wording: WORDING,
  formatValue,
  formatTick,
  periodLabel: (id, _frequency, period) => periodLabel(id, period),
  changeLine: (indicator) => changeLine(indicator as Indicator),
  unitOf: (id) => WORDING[id].unit,
  panels: COMPARE_PANELS,
  colours: MEASURE_COLOURS,
  oneChartColours: ONE_CHART_COLOURS,
  events: FINANCES_EVENTS,
  sampledNote: "",
};
