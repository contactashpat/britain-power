import { CARBON_RATINGS, ECONOMY_FREQUENCIES, ECONOMY_INDICATORS, EUROPE_SOURCES, COUNTRIES, FINANCES_INDICATORS, HEALTH_FREQUENCIES, HEALTH_INDICATORS, HIGHLIGHT_KINDS, HIGHLIGHT_SYSTEMS, PARTY_ROLES, floodWarningSchema, fuelSchema, outageSchema, weatherWarningSchema } from "@britain-power/events";
import { z } from "zod";

/** What the API promises the page. Both sides import these schemas. */

export const latestGenerationSchema = z.object({
  measuredAt: z.iso.datetime(),
  /** Metered output by fuel, plus the solar estimate when one is recent enough. */
  fuels: z.array(z.object({ fuel: fuelSchema, mw: z.number() })),
  /** Positive mw is importing into Britain. */
  interconnectors: z.array(
    z.object({ id: z.string(), name: z.string(), country: z.string(), mw: z.number() }),
  ),
  totals: z.object({
    /** Everything generated in Britain: metered power stations plus estimated solar. */
    generationMw: z.number(),
    importMw: z.number(),
    exportMw: z.number(),
    /** Generation plus imports minus exports: what the grid is supplying. */
    supplyMw: z.number(),
  }),
});
export type LatestGeneration = z.infer<typeof latestGenerationSchema>;

export const generationHistorySchema = z.object({
  hours: z.number(),
  points: z.array(
    z.object({
      measuredAt: z.iso.datetime(),
      /** Megawatts by fuel. A fuel missing from a reading is absent, not zero. */
      fuels: z.partialRecord(fuelSchema, z.number()),
      /** Totals across all undersea links, each zero or more. */
      importMw: z.number(),
      exportMw: z.number(),
    }),
  ),
});
export type GenerationHistory = z.infer<typeof generationHistorySchema>;

export const HISTORY_MAX_HOURS = 168;

/** Either part is null until its first reading has been recorded. */
export const latestMarketSchema = z.object({
  price: z
    .object({
      periodStart: z.iso.datetime(),
      /** Wholesale price for the half-hour. Can be negative. */
      gbpPerMwh: z.number(),
    })
    .nullable(),
  carbon: z
    .object({
      periodStart: z.iso.datetime(),
      gramsPerKwh: z.number(),
      /** True while the figure is still a forecast, not yet measured. */
      isForecast: z.boolean(),
      rating: z.enum(CARBON_RATINGS),
    })
    .nullable(),
  /** What a household on a half-hourly tariff pays right now. Null if this half-hour is unknown. */
  household: z
    .object({
      periodStart: z.iso.datetime(),
      pencePerKwh: z.number(),
    })
    .nullable(),
});
export type LatestMarket = z.infer<typeof latestMarketSchema>;

export const marketHistorySchema = z.object({
  hours: z.number(),
  /** Half-hourly, oldest first. */
  prices: z.array(z.object({ periodStart: z.iso.datetime(), gbpPerMwh: z.number() })),
  carbon: z.array(z.object({ periodStart: z.iso.datetime(), gramsPerKwh: z.number() })),
  /** Up to the current half-hour; later periods are known but not returned. */
  household: z.array(z.object({ periodStart: z.iso.datetime(), pencePerKwh: z.number() })),
});
export type MarketHistory = z.infer<typeof marketHistorySchema>;

export const SERVICE_STATES = ["up", "degraded", "down", "unknown"] as const;

export const statusSchema = z.object({
  services: z.array(
    z.object({
      name: z.string(),
      /** unknown: not heard from yet, but the API has only just started listening. */
      state: z.enum(SERVICE_STATES),
      lastSeen: z.iso.datetime().nullable(),
      problems: z.array(z.string()),
    }),
  ),
});
export type Status = z.infer<typeof statusSchema>;

