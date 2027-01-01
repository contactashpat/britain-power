import type { EconomyHistory, EconomyLatest } from "@britain-power/api-contract";
import type { Country, EconomyIndicator } from "@britain-power/events";
import { formatValue, periodLabel, spanLabel, type Span } from "./economy";
import { chosenFrom, onMonths, toggledIn } from "./measures";

/** How each country is named in a sentence and in a chart's key. */
export const COUNTRY_NAMES: Record<Country, { short: string; long: string }> = {
  GB: { short: "UK", long: "the United Kingdom" },
  US: { short: "US", long: "the United States" },
  DE: { short: "Germany", long: "Germany" },
  FR: { short: "France", long: "France" },
  IT: { short: "Italy", long: "Italy" },
  ES: { short: "Spain", long: "Spain" },
  NL: { short: "Netherlands", long: "the Netherlands" },
  SE: { short: "Sweden", long: "Sweden" },
  DK: { short: "Denmark", long: "Denmark" },
  NO: { short: "Norway", long: "Norway" },
};

/** The countries Britain can be set beside. */
export type OtherCountry = Exclude<Country, "GB">;

/** Every country that can be set beside Britain, in the order the page offers them. */
export const OTHER_COUNTRIES: OtherCountry[] = ["US", "DE", "FR", "IT", "ES", "NL", "SE", "DK", "NO"];

/** The ones shown when the address names none. */
export const DEFAULT_COUNTRIES: OtherCountry[] = ["US", "DE", "FR"];

/** The most that can be shown beside Britain at once: more lines than this on one chart can't be told apart. */
export const MOST_COUNTRIES = 5;

/** The countries that use the euro, and so have one central bank and one interest rate between them. */
export const EURO_AREA: OtherCountry[] = ["DE", "FR", "IT", "ES", "NL"];

/** The one page that sets Britain beside other countries. */
export const COUNTRIES_PATH = "/economy/countries";

/** Who publishes each country's figures. */
export const COUNTRY_SOURCES: Record<Country, string> = {
  GB: "Office for National Statistics and Bank of England for Britain",
  US: "Bureau of Labor Statistics, Federal Reserve Bank of New York, US Treasury and OECD for the United States",
  DE: "Eurostat, the European Central Bank and the Deutsche Bundesbank for Germany",
  FR: "Eurostat and the European Central Bank for France",
  IT: "Eurostat and the European Central Bank for Italy",
  ES: "Eurostat and the European Central Bank for Spain",
  NL: "Eurostat and the European Central Bank for the Netherlands",
  SE: "Eurostat and Sveriges Riksbank for Sweden",
  DK: "Eurostat and Danmarks Nationalbank for Denmark",
  NO: "Eurostat and Norges Bank for Norway",
};

/** The countries named in an address ("US,DE"), in page order, up to the most that fit. The usual ones when none is named or known. */
export const countriesFrom = (text: unknown): OtherCountry[] => chosenFrom(OTHER_COUNTRIES, DEFAULT_COUNTRIES, text).slice(0, MOST_COUNTRIES);

/** Whether another country can still be switched on. */
export const roomForMore = (shown: OtherCountry[]) => shown.length < MOST_COUNTRIES;

/** The selection with one country switched on or off. The last one can't be switched off, and one too many can't be switched on. */
export const toggledCountry = (shown: OtherCountry[], country: OtherCountry): OtherCountry[] =>
  !shown.includes(country) && !roomForMore(shown) ? shown : toggledIn(OTHER_COUNTRIES, shown, country);

/** What to put in the address for a selection: nothing when it is the usual one. */
export const withParam = (shown: OtherCountry[]): { with?: string } => (shown.join(",") === DEFAULT_COUNTRIES.join(",") ? {} : { with: shown.join(",") });

/** The address of the page with only one country beside Britain. */
export const countryHref = (country: OtherCountry) => `${COUNTRIES_PATH}?with=${country}`;

