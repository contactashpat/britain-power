import type { DataOf, stationsUpdated } from "@britain-power/events";
import { METERED } from "@britain-power/stations";
import { z } from "zod";

/**
 * Elexon's Physical Notifications: the output each generating unit has told
 * the grid it plans to deliver, as straight-line segments between two times.
 * This file is the only place that knows about units; the rest of the
 * system deals in stations.
 */
const PN_URL = process.env.ELEXON_PN_URL ?? "https://data.elexon.co.uk/bmrs/api/v1/datasets/PN/stream";
/**
 * Elexon's Bid-Offer Acceptances: the control room's instructions to a unit
 * to run above or below its plan, in the same straight-line segments.
 */
const BOALF_URL = process.env.ELEXON_BOALF_URL ?? "https://data.elexon.co.uk/bmrs/api/v1/datasets/BOALF/stream";
const REQUEST_TIMEOUT_MS = 30_000;
const MINUTE_MS = 60_000;
/** An instruction lasts about an hour at most; this reaches well behind the longest. */
const INSTRUCTION_REACH_MS = 3 * 60 * MINUTE_MS;

const responseSchema = z.array(
  z.object({
    nationalGridBmUnit: z.string(),
    timeFrom: z.iso.datetime(),
    timeTo: z.iso.datetime(),
    levelFrom: z.number(),
    levelTo: z.number(),
  }),
);
export type PlanSegment = z.infer<typeof responseSchema>[number];
export type StationOutput = DataOf<typeof stationsUpdated>;

const instructionsSchema = z.array(
  z.object({
    nationalGridBmUnit: z.string(),
    acceptanceNumber: z.number(),
    acceptanceTime: z.iso.datetime(),
    timeFrom: z.iso.datetime(),
    timeTo: z.iso.datetime(),
    levelFrom: z.number(),
    levelTo: z.number(),
  }),
);
export type InstructionSegment = z.infer<typeof instructionsSchema>[number];

async function fetchSegments(address: string, from: Date, to: Date, signal?: AbortSignal): Promise<unknown> {
  const url = new URL(address);
  url.searchParams.set("from", from.toISOString());
  url.searchParams.set("to", to.toISOString());

  const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  const response = await fetch(url, { signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
  if (!response.ok) throw new Error(`Elexon responded ${response.status}`);
  return response.json();
}

/** Every unit's plan segments that overlap the minute around `at`. */
export async function fetchPlans(at: Date, signal?: AbortSignal): Promise<PlanSegment[]> {
  return responseSchema.parse(await fetchSegments(PN_URL, new Date(at.getTime() - MINUTE_MS), new Date(at.getTime() + MINUTE_MS), signal));
}

/** Every instruction that could still be in force at `at`. */
export async function fetchInstructions(at: Date, signal?: AbortSignal): Promise<InstructionSegment[]> {
  return instructionsSchema.parse(await fetchSegments(BOALF_URL, new Date(at.getTime() - INSTRUCTION_REACH_MS), new Date(at.getTime() + MINUTE_MS), signal));
}

/** A unit's level at one moment, on the straight line its segment describes. */
function levelAt(segment: Pick<PlanSegment, "timeFrom" | "timeTo" | "levelFrom" | "levelTo">, time: number): number | null {
  const from = Date.parse(segment.timeFrom);
  const to = Date.parse(segment.timeTo);
  if (time < from || time > to) return null;
  if (to === from) return segment.levelTo;
  return segment.levelFrom + ((segment.levelTo - segment.levelFrom) * (time - from)) / (to - from);
}

/**
 * The level each unit has been told to run at, for the units under an
 * instruction at `at`. A newer instruction replaces an older one from the
 * moment it starts, so only a unit's newest counts: once that has run out
 * the unit is back on its plan, even if an older one reached further.
 */
export function instructedLevels(segments: InstructionSegment[], at: Date): Map<string, number> {
  const time = at.getTime();
  const instructions = new Map<string, { unit: string; issued: number; number: number; starts: number; segments: InstructionSegment[] }>();
  for (const segment of segments) {
    const key = `${segment.nationalGridBmUnit}|${segment.acceptanceNumber}`;
    const held = instructions.get(key);
    const starts = Date.parse(segment.timeFrom);
    if (held) {
      held.starts = Math.min(held.starts, starts);
      held.segments.push(segment);
    } else {
      instructions.set(key, { unit: segment.nationalGridBmUnit, issued: Date.parse(segment.acceptanceTime), number: segment.acceptanceNumber, starts, segments: [segment] });
    }
  }

  const newest = new Map<string, { issued: number; number: number; segments: InstructionSegment[] }>();
  for (const instruction of instructions.values()) {
    if (instruction.starts > time) continue;
    const held = newest.get(instruction.unit);
    if (!held || instruction.issued > held.issued || (instruction.issued === held.issued && instruction.number > held.number)) {
      newest.set(instruction.unit, instruction);
    }
  }

  const levels = new Map<string, number>();
  for (const [unit, instruction] of newest) {
    // Two segments meet at a shared moment; the later one says where the unit goes next.
    const level = instruction.segments
      .toSorted((a, b) => Date.parse(a.timeFrom) - Date.parse(b.timeFrom))
      .reduce<number | null>((found, segment) => levelAt(segment, time) ?? found, null);
    if (level !== null) levels.set(unit, level);
  }
  return levels;
}

/**
 * Add up each station's units at `at`, for the large stations and the
 * smaller wind farms that report to the grid: what each planned, or what it has
 * been told to do instead. A unit with no plan for that moment counts as
 * zero; a station none of whose units has one is left out, so "no reading"
 * is never mistaken for "switched off".
 */
export function toStationOutput(
  segments: PlanSegment[],
  at: Date,
  stations: { id: string; units: string[] }[] = METERED,
  instructions: InstructionSegment[] = [],
): StationOutput | null {
  const time = at.getTime();
  const byUnit = new Map<string, number>();
  for (const segment of segments) {
    const level = levelAt(segment, time);
    if (level !== null) byUnit.set(segment.nationalGridBmUnit, level);
  }
  const instructed = instructedLevels(instructions, at);

  const output: StationOutput["stations"] = [];
  for (const station of stations) {
    const planned = station.units.filter((unit) => byUnit.has(unit));
    if (planned.length === 0) continue;
    let mw = 0;
    let turnedDownMw = 0;
    for (const unit of planned) {
      const plan = byUnit.get(unit)!;
      const level = instructed.get(unit) ?? plan;
      mw += level;
      turnedDownMw += Math.max(plan - level, 0);
    }
    output.push({ id: station.id, mw: Math.round(mw), turnedDownMw: Math.round(turnedDownMw) });
  }
  return output.length > 0 ? { measuredAt: at.toISOString(), stations: output } : null;
}
