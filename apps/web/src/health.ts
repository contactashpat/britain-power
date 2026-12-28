import type { HealthLatest } from "@britain-power/api-contract";
import type { HealthIndicator } from "@britain-power/events";
import { HEALTH_EVENTS } from "./health-events";
import type { ComparePanel, MeasureKit } from "./measures";

export type Indicator = HealthLatest["indicators"][number];

type Unit = "percent" | "per100k" | "people" | "minutes" | "millionPeople";

interface Wording {
  label: string;
  /** One line under the heading: what the number is. */
  meaning: string;
  /** The longer explanation, folded away. */
  about: string;
  source: string;
  unit: Unit;
  /** The level the health service is asked to reach, where there is one. */
  standard?: { value: number; atLeast: boolean };
  /** Start the chart's scale at zero. False where the interest is in moves around a level. */
  fromZero: boolean;
}

const UKHSA = "UK Health Security Agency";
const NHS = "NHS England";

export const WORDING: Record<HealthIndicator, Wording> = {
  aeWithinFourHours: {
    label: "A&E: seen within four hours",
    meaning: "Share of people dealt with inside four hours of arriving",
    about:
      "Of everyone who came to an emergency department, minor injuries unit or urgent treatment centre in the month, the share who were admitted, transferred or sent home within four hours. The standard is 95%; it was last met in early 2016.",
    source: NHS,
    unit: "percent",
    standard: { value: 95, atLeast: true },
    fromZero: false,
  },
  aeTwelveHourWaits: {
    label: "A&E: 12-hour waits for a bed",
    meaning: "People who waited over 12 hours for a bed after doctors decided to admit them",
    about:
      "Sometimes called trolley waits. The clock starts at the decision to admit, not at arrival, so the full time in A&E was longer. These were rare before 2020; they happen when wards are full and patients can't be moved out of A&E.",
    source: NHS,
    unit: "people",
    fromZero: true,
  },
  ambulanceCategory1: {
    label: "Ambulances: life-threatening calls",
    meaning: "Average time to reach a category 1 call, in minutes",
    about:
      "Category 1 is for people whose life is in immediate danger, such as a cardiac arrest. The time runs from the call being connected to the first trained responder arriving. The standard is an average of 7 minutes.",
    source: NHS,
    unit: "minutes",
    standard: { value: 7, atLeast: false },
    fromZero: true,
  },
  ambulanceCategory2: {
    label: "Ambulances: emergency calls",
    meaning: "Average time to reach a category 2 call, in minutes",
    about:
      "Category 2 covers emergencies such as a suspected stroke or heart attack, and is the largest group of calls. The standard is an average of 18 minutes. When ambulances queue outside full hospitals, this is the number that grows.",
    source: NHS,
    unit: "minutes",
    standard: { value: 18, atLeast: false },
    fromZero: true,
  },
  waitingList: {
    label: "Hospital waiting list",
    meaning: "Planned treatments people are waiting to start",
    about:
      "Counts referrals waiting for treatment by a consultant, such as a hip replacement or a cataract operation. Someone waiting for two things is counted twice, so the number of people is somewhat lower. Includes estimates for hospitals that didn't report.",
    source: NHS,
    unit: "millionPeople",
    fromZero: true,
  },
  treatedWithin18Weeks: {
    label: "Waiting less than 18 weeks",
    meaning: "Share of the waiting list that has waited under 18 weeks",
    about:
      "The NHS Constitution says people should start planned treatment within 18 weeks of being referred. The standard is 92% of the list inside that time; it was last met in early 2016.",
    source: NHS,
    unit: "percent",
    standard: { value: 92, atLeast: true },
    fromZero: false,
  },
  fluAdmissions: {
    label: "Flu",
    meaning: "People admitted to hospital with flu in a week, per 100,000",
    about:
      "Measured at a sample of hospital trusts and scaled to the population. Flu arrives each winter, usually peaking between December and February; how high the peak goes varies a great deal from year to year. The newest week is left out until late reports are in.",
    source: UKHSA,
    unit: "per100k",
    fromZero: true,
  },
  rsvAdmissions: {
    label: "RSV",
    meaning: "People admitted to hospital with RSV in a week, per 100,000",
    about:
      "Respiratory syncytial virus gives most people a cold, but it is the main reason babies are admitted to hospital in winter and is also serious for the old. It usually peaks before flu. Measured at a sample of hospital trusts.",
    source: UKHSA,
    unit: "per100k",
    fromZero: true,
  },
  covidPositivity: {
    label: "Covid-19",
    meaning: "Share of Covid tests that come back positive",
    about:
      "Of the laboratory tests done over seven days, mostly on people in hospital, the share that found the virus. Mass testing ended in 2022, so this says whether Covid is rising or falling, not how many people have it.",
    source: UKHSA,
    unit: "percent",
    fromZero: true,
  },
};

/** The order the page shows them in: emergencies, then planned care, then what is going round. */
export const PAGE_ORDER: HealthIndicator[] = [
  "aeWithinFourHours",
  "aeTwelveHourWaits",
  "ambulanceCategory2",
  "ambulanceCategory1",
  "waitingList",
  "treatedWithin18Weeks",
  "fluAdmissions",
  "rsvAdmissions",
  "covidPositivity",
];

export const indicatorsById = (health: HealthLatest) =>
  Object.fromEntries(health.indicators.map((indicator) => [indicator.id, indicator])) as Partial<Record<HealthIndicator, Indicator>>;

const count = new Intl.NumberFormat("en-GB");

/** Minutes as people say them: "8 min 12 s", "36 min 51 s". */
function minutes(value: number): string {
  const seconds = Math.round(value * 60);
  return seconds % 60 === 0 ? `${seconds / 60} min` : `${Math.floor(seconds / 60)} min ${seconds % 60} s`;
}

