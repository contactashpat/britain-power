import type { HighlightItem } from "@britain-power/api-contract";
import { ECONOMY_INDICATORS, FINANCES_INDICATORS, HEALTH_INDICATORS, type EconomyIndicator, type FinancesIndicator, type HealthIndicator } from "@britain-power/events";
import { formatValue as formatEconomy, periodLabel as economyPeriod, WORDING as ECONOMY_WORDING } from "./economy";
import { countryHref, COUNTRY_NAMES, countryPeriod, EURO_AREA, SHARED_MEASURES } from "./economy-countries";
import { formatValue as formatFinances, periodLabel as financesPeriod, WORDING as FINANCES_WORDING } from "./finances";
import { formatValue as formatHealth, periodLabel as healthPeriod, WORDING as HEALTH_WORDING } from "./health";

/** A highlight in words, ready for the page. */
export interface HighlightLine {
  id: string;
  /** The measure's name. */
  label: string;
  /** Named when the figure is not Britain's: "US". */
  place: string | null;
  /** "5.1% in Aug–Oct 2026, the highest since Mar–May 2021". */
  line: string;
  /** The page that shows the measure. */
  href: string;
  /** Whose figure it is. */
  country: HighlightItem["country"];
}

/** How one family of measures names, writes and dates its figures. */
interface Words {
  label: string;
  value: (value: number) => string;
  /** The stretch a figure covers, as it follows "since": "November 2026". */
  period: (period: string) => string;
  /** The word that joins a figure to its period: "4% on 18 Dec 2026", "5.1% in November 2026". */
  joiner: string;
  href: string;
  place: string | null;
}

const isOneOf = <Id extends string>(all: readonly Id[], name: string): name is Id => (all as readonly string[]).includes(name);

/** Null for a measure the page has no words for, such as one a newer service has started to send. */
function wordsFor(item: HighlightItem): Words | null {
  const { indicator, country, frequency } = item;
  const joiner = frequency === "daily" ? "on" : frequency === "weekly" ? "in the" : "in";

  if (item.system === "economy" && isOneOf<EconomyIndicator>(ECONOMY_INDICATORS, indicator)) {
    const value = (figure: number) => formatEconomy(indicator, figure);
    if (country === "GB") {
      return { label: ECONOMY_WORDING[indicator].label, value, period: (period) => economyPeriod(indicator, period), joiner, href: `/economy/${indicator}`, place: null };
    }
    const shared = SHARED_MEASURES.find((measure) => measure.id === indicator);
    return shared ? { label: shared.label, value, period: (period) => countryPeriod(country, indicator, period), joiner, href: countryHref(country), place: COUNTRY_NAMES[country].short } : null;
  }
  if (country !== "GB") return null;
  // A bare rate means nothing on the front page, away from the heading that explains it.
  if (item.system === "health" && isOneOf<HealthIndicator>(HEALTH_INDICATORS, indicator) && frequency !== "quarterly") {
    return { label: HEALTH_WORDING[indicator].label, value: (figure) => `${formatHealth(indicator, figure)}${HEALTH_WORDING[indicator].unit === "per100k" ? " hospital admissions per 100,000 people" : ""}`, period: (period) => healthPeriod(frequency, period), joiner, href: `/health/${indicator}`, place: null };
  }
  if (item.system === "finances" && isOneOf<FinancesIndicator>(FINANCES_INDICATORS, indicator)) {
    // "in the year to November 2026", but "at the end of November 2026".
    const atEnd = financesPeriod(indicator, item.period).startsWith("end of");
    return {
      label: FINANCES_WORDING[indicator].label,
      value: (figure) => formatFinances(indicator, figure),
      period: (period) => (atEnd ? `the ${financesPeriod(indicator, period)}` : financesPeriod(indicator, period)),
      joiner: atEnd ? "at" : "in",
      href: `/finances/${indicator}`,
      place: null,
    };
  }
  return null;
}

/** A highlight as a line for the front page. Null when the page can't word it. */
export function highlightLine(item: HighlightItem): HighlightLine | null {
  const words = wordsFor(item);
  if (!words) return null;
  const figure = `${words.value(item.value)} ${words.joiner} ${words.period(item.period)}`;
  const about = { id: item.id, label: words.label, place: words.place, href: words.href, country: item.country };

  if (item.kind === "raised" || item.kind === "lowered") {
    const verb = item.kind === "raised" ? "Raised" : "Cut";
    return { ...about, line: item.comparedWith ? `${verb} from ${words.value(item.comparedWith.value)} to ${figure}` : `${verb} to ${figure}` };
  }
  const reach = item.comparedWith ? `since ${words.period(item.comparedWith.period)}` : `in figures going back to ${item.historyFrom.slice(0, 4)}`;
  return { ...about, line: `${figure}, the ${item.kind} ${reach}` };
}

const isEuroRate = (item: HighlightItem) => item.system === "economy" && item.indicator === "bankRate" && (EURO_AREA as string[]).includes(item.country);

/**
 * The euro countries share one central bank, so one change to its rate arrives
 * once per country. They are told as one: the first is kept and named "Euro area".
 */
function euroRatesAsOne(items: HighlightItem[]): { item: HighlightItem; place?: string }[] {
  const told = new Set<string>();
  return items.flatMap((item) => {
    if (!isEuroRate(item)) return [{ item }];
    const change = `${item.kind}|${item.period}|${item.value}`;
    if (told.has(change)) return [];
    told.add(change);
    return [{ item, place: "Euro area" }];
  });
}

/**
 * The highlights the page can word, at most `most` of them. Britain's come
 * first, however recently the others were noticed: nine other countries
 * would otherwise push them off the page. Within each group the order given is kept.
 */
export const highlightLines = (items: HighlightItem[], most: number): HighlightLine[] => {
  const worded = euroRatesAsOne(items).flatMap(({ item, place }) => {
    const line = highlightLine(item);
    return line ? [place ? { ...line, place } : line] : [];
  });
  return [...worded.filter((line) => line.place === null), ...worded.filter((line) => line.place !== null)].slice(0, most);
};

/**
 * The highlights about the economies of the countries a page is showing, in
 * the order given, at most `most` of them. Every line names its place, as
 * Britain is only one of several here; the euro's rate is told once when any
 * euro country is among them.
 */
export const countryHighlightLines = (items: HighlightItem[], shown: readonly HighlightItem["country"][], most: number): HighlightLine[] =>
  euroRatesAsOne(items.filter((item) => item.system === "economy" && shown.includes(item.country) && SHARED_MEASURES.some((measure) => measure.id === item.indicator)))
    .flatMap(({ item, place }) => {
      const line = highlightLine(item);
      return line ? [{ ...line, place: place ?? COUNTRY_NAMES[item.country].short }] : [];
    })
    .slice(0, most);
