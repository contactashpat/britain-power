import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { calendarTicks, niceTicks } from "../charts/scale";
import { TimeChart } from "../charts/TimeChart";
import { COMPARE_PANELS, formatTick, formatValue, MEASURE_COLOURS, measuresFrom, ONE_CHART_COLOURS, onMonths, PAGE_ORDER, rescaled, toggled, WORDING } from "../economy";
import { eventsForAny } from "../economy-events";
import { Page } from "../page";
import { getEconomyCompare, HISTORY_RANGES, isHistoryRange, type HistoryRange } from "../server/api";
import type { EconomyIndicator } from "@britain-power/events";

const TITLE = "The economy's measures, side by side";
const RANGE_LABELS: Record<HistoryRange, string> = { "1y": "1 year", "5y": "5 years", "15y": "15 years", all: "All" };
const DEFAULT_RANGE: HistoryRange = "15y";

interface Search {
  show?: string;
  range?: HistoryRange;
  /** "one" draws every chosen measure on a single chart, each on its own scale. */
  view?: "one";
}

export const Route = createFileRoute("/economy_/compare")({
  validateSearch: (search): Search => ({
    ...(typeof search.show === "string" && search.show ? { show: measuresFrom(search.show).join(",") } : {}),
    ...(isHistoryRange(search.range) && search.range !== DEFAULT_RANGE ? { range: search.range } : {}),
    ...(search.view === "one" ? { view: "one" as const } : {}),
  }),
  loaderDeps: ({ search }) => ({ show: search.show ?? "", range: search.range ?? DEFAULT_RANGE }),
  loader: ({ deps }) => getEconomyCompare({ data: { measures: measuresFrom(deps.show), range: deps.range } }),
  head: () => ({ meta: [{ title: TITLE }] }),
  component: Compare,
  errorComponent: () => (
    <Page title={TITLE}>
      <p className="notice">The data service isn't responding. Try again in a moment.</p>
    </Page>
  ),
});

