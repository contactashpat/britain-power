import type { DataOf, FinancesIndicator, financesIndicatorUpdated } from "@britain-power/events";
import { onsPoints, onsReleases, type OnsAnswer, type OnsPoint } from "@britain-power/ons";

type Update = DataOf<typeof financesIndicatorUpdated>;

/** Where every series here lives on the ONS site: the monthly "public sector finances" dataset. */
const DATASET = "/economy/governmentpublicsectorandtaxes/publicsectorfinance/timeseries";
export const pathOf = (code: string) => `${DATASET}/${code.toLowerCase()}/pusf`;

export interface FinancesSeries {
  indicator: FinancesIndicator;
  /** The ONS codes that make it up. More than one are added together. */
  codes: string[];
  /**
   * "flow": money in a month, in millions of pounds, published as the total
   * over twelve months in billions. "level": a figure that stands for a
   * moment and is published as it is.
   */
  kind: "flow" | "level";
  /** Turn the sign round, where the ONS counts the other way from how the measure is spoken of. */
  negate?: boolean;
}

export const FINANCES_SERIES: FinancesSeries[] = [
  // What the public sector spent beyond what it took in, leaving out the banks it owns. The ONS serves this
  // series with borrowing as a negative number (a month in surplus, such as most Januaries, is positive).
  { indicator: "borrowing", codes: ["J5II"], kind: "flow", negate: true },
  // Everything it owes less the cash it holds, in billions of pounds, and against the size of the economy.
  { indicator: "debt", codes: ["HF6W"], kind: "level" },
  { indicator: "debtShare", codes: ["HF6X"], kind: "level" },
  // All income, mostly taxes; and all spending, day-to-day and investment together.
  { indicator: "receipts", codes: ["JW2O"], kind: "flow" },
  { indicator: "spending", codes: ["KX5Q"], kind: "flow" },
  // Interest central government pays on its debt.
  { indicator: "debtInterest", codes: ["NMFX"], kind: "flow" },
  // Pensions and benefits paid by central government.
  { indicator: "benefits", codes: ["GZSJ"], kind: "flow" },
  // Income tax taken from pay packets, plus what people pay through self assessment.
  { indicator: "incomeTax", codes: ["MS6W", "LISB"], kind: "flow" },
  { indicator: "nationalInsurance", codes: ["AIIH"], kind: "flow" },
  { indicator: "vat", codes: ["NZGF"], kind: "flow" },
  // The ONS line is "other taxes on income, mainly corporation tax".
  { indicator: "corporationTax", codes: ["LIBP"], kind: "flow" },
];

/** Several monthly series added together, for the months every one of them has. */
export function added(series: OnsPoint[][]): OnsPoint[] {
  const [first = [], ...rest] = series;
  const others = rest.map((points) => new Map(points.map((point) => [point.period, point.value])));
  return first.flatMap((point) => {
    const values = others.map((other) => other.get(point.period));
    return values.every((value) => value !== undefined) ? [{ period: point.period, value: values.reduce((sum, value) => sum + value, point.value) }] : [];
  });
}

const monthNumber = (period: string) => Number(period.slice(0, 4)) * 12 + Number(period.slice(5, 7));

/**
 * Monthly millions as the total over the twelve months ending with each
 * month, in billions to one decimal place. A month is left out unless the
 * eleven before it are all there, so a gap never passes for a fall.
 */
export function twelveMonthTotals(points: OnsPoint[]): OnsPoint[] {
  const totals: OnsPoint[] = [];
  for (let end = 11; end < points.length; end++) {
    const year = points.slice(end - 11, end + 1);
    if (monthNumber(year[11]!.period) - monthNumber(year[0]!.period) !== 11) continue;
    totals.push({ period: year[11]!.period, value: Math.round(year.reduce((sum, point) => sum + point.value, 0) / 100) / 10 });
  }
  return totals;
}

/** One measure from the ONS's answers for its codes, in the order of `series.codes`. Null when it holds no figures. */
export function toFinancesUpdate(series: FinancesSeries, answers: OnsAnswer[]): Update | null {
  const sign = series.negate ? -1 : 1;
  const monthly = added(answers.map((answer) => onsPoints(answer, "monthly", "0001-01-01"))).map((point) => ({ ...point, value: point.value * sign }));
  const points = series.kind === "flow" ? twelveMonthTotals(monthly) : monthly;
  if (points.length === 0 || !answers[0]) return null;
  return { indicator: series.indicator, ...onsReleases(answers[0]), points };
}