/** What each large station should be producing, by its plan and the control room's instructions, largest first. Empty until the first reading. */
export const stationOutputSchema = z.object({
  measuredAt: z.iso.datetime().nullable(),
  stations: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      fuel: fuelSchema,
      capacityMw: z.number(),
      /** Null when the station has no reading. Negative while pumping. */
      mw: z.number().nullable(),
      /** How far below its plan the control room has told it to run. Zero when it has not. */
      turnedDownMw: z.number().nonnegative(),
    }),
  ),
  /** The smaller wind farms that report to the grid, with the same figures. Only those with a reading. */
  windFarms: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      capacityMw: z.number(),
      mw: z.number(),
      turnedDownMw: z.number().nonnegative(),
    }),
  ),
});
export type StationOutput = z.infer<typeof stationOutputSchema>;

export const FREQUENCY_MAX_MINUTES = 24 * 60;

/** Grid frequency samples, oldest first. */
export const frequencySchema = z.object({
  minutes: z.number(),
  points: z.array(z.object({ measuredAt: z.iso.datetime(), hz: z.number() })),
});
export type Frequency = z.infer<typeof frequencySchema>;

/**
 * Open power cuts, most customers affected first. Only some of Britain's
 * network operators are covered: `operators` says which, and when each last
 * reported. An operator that has gone quiet is listed with `current: false`
 * and its cuts are left out, because they may have been restored since.
 */
export const outagesSchema = z.object({
  operators: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      area: z.string(),
      observedAt: z.iso.datetime().nullable(),
      current: z.boolean(),
    }),
  ),
  outages: z.array(outageSchema.extend({ operator: z.string() })),
});
export type Outages = z.infer<typeof outagesSchema>;

/**
 * Gas. Rates are in millions of cubic metres a day ("mcm a day"), the unit
 * the network is run in; linepack, the gas in the pipes, is a volume in mcm.
 */
const gasFlowsSchema = z.object({
  measuredAt: z.iso.datetime(),
  supplyMcmPerDay: z.number(),
  demandMcmPerDay: z.number(),
  linepackMcm: z.number(),
  /** Where the gas is coming in. `group` says where it is from. */
  entries: z.array(
    z.object({
      id: z.string(),
      label: z.string(),
      group: z.string(),
      lon: z.number(),
      lat: z.number(),
      mcmPerDay: z.number(),
    }),
  ),
  demand: z.object({
    local: z.number(),
    powerStations: z.number(),
    industry: z.number(),
    storage: z.number(),
    exports: z.number(),
  }),
  /** The exports split by pipeline. Null for a reading recorded before the split was kept. */
  exportRoutes: z.object({ ireland: z.number(), belgium: z.number(), netherlands: z.number() }).nullable(),
});

export const gasLatestSchema = z.object({
  /** Null while no reading has been recorded. */
  flows: gasFlowsSchema.nullable(),
  /** The once-a-day figures, each for the gas day it was last published for. */
  price: z.object({ gasDay: z.iso.date(), pencePerKwh: z.number() }).nullable(),
  storage: z.object({ gasDay: z.iso.date(), stockKwh: z.number(), spaceKwh: z.number() }).nullable(),
  linepack: z.object({ gasDay: z.iso.date(), openingMcm: z.number(), predictedClosingMcm: z.number().nullable() }).nullable(),
  /** True when the network operator has asked for more gas today. */
  balancingNotice: z.boolean().nullable(),
});
export type GasLatest = z.infer<typeof gasLatestSchema>;

export const gasHistorySchema = z.object({
  hours: z.number().int().positive(),
  /** Oldest first. `groups` is supply by where the gas is from, keyed by group. */
  points: z.array(
    z.object({
      measuredAt: z.iso.datetime(),
      supplyMcmPerDay: z.number(),
      demandMcmPerDay: z.number(),
      linepackMcm: z.number(),
      groups: z.record(z.string(), z.number()),
    }),
  ),
});
export type GasHistory = z.infer<typeof gasHistorySchema>;

