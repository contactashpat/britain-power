import { createFileRoute, Link } from "@tanstack/react-router";
import { calendarTicks, niceTicks } from "../charts/scale";
import { TimeChart } from "../charts/TimeChart";
import { eventsFor } from "../economy-events";
import { changeLine, extremes, formatTick, formatValue, PAGE_ORDER, periodLabel, WORDING } from "../economy";
import { Page, Tile } from "../page";
import { getEconomyMeasure, HISTORY_RANGES, isHistoryRange, type HistoryRange } from "../server/api";

const LINE_COLOUR = "#338ced";
const RANGE_LABELS: Record<HistoryRange, string> = { "1y": "1 year", "5y": "5 years", "15y": "15 years", all: "All" };

export const Route = createFileRoute("/economy_/$indicator")({
  validateSearch: (search): { range?: HistoryRange } => (isHistoryRange(search.range) && search.range !== "all" ? { range: search.range } : {}),
  loaderDeps: ({ search }) => ({ range: search.range ?? "all" }),
  loader: ({ params, deps }) => getEconomyMeasure({ data: { indicator: params.indicator, range: deps.range } }),
  head: ({ loaderData }) => ({ meta: [{ title: loaderData ? `${WORDING[loaderData.indicator.id].label} over time` : "Economy" }] }),
  component: Measure,
  errorComponent: () => (
    <Page title="Economy">
      <p className="notice">The data service isn't responding. Try again in a moment.</p>
      <BackLink />
    </Page>
  ),
});

const BackLink = () => (
  <p className="note">
    <Link to="/economy">← All economy measures</Link>
    {" · "}
    <Link to="/economy/compare">Compare measures side by side</Link>
  </p>
);

const eventDay = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const time = (period: string) => Date.parse(`${period}T00:00:00Z`);

/** One measure of the economy over as long as its publisher has kept it. */
function Measure() {
  const page = Route.useLoaderData();
  if (!page) {
    return (
      <Page title="Economy">
        <p className="notice">There is no measure by that name, or it has no figures yet.</p>
        <BackLink />
      </Page>
    );
  }

  const { indicator, history, range } = page;
  const { id, latest } = indicator;
  const wording = WORDING[id];
  const { points } = history;
  const values = points.map((point) => point.value);
  const times = points.map((point) => time(point.period));
  const stretch = extremes(points);
  const change = changeLine(indicator);
  const format = (value: number) => formatValue(id, value);
  const events = points.length > 1 ? eventsFor(id, points[0]!.period, points.at(-1)!.period) : [];
  // A stretch is only offered when it would show something the shorter one doesn't.
  const held = (time(latest.period) - time(history.earliest)) / (365.25 * 86_400_000);
  const offered = (Object.keys(HISTORY_RANGES) as HistoryRange[]).filter((each, index, all) => {
    const shorter = HISTORY_RANGES[all[index - 1]!];
    return index === 0 || (shorter !== null && shorter < held);
  });

  return (
    <Page title={`${wording.label} over time`}>
      <p className="summary">
        {wording.meaning}. Latest: <strong>{format(latest.value)}</strong> for {periodLabel(id, latest.period)}
        {change && <>. {change}</>}.{" "}
        <span className="updated wraps">
          Figures go back to {periodLabel(id, history.earliest)}. Source: {wording.source}.
        </span>
      </p>

      <nav className="tabs" aria-label="How far back to show">
        {offered.map((each) => (
          <Link
            key={each}
            to="/economy/$indicator"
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
              formatTick={(value) => formatTick(id, value)}
              formatMoment={(moment) => periodLabel(id, new Date(moment).toISOString().slice(0, 10))}
              valueTicks={wording.fromZero ? undefined : niceTicks(Math.min(...values), Math.max(...values))}
              timeTicks={calendarTicks(times[0]!, times.at(-1)!, 8)}
              markers={events.map((event) => ({ time: time(event.date), label: event.label, when: eventDay.format(time(event.date)), detail: event.detail }))}
              height={400}
              legend={false}
              ariaLabel={`Line chart of ${wording.label.toLowerCase()} from ${periodLabel(id, points[0]!.period)} to ${periodLabel(id, points.at(-1)!.period)}`}
            />
            <p className="note">
              {history.monthEnds && "Shown as the last figure of each month; choose a shorter stretch to see every day. "}
              {!wording.fromZero && "The scale does not start at zero, so small moves look bigger than they are."}
            </p>
          </section>

          <dl className="tiles">
            <Tile label={`Highest · ${periodLabel(id, stretch.highest.period)}`} value={format(stretch.highest.value)} unit="" />
            <Tile label={`Lowest · ${periodLabel(id, stretch.lowest.period)}`} value={format(stretch.lowest.value)} unit="" />
            <Tile label="Average over this stretch" value={format(stretch.average)} unit="" />
            <Tile label={`Latest · ${periodLabel(id, latest.period)}`} value={format(latest.value)} unit="" />
          </dl>
        </>
      ) : (
        <p className="notice">Not enough history recorded yet. It fills in within a day of the economy reader starting.</p>
      )}

      {events.length > 0 && (
        <section className="card">
          <h2>What was happening</h2>
          <ol className="events">
            {events.map((event, index) => (
              <li key={event.date}>
                <span className="number">{index + 1}</span>
                <span>
                  <strong>{event.label}</strong> <span className="when">· {eventDay.format(time(event.date))}</span>
                </span>
                <p>{event.detail}</p>
              </li>
            ))}
          </ol>
          <p className="note">
            These mark what was going on at the time. A chart can show that two things happened together; it can't show that one caused the
            other.
          </p>
        </section>
      )}

      <section className="card">
        <h2>What this measures</h2>
        <p>{wording.about}</p>
      </section>

      <nav className="measure-links" aria-label="Other measures">
        {PAGE_ORDER.filter((other) => other !== id).map((other) => (
          <Link key={other} to="/economy/$indicator" params={{ indicator: other }}>
            {WORDING[other].label}
          </Link>
        ))}
      </nav>
      <BackLink />
    </Page>
  );
}