export function formatValue(id: HealthIndicator, value: number): string {
  switch (WORDING[id].unit) {
    case "percent":
      return `${value.toFixed(1)}%`;
    case "per100k":
      return value.toFixed(1);
    case "people":
      return count.format(Math.round(value));
    case "minutes":
      return minutes(value);
    case "millionPeople":
      return `${value.toFixed(2)} million`;
  }
}

/** The figure for a chart's axis, kept short: "60%", "40k", "30" for minutes, "7m" for millions. */
export function formatTick(id: HealthIndicator, value: number): string {
  const short = String(Number(value.toFixed(2)));
  switch (WORDING[id].unit) {
    case "percent":
      return `${short}%`;
    case "per100k":
      return short;
    case "people":
      return value >= 10_000 ? `${Number((value / 1000).toFixed(1))}k` : count.format(value);
    case "minutes":
      return short;
    case "millionPeople":
      return `${short}m`;
  }
}

/** The standard as it is quoted: "95%", "18 min". */
export const formatStandard = (id: HealthIndicator) => {
  const { standard, unit } = WORDING[id];
  return standard ? `${standard.value}${unit === "minutes" ? " min" : "%"}` : null;
};

/** Whether the newest figure meets the standard. Null where there is no standard. */
export function meetsStandard(indicator: Indicator): boolean | null {
  const standard = WORDING[indicator.id].standard;
  if (!standard) return null;
  return standard.atLeast ? indicator.latest.value >= standard.value : indicator.latest.value <= standard.value;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const LONG_MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** The stretch of time a figure covers, in words: "November 2026", "week of 14 Dec 2026", "21 Dec 2026". */
export function periodLabel(frequency: Indicator["frequency"], period: string): string {
  const [year, month, day] = period.split("-").map(Number) as [number, number, number];
  if (frequency === "monthly") return `${LONG_MONTHS[month - 1]} ${year}`;
  return `${frequency === "weekly" ? "week of " : ""}${day} ${MONTHS[month - 1]} ${year}`;
}

const BEFORE: Record<Indicator["frequency"], string> = { daily: "a week before", weekly: "the week before", monthly: "the month before" };

/**
 * "Up from 72.1% the month before", comparing figures as they are quoted.
 * A daily measure is compared with a week earlier: day to day it barely moves.
 */
export function changeLine(indicator: Indicator): string | null {
  const { latest, id, frequency } = indicator;
  const previous = frequency === "daily" ? indicator.history.at(-8) : indicator.previous;
  if (!previous) return null;
  const [now, then] = [formatValue(id, latest.value), formatValue(id, previous.value)];
  if (now === then) return `Unchanged from ${BEFORE[frequency]}`;
  return `${latest.value > previous.value ? "Up" : "Down"} from ${then} ${BEFORE[frequency]}`;
}

/** How the compare page groups measures: only ones in the same unit and of a similar size share a chart. */
export const COMPARE_PANELS: ComparePanel<HealthIndicator>[] = [
  {
    title: "Seen inside the standard, in percent",
    note: "Both are shares of patients dealt with inside a set time.",
    measures: ["aeWithinFourHours", "treatedWithin18Weeks"],
  },
  { title: "Ambulance response, in minutes", note: "", measures: ["ambulanceCategory2", "ambulanceCategory1"] },
  { title: "12-hour waits for a bed in A&E", note: "", measures: ["aeTwelveHourWaits"] },
  { title: "Planned treatments waiting to start", note: "", measures: ["waitingList"] },
  { title: "Hospital admissions in a week, per 100,000 people", note: "", measures: ["fluAdmissions", "rsvAdmissions"] },
  { title: "Covid tests that are positive", note: "", measures: ["covidPositivity"] },
];

export const MEASURE_COLOURS: Record<HealthIndicator, string> = {
  aeWithinFourHours: "#338ced",
  treatedWithin18Weeks: "#e76624",
  ambulanceCategory2: "#338ced",
  ambulanceCategory1: "#e76624",
  aeTwelveHourWaits: "#338ced",
  waitingList: "#338ced",
  fluAdmissions: "#338ced",
  rsvAdmissions: "#e76624",
  covidPositivity: "#338ced",
};

export const ONE_CHART_COLOURS: Record<HealthIndicator, string> = {
  aeWithinFourHours: "#338ced",
  aeTwelveHourWaits: "#e76624",
  ambulanceCategory2: "#00a888",
  ambulanceCategory1: "#9887ef",
  waitingList: "#d28e05",
  treatedWithin18Weeks: "#e05a9c",
  fluAdmissions: "#8bbf3f",
  rsvAdmissions: "#3fc1d9",
  covidPositivity: "#cfcfcf",
};

/** Everything the shared history and compare pages need to know about the health measures. */
export const HEALTH_KIT: MeasureKit<HealthIndicator> = {
  basePath: "/health",
  name: "health",
  compareTitle: "England's health measures, side by side",
  order: PAGE_ORDER,
  compareDefault: ["aeWithinFourHours", "ambulanceCategory2", "waitingList"],
  wording: WORDING,
  formatValue,
  formatTick,
  periodLabel: (_id, frequency, period) => periodLabel(frequency === "quarterly" ? "monthly" : frequency, period),
  changeLine: (indicator) => changeLine(indicator as Indicator),
  unitOf: (id) => WORDING[id].unit,
  panels: COMPARE_PANELS,
  colours: MEASURE_COLOURS,
  oneChartColours: ONE_CHART_COLOURS,
  events: HEALTH_EVENTS,
  sampledNote: "Weekly and daily measures are shown as the last figure of each month, so a short peak can fall between two points.",
};