/**
 * Water: flood warnings, rivers and rain, from the Environment Agency, so
 * England only. River levels are in metres on each station's own scale, so
 * they only mean something against that station's usual range.
 */
const riverStateSchema = z.enum(["low", "normal", "high"]);
export type RiverState = z.infer<typeof riverStateSchema>;

export const waterLatestSchema = z.object({
  floods: z.object({
    /** Null when the list has never been read. `current` is false once it is too old to trust. */
    observedAt: z.iso.datetime().nullable(),
    current: z.boolean(),
    /** Most severe first. */
    warnings: z.array(floodWarningSchema),
  }),
  rivers: z.object({
    /** The newest reading among all stations. Stations that have gone quiet are left out. */
    measuredAt: z.iso.datetime().nullable(),
    counts: z.object({ low: z.number().int(), normal: z.number().int(), high: z.number().int() }),
    /** Stations outside their usual range, furthest above it first. */
    notable: z.array(
      z.object({
        id: z.string(),
        name: z.string(),
        river: z.string().nullable(),
        lon: z.number(),
        lat: z.number(),
        level: z.number(),
        typicalLow: z.number(),
        typicalHigh: z.number(),
        state: riverStateSchema,
        measuredAt: z.iso.datetime(),
      }),
    ),
    /** Positions only, as [longitude, latitude], of the stations within their usual range. */
    normal: z.array(z.tuple([z.number(), z.number()])),
  }),
  rain: z
    .object({
      measuredAt: z.iso.datetime(),
      gauges: z.number().int(),
      raining: z.number().int(),
      meanMm: z.number(),
      maxMm: z.number(),
    })
    .nullable(),
});
export type WaterLatest = z.infer<typeof waterLatestSchema>;

export const rainHistorySchema = z.object({
  hours: z.number().int().positive(),
  /** Oldest first, one per 15 minutes. */
  points: z.array(z.object({ measuredAt: z.iso.datetime(), gauges: z.number().int(), raining: z.number().int(), meanMm: z.number() })),
});
export type RainHistory = z.infer<typeof rainHistorySchema>;

/** Weather across the UK right now, and the Met Office's severe weather warnings. */
export const weatherLatestSchema = z.object({
  /** The newest reading. Null when none is recent enough to call "now". */
  measuredAt: z.iso.datetime().nullable(),
  places: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      lon: z.number(),
      lat: z.number(),
      temperatureC: z.number(),
      windMph: z.number(),
      gustMph: z.number().nullable(),
      rainMm: z.number(),
      code: z.number().int(),
    }),
  ),
  warnings: z.object({
    observedAt: z.iso.datetime().nullable(),
    /** False once the list is too old to trust; it is then given empty. */
    current: z.boolean(),
    /** Most serious first. */
    items: z.array(weatherWarningSchema),
  }),
});
export type WeatherLatest = z.infer<typeof weatherLatestSchema>;

/**
 * Electricity across Europe: each country's newest generation by kind of
 * source, in megawatts, and its day-ahead wholesale price. Countries report
 * at different times, an hour or more behind; one with nothing recent is
 * listed with `generation: null`. Britain is not here: it has its own figures.
 */
export const europeLatestSchema = z.object({
  countries: z.array(
    z.object({
      code: z.string(),
      name: z.string(),
      generation: z
        .object({
          measuredAt: z.iso.datetime(),
          sources: z.record(z.enum(EUROPE_SOURCES), z.number()),
          /** Positive is buying in from neighbours. */
          netImportMw: z.number().nullable(),
        })
        .nullable(),
      price: z
        .object({
          periodStart: z.iso.datetime(),
          eurPerMwh: z.number(),
          /** Set when the price is for one part of the country. */
          zoneNote: z.string().nullable(),
        })
        .nullable(),
    }),
  ),
  /**
   * Electricity crossing the borders between the countries followed, Britain
   * included, one entry per border, from the side that reported most
   * recently. `mw` is never negative: it flows from `from` to `to`.
   */
  flows: z.array(z.object({ from: z.string(), to: z.string(), mw: z.number().nonnegative(), measuredAt: z.iso.datetime() })),
});
export type EuropeLatest = z.infer<typeof europeLatestSchema>;