const time = (period: string) => Date.parse(`${period}T00:00:00Z`);
const monthYear = new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
const eventDay = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** Chosen measures over the same stretch of time, in charts that line up, so one can be read against another. */
function Compare() {
  const page = Route.useLoaderData();
  const search = Route.useSearch();
  const shown = measuresFrom(search.show);
  const { months, values } = onMonths(page.series.map((each) => ({ id: each.id, points: each.points })));
  const times = months.map(time);
  // One pointer position for every chart, so a moment can be read down the page.
  const [hover, setHover] = useState<number | null>(null);

  const panels = COMPARE_PANELS.map((panel) => ({ ...panel, measures: panel.measures.filter((id) => shown.includes(id) && values[id]) })).filter(
    (panel) => panel.measures.length > 0,
  );
  const events = months.length > 1 ? eventsForAny(shown, months[0]!, `${months.at(-1)!.slice(0, 8)}31`) : [];
  const markers = events.map((event) => ({ time: time(event.date), label: event.label, when: eventDay.format(time(event.date)), detail: event.detail }));
  const oneChart = search.view === "one";
  const colours = oneChart ? ONE_CHART_COLOURS : MEASURE_COLOURS;
  const searchFor = (show: EconomyIndicator[], range: HistoryRange, one = oneChart): Search => ({
    show: show.join(","),
    ...(range === DEFAULT_RANGE ? {} : { range }),
    ...(one ? { view: "one" as const } : {}),
  });
  const drawn = shown.filter((id) => values[id]).map((id) => ({ id, ...rescaled(values[id]!) }));

  return (
    <Page title={TITLE}>
      <p className="summary">
        Pick measures to see how they moved together.{" "}
        <span className="updated wraps">
          Every chart covers the same months, and pointing at one shows that month on all of them. Daily measures are shown as the last figure
          of each month.
        </span>
      </p>

      <nav className="chips" aria-label="Measures to show">
        {PAGE_ORDER.map((id) => (
          <Link
            key={id}
            to="/economy/compare"
            search={searchFor(toggled(shown, id), page.range)}
            className={shown.includes(id) ? "chosen" : undefined}
            aria-pressed={shown.includes(id)}
            replace
          >
            <span className="swatch" style={{ background: shown.includes(id) ? colours[id] : "transparent" }} />
            {WORDING[id].label}
          </Link>
        ))}
        <Link to="/economy/compare" search={searchFor([...PAGE_ORDER], page.range)} className="all" replace>
          Select all
        </Link>
      </nav>
      <nav className="tabs" aria-label="How to draw them">
        <Link to="/economy/compare" search={searchFor(shown, page.range, false)} className={oneChart ? undefined : "chosen"} replace>
          Separate charts
        </Link>
        <Link to="/economy/compare" search={searchFor(shown, page.range, true)} className={oneChart ? "chosen" : undefined} replace>
          One chart
        </Link>
      </nav>{" "}
      <nav className="tabs" aria-label="How far back to show">
        {(Object.keys(HISTORY_RANGES) as HistoryRange[]).map((each) => (
          <Link key={each} to="/economy/compare" search={searchFor(shown, each)} className={each === page.range ? "chosen" : undefined} replace>
            {RANGE_LABELS[each]}
          </Link>
        ))}
      </nav>

      {panels.length === 0 || times.length < 2 ? (
        <p className="notice">No figures recorded for these measures yet.</p>
      ) : oneChart ? (
        <section className="card">
          <h2>Every chosen measure on one chart</h2>
          <TimeChart
            times={times}
            series={drawn.map(({ id, values: stretched, back }) => ({
              key: id,
              label: WORDING[id].label,
              color: colours[id],
              values: stretched,
              format: (value: number) => formatValue(id, back(value)),
            }))}
            formatValue={(value) => `${Math.round(value)}`}
            formatTick={(value) => (value === 0 ? "low" : value === 100 ? "high" : "")}
            formatMoment={(moment) => monthYear.format(moment)}
            valueTicks={[0, 50, 100]}
            timeTicks={calendarTicks(times[0]!, times.at(-1)!, 8)}
            markers={markers}
            hover={hover}
            onHover={setHover}
            height={460}
            ariaLabel={`Line chart of ${drawn.map(({ id }) => WORDING[id].label.toLowerCase()).join(", ")}, each on its own scale, from ${monthYear.format(times[0]!)} to ${monthYear.format(times.at(-1)!)}`}
          />
          <p className="note">
            These measures are in different units, so each line is stretched to run from its own lowest figure in this stretch to its own
            highest. Read this chart for timing, which rose or fell first, and not for height: two lines at the same level are not at the same
            value. Point at the chart for the real figures.
          </p>
        </section>
      ) : (
        panels.map((panel, index) => {
          const all = panel.measures.flatMap((id) => values[id]!.filter((value) => value !== null));
          const fromZero = panel.measures.every((id) => WORDING[id].fromZero);
          const first = panel.measures[0]!;
          // Dollars and euros share a chart, so its scale carries no currency sign; the tooltip names each.
          const oneUnit = new Set(panel.measures.map((id) => `${WORDING[id].prefix ?? ""}|${WORDING[id].suffix ?? ""}`)).size === 1;
          return (
            <section className="card" key={panel.title}>
              <h2>{panel.title}</h2>
              <TimeChart
                times={times}
                series={panel.measures.map((id) => ({ key: id, label: WORDING[id].label, color: MEASURE_COLOURS[id], values: values[id]!, format: (value: number) => formatValue(id, value) }))}
                formatValue={(value) => formatValue(first, value)}
                formatTick={(value) => (oneUnit ? formatTick(first, value) : value.toFixed(2))}
                formatMoment={(moment) => monthYear.format(moment)}
                valueTicks={fromZero ? undefined : niceTicks(Math.min(...all), Math.max(...all))}
                timeTicks={calendarTicks(times[0]!, times.at(-1)!, 8)}
                markers={markers}
                pins={index === 0}
                hover={hover}
                onHover={setHover}
                height={index === 0 ? 340 : 200}
                ariaLabel={`Line chart of ${panel.measures.map((id) => WORDING[id].label.toLowerCase()).join(", ")} from ${monthYear.format(times[0]!)} to ${monthYear.format(times.at(-1)!)}`}
              />
              <p className="note">
                {panel.note}
                {panel.note && !fromZero && " "}
                {!fromZero && "The scale does not start at zero, so small moves look bigger than they are."}
              </p>
            </section>
          );
        })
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

      <p className="note">
        <Link to="/economy">← All economy measures</Link>
      </p>
    </Page>
  );
}
