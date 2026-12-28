import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { calendarTicks, niceTicks } from "../charts/scale";
import { TimeChart } from "../charts/TimeChart";
import { chosenFrom, eventsBetween, onMonths, rescaled, toggledIn, type MeasureHistory, type MeasureKit } from "../measures";
import { Page } from "../page";
import { HISTORY_RANGES, isHistoryRange, type HistoryRange } from "../server/api";
import { EventList, eventDay, time } from "./events";
import { RANGE_LABELS } from "./HistoryPage";

export const DEFAULT_COMPARE_RANGE: HistoryRange = "15y";

/** What the compare page keeps in its address. */
export interface CompareSearch {
  /** The chosen measures, separated by commas. The family's default when left out. */
  show?: string;
  range?: HistoryRange;
  /** "one" draws every chosen measure on a single chart, each on its own scale. */
  view?: "one";
}

/** Tidies whatever is in the address into a search this page understands. */
export const compareSearch = <Id extends string>(kit: MeasureKit<Id>, search: Record<string, unknown>): CompareSearch => ({
  ...(typeof search.show === "string" && search.show ? { show: chosenFrom(kit.order, kit.compareDefault, search.show).join(",") } : {}),
  ...(isHistoryRange(search.range) && search.range !== DEFAULT_COMPARE_RANGE ? { range: search.range } : {}),
  ...(search.view === "one" ? { view: "one" as const } : {}),
});

interface Props<Id extends string> {
  kit: MeasureKit<Id>;
  page: { series: MeasureHistory<Id>[]; range: HistoryRange };
  search: CompareSearch;
}

const monthYear = new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });

/** Chosen measures over the same stretch of time, in charts that line up, so one can be read against another. */
export function ComparePage<Id extends string>({ kit, page, search }: Props<Id>) {
  const to = `${kit.basePath}/compare` as const;
  const shown = chosenFrom(kit.order, kit.compareDefault, search.show);
  const { months, values } = onMonths(page.series.map((each) => ({ id: each.id, points: each.points })));
  const times = months.map(time);
  // One pointer position for every chart, so a moment can be read down the page.
  const [hover, setHover] = useState<number | null>(null);

  const panels = kit.panels
    .map((panel) => ({ ...panel, measures: panel.measures.filter((id) => shown.includes(id) && values[id]) }))
    .filter((panel) => panel.measures.length > 0);
  const events = months.length > 1 ? eventsBetween(kit.events, shown, months[0]!, `${months.at(-1)!.slice(0, 8)}31`) : [];
  const markers = events.map((event) => ({ time: time(event.date), label: event.label, when: eventDay.format(time(event.date)), detail: event.detail }));
  const oneChart = search.view === "one";
  const colours = oneChart ? kit.oneChartColours : kit.colours;
  const searchFor = (show: Id[], range: HistoryRange, one = oneChart): CompareSearch => ({
    show: show.join(","),
    ...(range === DEFAULT_COMPARE_RANGE ? {} : { range }),
    ...(one ? { view: "one" as const } : {}),
  });
  const drawn = shown.filter((id) => values[id]).map((id) => ({ id, ...rescaled(values[id]!) }));
  const between = times.length > 1 ? `from ${monthYear.format(times[0]!)} to ${monthYear.format(times.at(-1)!)}` : "";

  return (
    <Page title={kit.compareTitle}>
      <p className="summary">
        Pick measures to see how they moved together.{" "}
        <span className="updated wraps">
          Every chart covers the same months, and pointing at one shows that month on all of them. {kit.sampledNote}
        </span>
      </p>

      <nav className="chips" aria-label="Measures to show">
        {kit.order.map((id) => (
          <Link
            key={id}
            to={to}
            search={searchFor(toggledIn(kit.order, shown, id), page.range)}
            className={shown.includes(id) ? "chosen" : undefined}
            aria-pressed={shown.includes(id)}
            replace
          >
            <span className="swatch" style={{ background: shown.includes(id) ? colours[id] : "transparent" }} />
            {kit.wording[id].label}
          </Link>
        ))}
        <Link to={to} search={searchFor([...kit.order], page.range)} className="all" replace>
          Select all
        </Link>
      </nav>
      <nav className="tabs" aria-label="How to draw them">
        <Link to={to} search={searchFor(shown, page.range, false)} className={oneChart ? undefined : "chosen"} replace>
          Separate charts
        </Link>
        <Link to={to} search={searchFor(shown, page.range, true)} className={oneChart ? "chosen" : undefined} replace>
          One chart
        </Link>
      </nav>{" "}
      <nav className="tabs" aria-label="How far back to show">
        {(Object.keys(HISTORY_RANGES) as HistoryRange[]).map((each) => (
          <Link key={each} to={to} search={searchFor(shown, each)} className={each === page.range ? "chosen" : undefined} replace>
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
              label: kit.wording[id].label,
              color: colours[id],
              values: stretched,
              format: (value: number) => kit.formatValue(id, back(value)),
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
            ariaLabel={`Line chart of ${drawn.map(({ id }) => kit.wording[id].label.toLowerCase()).join(", ")}, each on its own scale, ${between}`}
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
          const fromZero = panel.measures.every((id) => kit.wording[id].fromZero);
          const first = panel.measures[0]!;
          // When measures in one chart are written differently, such as dollars and euros, the scale carries plain numbers.
          const oneUnit = new Set(panel.measures.map(kit.unitOf)).size === 1;
          return (
            <section className="card" key={panel.title}>
              <h2>{panel.title}</h2>
              <TimeChart
                times={times}
                series={panel.measures.map((id) => ({
                  key: id,
                  label: kit.wording[id].label,
                  color: colours[id],
                  values: values[id]!,
                  format: (value: number) => kit.formatValue(id, value),
                }))}
                formatValue={(value) => kit.formatValue(first, value)}
                formatTick={(value) => (oneUnit ? kit.formatTick(first, value) : value.toFixed(2))}
                formatMoment={(moment) => monthYear.format(moment)}
                valueTicks={fromZero ? undefined : niceTicks(Math.min(...all), Math.max(...all))}
                timeTicks={calendarTicks(times[0]!, times.at(-1)!, 8)}
                markers={markers}
                pins={index === 0}
                hover={hover}
                onHover={setHover}
                height={index === 0 ? 340 : 200}
                ariaLabel={`Line chart of ${panel.measures.map((id) => kit.wording[id].label.toLowerCase()).join(", ")} ${between}`}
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

      <EventList events={events} />

      <p className="note">
        <Link to={kit.basePath}>← All {kit.name} measures</Link>
      </p>
    </Page>
  );
}