const calendarDay = z.iso.date();

/**
 * The House of Commons: who holds the seats, how it has voted lately, the
 * bills moving through Parliament, what it is due to do next, and the
 * petitions the public has signed most.
 */
export const parliamentLatestSchema = z.object({
  /** Null until the seats have been read. */
  seats: z
    .object({
      asOf: calendarDay,
      total: z.number().int(),
      /** Most seats first. */
      parties: z.array(
        z.object({
          id: z.number().int(),
          name: z.string(),
          abbreviation: z.string(),
          colour: z.string().nullable(),
          seats: z.number().int(),
          role: z.enum(PARTY_ROLES),
        }),
      ),
    })
    .nullable(),
  /** Newest first. */
  divisions: z.array(
    z.object({ id: z.number().int(), heldAt: z.iso.datetime(), title: z.string(), ayes: z.number().int(), noes: z.number().int() }),
  ),
  /** Most recently moved first. */
  bills: z.array(
    z.object({
      id: z.number().int(),
      title: z.string(),
      currentHouse: z.string(),
      originatingHouse: z.string(),
      stage: z.string().nullable(),
      isAct: z.boolean(),
      updatedAt: z.iso.datetime(),
      nextSitting: calendarDay.nullable(),
    }),
  ),
  petitions: z.object({
    observedAt: z.iso.datetime().nullable(),
    /** Most signed first. */
    items: z.array(
      z.object({
        id: z.number().int(),
        action: z.string(),
        signatures: z.number().int(),
        closesOn: calendarDay.nullable(),
        governmentResponded: z.boolean(),
        debateOn: calendarDay.nullable(),
      }),
    ),
  }),
  /** The next day the Commons sits that has business listed, in running order. Null when none is in the diary. */
  nextSitting: z
    .object({
      date: calendarDay,
      items: z.array(
        z.object({
          id: z.number().int(),
          startTime: z.string().nullable(),
          place: z.string(),
          kind: z.string(),
          title: z.string(),
        }),
      ),
    })
    .nullable(),
});
export type ParliamentLatest = z.infer<typeof parliamentLatestSchema>;

const economyPoint = z.object({
  /** The day for a daily measure; the first day of the month or quarter otherwise. */
  period: calendarDay,
  value: z.number(),
});

/** The headline measures of the economy: each one's newest figure, what it was before, and its recent history. */
export const economyLatestSchema = z.object({
  /** Whose economy: a two-letter country code. */
  country: z.enum(COUNTRIES),
  /** Only the measures that have figures. */
  indicators: z.array(
    z.object({
      id: z.enum(ECONOMY_INDICATORS),
      frequency: z.enum(ECONOMY_FREQUENCIES),
      releasedOn: calendarDay.nullable(),
      nextReleaseOn: calendarDay.nullable(),
      latest: economyPoint,
      /** The figure before the newest. */
      previous: economyPoint.nullable(),
      /** The figure a year before the newest, or the last one before that date. */
      yearAgo: economyPoint.nullable(),
      /** Oldest first, ending with `latest`. */
      history: z.array(economyPoint),
    }),
  ),
});
export type EconomyLatest = z.infer<typeof economyLatestSchema>;

/** One measure of the economy over a stretch of time, for a chart. */
export const economyHistorySchema = z.object({
  country: z.enum(COUNTRIES),
  id: z.enum(ECONOMY_INDICATORS),
  frequency: z.enum(ECONOMY_FREQUENCIES),
  /** The oldest figure held, whatever stretch was asked for. */
  earliest: calendarDay,
  /** True when a daily measure is given as the last figure of each month, to keep a long stretch light. */
  monthEnds: z.boolean(),
  /** Oldest first. */
  points: z.array(economyPoint),
});
export type EconomyHistory = z.infer<typeof economyHistorySchema>;

