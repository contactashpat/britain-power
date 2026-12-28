import { Link } from "@tanstack/react-router";
import { calendarTicks, niceTicks } from "../charts/scale";
import { TimeChart } from "../charts/TimeChart";
import { eventsBetween, extremes, type MeasureHistory, type MeasureKit, type MeasureLatest } from "../measures";
import { Page, Tile } from "../page";
import { HISTORY_RANGES, type HistoryRange } from "../server/api";
import { EventList, eventDay, time } from "./events";

const LINE_COLOUR = "#338ced";
export const RANGE_LABELS: Record<HistoryRange, string> = { "1y": "1 year", "5y": "5 years", "15y": "15 years", all: "All" };

interface Props<Id extends string> {
  kit: MeasureKit<Id>;
  /** Null when there is no measure by the name in the address, or it has no figures. */
  page: { indicator: MeasureLatest<Id>; history: MeasureHistory<Id>; range: HistoryRange } | null;
}

export function BackLinks<Id extends string>({ kit }: { kit: MeasureKit<Id> }) {
  return (
    <p className="note">
      <Link to={kit.basePath}>← All {kit.name} measures</Link>
      {" · "}
      <Link to={`${kit.basePath}/compare`}>Compare measures side by side</Link>
    </p>
  );
}

/** One measure over as long as its publisher has kept it, with what was happening marked on the chart. */
export function HistoryPage<Id extends string>({ kit, page }: Props<Id>) {
  if (!page) {
    return (
      <Page title={`${kit.name[0]!.toUpperCase()}${kit.name.slice(1)}`}>
        <p className="notice">There is no measure by that name, or it has no figures yet.</p>
        <BackLinks kit={kit} />
      </Page>
    );
  }

  const { indicator, history, range } = page;
  const { id, frequency, latest } = indicator;
  const wording = kit.wording[id];
  const { points } = history;
  const values = points.map((point) => point.value);
  const times = points.map((point) => time(point.period));
  const stretch = extremes(points);
  const change = kit.changeLine(indicator);
  const format = (value: number) => kit.formatValue(id, value);
  const label = (period: string) => kit.periodLabel(id, frequency, period);
  const events = points.length > 1 ? eventsBetween(kit.events, [id], points[0]!.period, points.at(-1)!.period) : [];
  // A stretch is only offered when it would show something the shorter one doesn't.
  const held = (time(latest.period) - time(history.earliest)) / (365.25 * 86_400_000);
  const offered = (Object.keys(HISTORY_RANGES) as HistoryRange[]).filter((_each, index, all) => {
    const shorter = HISTORY_RANGES[all[index - 1]!];
    return index === 0 || (shorter !== null && shorter < held);
  });

  return (
    <Page title={`${wording.label} over time`}>
      <p className="summary">
        {wording.meaning}. Latest: <strong>{format(latest.value)}</strong> for {label(latest.period)}
        {change && <>. {change}</>}.{" "}
        <span className="updated wraps">
          Figures go back to {label(history.earliest)}. Source: {wording.source}.
        </span>
      </p>

      <nav className="tabs" aria-label="How far back to show">
        {offered.map((each) => (
          <Link
            key={each}
            to={`${kit.basePath}/$indicator`}
            params={{ indicator: id }}
            search={each === "all" ? {} : { range: each }}
            className={each === range ? "chosen" : undefined}
          >
            {RANGE_LABELS[each]}
          </Link>
        ))}
      </nav>

      {stretch && points.length > 1 ? (
        <>
          <section className="card">
            <TimeChart
              times={times}
              series={[{ key: id, label: wording.label, color: LINE_COLOUR, values }]}
              formatValue={format}
              formatTick={(value) => kit.formatTick(id, value)}
              formatMoment={(moment) => label(new Date(moment).toISOString().slice(0, 10))}
              valueTicks={wording.fromZero ? undefined : niceTicks(Math.min(...values), Math.max(...values))}
              timeTicks={calendarTicks(times[0]!, times.at(-1)!, 8)}
              markers={events.map((event) => ({ time: time(event.date), label: event.label, when: eventDay.format(time(event.date)), detail: event.detail }))}
              height={400}
              legend={false}
              ariaLabel={`Line chart of ${wording.label.toLowerCase()} from ${label(points[0]!.period)} to ${label(points.at(-1)!.period)}`}
            />
            <p className="note">
              {history.monthEnds && "Shown as the last figure of each month; choose a shorter stretch to see every day. "}
              {!wording.fromZero && "The scale does not start at zero, so small moves look bigger than they are."}
            </p>
          </section>

          <dl className="tiles">
            <Tile label={`Highest · ${label(stretch.highest.period)}`} value={format(stretch.highest.value)} unit="" />
            <Tile label={`Lowest · ${label(stretch.lowest.period)}`} value={format(stretch.lowest.value)} unit="" />
            <Tile label="Average over this stretch" value={format(stretch.average)} unit="" />
            <Tile label={`Latest · ${label(latest.period)}`} value={format(latest.value)} unit="" />
          </dl>
        </>
      ) : (
        <p className="notice">Not enough history recorded yet. It fills in within a day of the reader starting.</p>
      )}

      <EventList events={events} />

      <section className="card">
        <h2>What this measures</h2>
        <p>{wording.about}</p>
      </section>

      <nav className="measure-links" aria-label="Other measures">
        {kit.order
          .filter((other) => other !== id)
          .map((other) => (
            <Link key={other} to={`${kit.basePath}/$indicator`} params={{ indicator: other }}>
              {kit.wording[other].label}
            </Link>
          ))}
      </nav>
      <BackLinks kit={kit} />
    </Page>
  );
}
