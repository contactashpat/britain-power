import type { EconomyIndicator } from "@britain-power/events";

export interface HistoricEvent {
  /** The day it happened, or began. */
  date: string;
  /** A few words, for the chart. */
  label: string;
  /** What happened, in a sentence or two. Says what was going on, not that it caused what the chart shows. */
  detail: string;
  /** The measures whose charts it is marked on. */
  measures: EconomyIndicator[];
}

/**
 * Moments that help in reading the charts. There is no public feed of
 * these: the list is written by hand, kept short, and limited to events
 * that are widely agreed to have mattered to the measure they sit on.
 * Oldest first.
 */
export const HISTORIC_EVENTS: HistoricEvent[] = [
  {
    date: "1973-10-17",
    label: "Oil embargo",
    detail: "Arab oil producers cut supplies to the West and the price of oil roughly quadrupled within months. Britain entered a recession with fast-rising prices.",
    measures: ["gdpGrowth", "unemployment", "employment"],
  },
  {
    date: "1976-09-29",
    label: "Britain asks the IMF for a loan",
    detail: "With the pound falling and inflation high, the government applied to the International Monetary Fund for the largest loan it had then made, and agreed to cut spending in return.",
    measures: ["bankRate", "usdPerGbp", "gdpGrowth"],
  },
  {
    date: "1985-09-22",
    label: "Plaza Accord",
    detail: "The United States, Japan, West Germany, France and Britain agreed to act together to bring down the value of the dollar, which had risen steeply. The pound had touched a record low near $1.05 earlier that year.",
    measures: ["usdPerGbp"],
  },
  {
    date: "1987-10-19",
    label: "Black Monday",
    detail: "Share prices around the world fell by about a fifth in a day. Central banks, including the Bank of England, cut interest rates in the weeks after.",
    measures: ["bankRate", "usdPerGbp"],
  },
  {
    date: "1990-10-08",
    label: "Britain joins the ERM",
    detail: "The pound was tied to other European currencies through the Exchange Rate Mechanism, which meant keeping interest rates high enough to hold its value against the German mark.",
    measures: ["bankRate", "usdPerGbp", "inflation", "unemployment", "gdpGrowth"],
  },
  {
    date: "1992-09-16",
    label: "Black Wednesday",
    detail: "After a day of heavy selling of the pound, and interest rates briefly announced at 15%, Britain left the Exchange Rate Mechanism. The pound fell and interest rates were cut over the following months.",
    measures: ["bankRate", "usdPerGbp", "inflation", "unemployment", "gdpGrowth"],
  },
  {
    date: "1997-05-06",
    label: "Bank of England made independent",
    detail: "The new government handed the setting of interest rates from the Chancellor to the Bank of England, with a target for inflation.",
    measures: ["bankRate", "inflation", "giltYield10y"],
  },
  {
    date: "1999-01-01",
    label: "The euro begins",
    detail: "Eleven countries adopted the euro as their shared currency. Britain stayed out. Notes and coins followed in 2002.",
    measures: ["eurPerGbp"],
  },
  {
    date: "2001-09-11",
    label: "September 11 attacks",
    detail: "After the attacks in the United States, central banks cut interest rates together to steady financial markets.",
    measures: ["bankRate", "usdPerGbp", "giltYield10y"],
  },
  {
    date: "2007-09-14",
    label: "Run on Northern Rock",
    detail: "Savers queued to withdraw their money from Northern Rock, the first run on a British bank in over a century, as lending between banks dried up.",
    measures: ["bankRate", "usdPerGbp", "eurPerGbp", "giltYield10y"],
  },
  {
    date: "2008-09-15",
    label: "Lehman Brothers collapses",
    detail: "The failure of the American investment bank turned a credit squeeze into a worldwide financial crisis. Britain rescued several of its banks weeks later and fell into its deepest recession since the war.",
    measures: ["bankRate", "inflation", "unemployment", "employment", "wageGrowth", "gdpGrowth", "usdPerGbp", "eurPerGbp", "giltYield10y"],
  },
  {
    date: "2009-03-05",
    label: "Rates cut to 0.5%, money creation begins",
    detail: "The Bank of England cut its rate to 0.5%, then the lowest in its history, and began buying government bonds with newly created money, known as quantitative easing.",
    measures: ["bankRate", "giltYield10y"],
  },
  {
    date: "2011-01-04",
    label: "VAT raised to 20%",
    detail: "The main rate of VAT, a tax on most things people buy, rose from 17.5% to 20%, which fed directly into prices for the following year.",
    measures: ["inflation"],
  },
  {
    date: "2016-06-23",
    label: "Vote to leave the EU",
    detail: "Britain voted in a referendum to leave the European Union. The pound fell sharply overnight, and the Bank of England cut its rate that August.",
    measures: ["bankRate", "inflation", "usdPerGbp", "eurPerGbp", "giltYield10y"],
  },
  {
    date: "2020-03-23",
    label: "First Covid lockdown",
    detail: "People were told to stay at home and much of the economy closed. The Bank of England cut its rate to 0.1% and the government paid the wages of millions of workers kept on by their employers.",
    measures: ["bankRate", "inflation", "unemployment", "employment", "wageGrowth", "gdpGrowth", "usdPerGbp", "eurPerGbp", "giltYield10y"],
  },
  {
    date: "2021-09-30",
    label: "Furlough scheme ends",
    detail: "The government stopped paying the wages of workers kept on through the pandemic. Pay figures around this time are distorted by people moving on and off the scheme.",
    measures: ["unemployment", "employment", "wageGrowth"],
  },
  {
    date: "2022-02-24",
    label: "Russia invades Ukraine",
    detail: "Gas and oil prices, already rising, jumped as Europe lost much of its supply of Russian gas. Energy bills and food prices rose steeply through the year.",
    measures: ["bankRate", "inflation", "wageGrowth", "gdpGrowth", "giltYield10y"],
  },
  {
    date: "2022-09-23",
    label: "The mini-budget",
    detail: "The government announced large tax cuts paid for by borrowing. The pound fell to a record low against the dollar and the cost of government borrowing jumped; the Bank of England stepped in to buy bonds, and most of the plans were reversed within weeks.",
    measures: ["bankRate", "usdPerGbp", "eurPerGbp", "giltYield10y"],
  },
  {
    date: "2025-04-02",
    label: "United States announces sweeping tariffs",
    detail: "The United States announced import taxes on goods from almost every country. Share prices fell around the world and currencies and bond markets swung for weeks.",
    measures: ["usdPerGbp", "giltYield10y"],
  },
];

/** The events marked on one measure's chart between two days, oldest first. */
export const eventsFor = (measure: EconomyIndicator, from: string, to: string) =>
  HISTORIC_EVENTS.filter((event) => event.measures.includes(measure) && event.date >= from && event.date <= to);

/** The events marked on any of several measures between two days, oldest first. */
export const eventsForAny = (measures: EconomyIndicator[], from: string, to: string) =>
  HISTORIC_EVENTS.filter((event) => event.measures.some((measure) => measures.includes(measure)) && event.date >= from && event.date <= to);