const healthPoint = z.object({
  /** The day for a daily measure; the first day of the week or month otherwise. */
  period: calendarDay,
  value: z.number(),
});

/** How England's health service and its winter illnesses are doing: each measure's newest figure and its history. */
export const healthLatestSchema = z.object({
  /** Only the measures that have figures. */
  indicators: z.array(
    z.object({
      id: z.enum(HEALTH_INDICATORS),
      frequency: z.enum(HEALTH_FREQUENCIES),
      latest: healthPoint,
      /** The figure before the newest. */
      previous: healthPoint.nullable(),
      /** The figure a year before the newest, or the last one before that date. */
      yearAgo: healthPoint.nullable(),
      /** Oldest first, ending with `latest`. */
      history: z.array(healthPoint),
    }),
  ),
});
export type HealthLatest = z.infer<typeof healthLatestSchema>;

/** One measure of health over a stretch of time, for a chart. */
export const healthHistorySchema = z.object({
  id: z.enum(HEALTH_INDICATORS),
  frequency: z.enum(HEALTH_FREQUENCIES),
  /** The oldest figure held, whatever stretch was asked for. */
  earliest: calendarDay,
  /** True when a daily measure is given as the last figure of each month, to keep a long stretch light. */
  monthEnds: z.boolean(),
  /** Oldest first. */
  points: z.array(healthPoint),
});
export type HealthHistory = z.infer<typeof healthHistorySchema>;

const financesPoint = z.object({
  /** The first day of the month. */
  period: calendarDay,
  /** Billions of pounds, except debt against the economy, which is a percentage. */
  value: z.number(),
});

/** The public finances: each measure's newest figure, what it was before, and its recent history. */
export const financesLatestSchema = z.object({
  /** Only the measures that have figures. */
  indicators: z.array(
    z.object({
      id: z.enum(FINANCES_INDICATORS),
      frequency: z.literal("monthly"),
      releasedOn: calendarDay.nullable(),
      nextReleaseOn: calendarDay.nullable(),
      latest: financesPoint,
      /** The figure before the newest. */
      previous: financesPoint.nullable(),
      /** The figure a year before the newest. */
      yearAgo: financesPoint.nullable(),
      /** Oldest first, ending with `latest`. */
      history: z.array(financesPoint),
    }),
  ),
});
export type FinancesLatest = z.infer<typeof financesLatestSchema>;

/** One measure of the public finances over a stretch of time, for a chart. */
export const financesHistorySchema = z.object({
  id: z.enum(FINANCES_INDICATORS),
  frequency: z.literal("monthly"),
  /** The oldest figure held, whatever stretch was asked for. */
  earliest: calendarDay,
  monthEnds: z.boolean(),
  /** Oldest first. */
  points: z.array(financesPoint),
});
export type FinancesHistory = z.infer<typeof financesHistorySchema>;

const highlightPoint = z.object({ period: calendarDay, value: z.number() });

/** Things worth a reader's attention in the newest figures, most recently noticed first. */
export const highlightsSchema = z.object({
  highlights: z.array(
    z.object({
      id: z.string(),
      system: z.enum(HIGHLIGHT_SYSTEMS),
      country: z.enum(COUNTRIES),
      /** One of the system's measure names. */
      indicator: z.string(),
      frequency: z.enum(["daily", "weekly", "monthly", "quarterly"]),
      kind: z.enum(HIGHLIGHT_KINDS),
      /** The figure the highlight is about. */
      period: calendarDay,
      value: z.number(),
      /** For a record, the last time the measure was at least this high or low (null: never, in the figures held). For a change, the figure before. */
      comparedWith: highlightPoint.nullable(),
      /** The oldest figure held when this was worked out. */
      historyFrom: calendarDay,
      noticedAt: z.iso.datetime(),
    }),
  ),
});
export type Highlights = z.infer<typeof highlightsSchema>;
export type HighlightItem = Highlights["highlights"][number];