/** One colour per country, the same on every chart. */
export const COUNTRY_COLOURS: Record<Country, string> = {
  GB: "#338ced",
  US: "#e76624",
  DE: "#00a888",
  FR: "#9887ef",
  IT: "#d28e05",
  ES: "#e05a9c",
  NL: "#8bbf3f",
  SE: "#3fc1d9",
  DK: "#cfcfcf",
  NO: "#b07a4f",
};

/** What differs from one of the later European countries to the next: mostly the year its figures start. */
const LATER: Record<Exclude<OtherCountry, "US" | "DE" | "FR">, { name: string; adjective: string; prices?: number; pay: number; growth: number; borrowing: number | null }> = {
  IT: { name: "Italy", adjective: "Italian", pay: 2001, growth: 1996, borrowing: 1980 },
  ES: { name: "Spain", adjective: "Spanish", pay: 2001, growth: 1995, borrowing: 1980 },
  NL: { name: "The Netherlands", adjective: "Dutch", pay: 2000, growth: 1996, borrowing: 1986 },
  SE: { name: "Sweden", adjective: "Swedish", pay: 2009, growth: 1993, borrowing: 1987 },
  DK: { name: "Denmark", adjective: "Danish", pay: 2002, growth: 1995, borrowing: 1983 },
  NO: { name: "Norway", adjective: "Norwegian", prices: 2001, pay: 1997, growth: 1978, borrowing: null },
};

/** The same sentence for each of the later countries, with its own name and years in it. */
const forLater = (sentence: (country: (typeof LATER)[keyof typeof LATER], code: keyof typeof LATER) => string) =>
  Object.fromEntries((Object.keys(LATER) as (keyof typeof LATER)[]).map((code) => [code, sentence(LATER[code], code)])) as Record<keyof typeof LATER, string>;

const possessive = (name: string) => (name.endsWith("s") ? `${name}'` : `${name}'s`);

export interface SharedMeasure {
  id: EconomyIndicator;
  /** A name that fits both countries: "Bank Rate" is Britain's own word. */
  label: string;
  meaning: string;
  /** Where each country measures it differently from Britain, so the lines aren't read too closely. Empty when they match. */
  caveats: Record<OtherCountry, string>;
  /** Said beside the chart, not folded away, when two or more of these countries are shown: their lines are one and the same. */
  sameLine?: { countries: OtherCountry[]; note: string };
  fromZero: boolean;
}

