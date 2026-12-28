import type { EconomyHistory, EconomyLatest } from "@britain-power/api-contract";
import type { Country, EconomyIndicator } from "@britain-power/events";
import { formatValue, periodLabel } from "./economy";
import { onMonths } from "./measures";

/** How each country is named in a sentence and in a chart's key. */
export const COUNTRY_NAMES: Record<Country, { short: string; long: string }> = {
  GB: { short: "UK", long: "the United Kingdom" },
  US: { short: "US", long: "the United States" },
};

/** One colour per country, the same on every chart. */
export const COUNTRY_COLOURS: Record<Country, string> = { GB: "#338ced", US: "#e76624" };

export interface SharedMeasure {
  id: EconomyIndicator;
  /** A name that fits both countries: "Bank Rate" is Britain's own word. */
  label: string;
  meaning: string;
  /** Where the two countries measure it differently, so the lines aren't read too closely. Empty when they match. */
  caveat: string;
  fromZero: boolean;
}

/** The measures both countries publish, in the order the page shows them. */
export const SHARED_MEASURES: SharedMeasure[] = [
  {
    id: "bankRate",
    label: "Central bank interest rate",
    meaning: "Set by the Bank of England and the Federal Reserve",
    caveat: "The Federal Reserve sets a range a quarter of a point wide; this is the top of it, the figure usually quoted. The US figures start in 2000.",
    fromZero: true,
  },
  {
    id: "inflation",
    label: "Inflation",
    meaning: "Consumer prices against a year earlier",
    caveat: "The two price indexes are built differently: the American one counts the cost of owning a home, the British one does not.",
    fromZero: true,
  },
  {
    id: "unemployment",
    label: "Unemployment",
    meaning: "Share of people who want work and have none",
    caveat: "Britain's figure is an average over three months, America's is for one month, so America's moves sooner and jumps more.",
    fromZero: true,
  },
  {
    id: "wageGrowth",
    label: "Pay growth",
    meaning: "Average pay against a year earlier",
    caveat: "Britain's is weekly pay averaged over three months; America's is hourly pay in private firms, for one month, from 2007.",
    fromZero: true,
  },
  {
    id: "gdpGrowth",
    label: "Economic growth",
    meaning: "What the economy produced, against the quarter before",
    caveat: "American headlines quote growth as a yearly pace, about four times these figures. Here both are the change in one quarter.",
    fromZero: true,
  },
  {
    id: "giltYield10y",
    label: "Cost of government borrowing",
    meaning: "The interest rate each government pays to borrow for ten years",
    caveat: "",
    fromZero: true,
  },
];

/** The measures America's publishers give for one month where Britain's give three. */
const ONE_MONTH_IN_US: EconomyIndicator[] = ["unemployment", "wageGrowth"];
const LONG_MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** The stretch of time a country's figure covers, in words. */
export const countryPeriod = (country: Country, id: EconomyIndicator, period: string): string =>
  country === "US" && ONE_MONTH_IN_US.includes(id) ? `${LONG_MONTHS[Number(period.slice(5, 7)) - 1]} ${period.slice(0, 4)}` : periodLabel(id, period);

/** "UK 3.6% in November 2026". Null when the country has no figure for the measure. */
export function latestLine(country: Country, id: EconomyIndicator, latest: EconomyLatest | null): string | null {
  const indicator = latest?.indicators.find((each) => each.id === id);
  return indicator ? `${formatValue(id, indicator.latest.value)} · ${countryPeriod(country, id, indicator.latest.period)}` : null;
}

export interface CountrySeries {
  country: Country;
  id: EconomyIndicator;
  points: EconomyHistory["points"];
}

const keyOf = (country: Country, id: EconomyIndicator) => `${country}:${id}` as const;

/** Every series on one shared row of months, so the charts line up and can be pointed at together. */
export function aligned(series: CountrySeries[]): { months: string[]; valuesOf: (country: Country, id: EconomyIndicator) => (number | null)[] | null } {
  const { months, values } = onMonths(series.map(({ country, id, points }) => ({ id: keyOf(country, id), points })));
  return { months, valuesOf: (country, id) => values[keyOf(country, id)] ?? null };
}
