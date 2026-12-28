import { z } from "zod";
import { defineEvent } from "./envelope.ts";
import { COUNTRIES } from "./economy.ts";

/** The families of measures that are watched for anything worth pointing out. */
export const HIGHLIGHT_SYSTEMS = ["economy", "health", "finances"] as const;
export type HighlightSystem = (typeof HIGHLIGHT_SYSTEMS)[number];

/**
 * What was noticed about a measure's newest figure:
 * - "highest" / "lowest": it has not been this high or low for years;
 * - "raised" / "lowered": a figure somebody sets (an interest rate) was changed.
 */
export const HIGHLIGHT_KINDS = ["highest", "lowest", "raised", "lowered"] as const;
export type HighlightKind = (typeof HIGHLIGHT_KINDS)[number];

const point = z.object({ period: z.iso.date(), value: z.number() });

/**
 * Something worth a reader's attention in the figures the readers publish.
 * Unlike those events, this one is not read from anywhere: it is worked out
 * from them, by a service that both listens and publishes.
 *
 * The event carries facts, not a sentence: how to word it is the page's job.
 */
export const highlightNoticed = defineEvent(
  "highlights.noticed",
  z.object({
    /**
     * Names the fact, so noticing it twice is one highlight. A measure that
     * sets a new record every day of a month keeps one id for that month:
     * the later event replaces the earlier.
     */
    id: z.string().min(1),
    system: z.enum(HIGHLIGHT_SYSTEMS),
    country: z.enum(COUNTRIES),
    /** One of the system's own measure names, e.g. "bankRate". */
    indicator: z.string().min(1),
    frequency: z.enum(["daily", "weekly", "monthly", "quarterly"]),
    kind: z.enum(HIGHLIGHT_KINDS),
    /** The figure the highlight is about. */
    period: z.iso.date(),
    value: z.number(),
    /**
     * For a record, the last time the measure was at least this high (or
     * low); null when it never was in the figures held. For a change, the
     * figure before it.
     */
    comparedWith: point.nullable(),
    /** The oldest figure held when this was worked out: a record is only a record that far back. */
    historyFrom: z.iso.date(),
  }),
  { durable: true },
);