/** The measures both countries publish, in the order the page shows them. */
export const SHARED_MEASURES: SharedMeasure[] = [
  {
    id: "bankRate",
    label: "Central bank interest rate",
    meaning: "Set by each country's central bank",
    caveats: {
      US: "The Federal Reserve sets a range a quarter of a point wide; this is the top of it, the figure usually quoted. The US figures start in 2000.",
      DE: "Germany's rate is set by the European Central Bank for every country that uses the euro. This is its deposit rate, the one that steers the euro area's interest rates today, from the euro's start in 1999.",
      FR: "France's rate is the European Central Bank's too, the same figure as Germany's.",
      ...forLater(({ name }, code) =>
        code === "SE"
          ? "Sweden's is the policy rate of its own central bank, the Riksbank, from 1994."
          : code === "NO"
            ? "Norway's is the policy rate of its own central bank, Norges Bank, from 1991."
            : code === "DK"
              ? "Denmark's is the rate its own central bank, Danmarks Nationalbank, pays on certificates of deposit, from 1992. The bank moves it to hold the krone steady against the euro."
              : `${possessive(name)} rate is the European Central Bank's too.`,
      ),
    },
    sameLine: { countries: EURO_AREA, note: "Countries that use the euro share one rate, so their lines lie exactly on each other and only one can be seen." },
    fromZero: true,
  },
  {
    id: "inflation",
    label: "Inflation",
    meaning: "Consumer prices against a year earlier",
    caveats: {
      US: "The two price indexes are built differently: the American one counts the cost of owning a home, the British one does not.",
      DE: "Both are built to the same European rules, and neither counts the cost of owning a home. Germany's own national index differs a little from this one.",
      FR: "France's is built to the same European rules as Britain's and Germany's.",
      ...forLater(({ name, prices }) => `${possessive(name)} is built to the same European rules as Britain's${prices ? `, from ${prices}` : ""}.`),
    },
    fromZero: true,
  },
  {
    id: "unemployment",
    label: "Unemployment",
    meaning: "Share of people who want work and have none",
    caveats: {
      US: "Britain's figure is an average over three months, America's is for one month, so America's moves sooner and jumps more.",
      DE: "Britain's figure is an average over three months, Germany's is for one month. This is the internationally comparable rate; the one usually quoted in Germany counts everyone registered as unemployed and is about two points higher.",
      FR: "France's is for one month, by the internationally comparable definition.",
      ...forLater(({ name }) => `${possessive(name)} is for one month, by the internationally comparable definition.`),
    },
    fromZero: true,
  },
  {
    id: "wageGrowth",
    label: "Pay growth",
    meaning: "Average pay against a year earlier",
    caveats: {
      US: "Britain's is weekly pay averaged over three months; America's is hourly pay in private firms, for one month, from 2007.",
      DE: "Britain's is weekly pay averaged over three months; Germany's is hourly pay in businesses for a whole quarter, from 1997, and jumps more.",
      FR: "France's is hourly pay in businesses for a whole quarter, from 2009.",
      ...forLater(({ name, pay }) => `${possessive(name)} is hourly pay in businesses for a whole quarter, from ${pay}.`),
    },
    fromZero: true,
  },
  {
    id: "gdpGrowth",
    label: "Economic growth",
    meaning: "What the economy produced, against the quarter before",
    caveats: {
      US: "American headlines quote growth as a yearly pace, about four times these figures. Here both are the change in one quarter.",
      DE: "The German figures start in 1991, after reunification.",
      FR: "The French figures start in 1980.",
      ...forLater(({ adjective, growth }) => `The ${adjective} figures start in ${growth}.`),
    },
    fromZero: true,
  },
  {
    id: "giltYield10y",
    label: "Cost of government borrowing",
    meaning: "The interest rate each government pays to borrow for ten years",
    caveats: {
      US: "",
      DE: "The German figures start in 1997.",
      FR: "France's is the average over each month, from 1980, so it is smoother than the daily figures.",
      ...forLater(({ name, adjective, borrowing }) =>
        borrowing ? `${possessive(name)} is the average over each month, from ${borrowing}, so it is smoother than the daily figures.` : `The ${adjective} figures start in 2019.`,
      ),
    },
    fromZero: true,
  },
];

/** Where another country's figure covers a different stretch of time from Britain's. */
const SPANS: Record<OtherCountry, Partial<Record<EconomyIndicator, Span>>> = {
  US: { unemployment: "month", wageGrowth: "month" },
  DE: { unemployment: "month", wageGrowth: "quarter" },
  FR: { unemployment: "month", wageGrowth: "quarter", giltYield10y: "month" },
  IT: { unemployment: "month", wageGrowth: "quarter", giltYield10y: "month" },
  ES: { unemployment: "month", wageGrowth: "quarter", giltYield10y: "month" },
  NL: { unemployment: "month", wageGrowth: "quarter", giltYield10y: "month" },
  SE: { unemployment: "month", wageGrowth: "quarter", giltYield10y: "month" },
  DK: { unemployment: "month", wageGrowth: "quarter", giltYield10y: "month" },
  NO: { unemployment: "month", wageGrowth: "quarter" },
};

/** The stretch of time a country's figure covers, in words. */
export function countryPeriod(country: Country, id: EconomyIndicator, period: string): string {
  const span = country === "GB" ? undefined : SPANS[country][id];
  return span ? spanLabel(span, period) : periodLabel(id, period);
}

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
