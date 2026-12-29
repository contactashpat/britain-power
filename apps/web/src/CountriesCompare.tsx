import { Link } from "@tanstack/react-router";
import type { Country } from "@britain-power/events";
import { useState } from "react";
import { calendarTicks, niceTicks } from "./charts/scale";
import { TimeChart } from "./charts/TimeChart";
import { formatTick, formatValue } from "./economy";
import { aligned, COMPARISONS, COUNTRY_COLOURS, COUNTRY_NAMES, latestLine, SHARED_MEASURES, type OtherCountry } from "./economy-countries";
import { RANGE_LABELS } from "./history/HistoryPage";
import { Page } from "./page";
import { isHistoryRange, type CountriesPage, type HistoryRange } from "./server/api";

export const COUNTRIES_DEFAULT_RANGE: HistoryRange = "15y";
const RANGES: HistoryRange[] = ["5y", "15y", "all"];
const monthYear = new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
const time = (period: string) => Date.parse(`${period}T00:00:00Z`);

/** The range in a page's address, kept only when it is not the default. */
export const countriesSearch = (search: Record<string, unknown>): { range?: HistoryRange } =>
  isHistoryRange(search.range) && RANGES.includes(search.range) && search.range !== COUNTRIES_DEFAULT_RANGE ? { range: search.range } : {};

export const CountriesError = ({ other }: { other: OtherCountry }) => (
  <Page title={COMPARISONS[other].title}>
    <p className="notice">The data service isn't responding. Try again in a moment.</p>
  </Page>
);

/** Britain's economy beside one other country's: the same measures, each on one chart. */
export function CountriesCompare({ page }: { page: CountriesPage }) {
  const about = COMPARISONS[page.other];
  const both: Country[] = ["GB", page.other];
  // Pointing at one chart shows the same month on all of them.
  const [hover, setHover] = useState<number | null>(null);
  const { months, valuesOf } = aligned(page.series);
  const times = months.map(time);
  const measures = SHARED_MEASURES.flatMap((measure) => {
    const lines = both.flatMap((country) => {
      const values = valuesOf(country, measure.id);
      return values?.some((value) => value !== null) ? [{ country, values }] : [];
    });
    return lines.length > 0 ? [{ measure, lines }] : [];
  });

  return (
    <Page title={about.title}>
      <p className="summary">
        {about.why}{" "}
        <span className="updated wraps">
          Each chart shows the same measure for both countries on one scale, and pointing at one shows that month on all of them. Daily
          figures are shown as the last of each month. The two countries don't always measure a thing the same way; each chart says where they
          differ.
        </span>
      </p>

      <nav className="tabs" aria-label="How far back to show">
        {RANGES.map((each) => (
          <Link key={each} to={about.path} search={each === COUNTRIES_DEFAULT_RANGE ? {} : { range: each }} className={each === page.range ? "chosen" : undefined} replace>
            {RANGE_LABELS[each]}
          </Link>
        ))}
      </nav>

      {measures.length === 0 || times.length < 2 ? (
        <p className="notice">No figures recorded yet. The first should arrive within a few minutes.</p>
      ) : (
        <div className="measure-grid pairs">
          {measures.map(({ measure, lines }) => {
            const all = lines.flatMap((line) => line.values.filter((value) => value !== null));
            return (
              <section className="card measure" key={measure.id}>
                <h2>{measure.label}</h2>
                <p className="meaning">{measure.meaning}</p>
                <dl className="pair">
                  {both.map((country) => (
                    <Latest key={country} country={country} line={latestLine(country, measure.id, page.latest[country] ?? null)} />
                  ))}
                </dl>
                <TimeChart
                  times={times}
                  series={lines.map(({ country, values }) => ({ key: country, label: COUNTRY_NAMES[country].short, color: COUNTRY_COLOURS[country], values }))}
                  formatValue={(value) => formatValue(measure.id, value)}
                  formatTick={(value) => formatTick(measure.id, value)}
                  formatMoment={(moment) => monthYear.format(moment)}
                  valueTicks={measure.fromZero ? undefined : niceTicks(Math.min(...all), Math.max(...all))}
                  timeTicks={calendarTicks(times[0]!, times.at(-1)!, 6)}
                  hover={hover}
                  onHover={setHover}
                  height={230}
                  legend={false}
                  ariaLabel={`Line chart of ${measure.label.toLowerCase()} in ${lines.map(({ country }) => COUNTRY_NAMES[country].long).join(" and ")}, ${monthYear.format(times[0]!)} to ${monthYear.format(times.at(-1)!)}`}
                />
                {measure.caveats[page.other] && <p className="note">{measure.caveats[page.other]}</p>}
              </section>
            );
          })}
        </div>
      )}

      <p className="note">
        Sources: Office for National Statistics and Bank of England for Britain; {about.sources}.
      </p>
      <p className="note">
        <Link to="/economy">← All economy measures</Link>
      </p>
    </Page>
  );
}

/** One country's newest figure, with its colour beside its name so the chart's key isn't the only guide. */
function Latest({ country, line }: { country: Country; line: string | null }) {
  const [figure, period] = line?.split(" · ") ?? [];
  return (
    <div>
      <dt>
        <span className="swatch" style={{ background: COUNTRY_COLOURS[country] }} aria-hidden="true" />
        {COUNTRY_NAMES[country].short}
      </dt>
      <dd>
        {figure ?? "No figure yet"}
        {period && <span className="unit">{period}</span>}
      </dd>
    </div>
  );
}
