import { Link } from "@tanstack/react-router";
import type { Country } from "@britain-power/events";
import { useState } from "react";
import { calendarTicks, niceTicks } from "./charts/scale";
import { TimeChart } from "./charts/TimeChart";
import { formatTick, formatValue } from "./economy";
import { aligned, COUNTRIES_PATH, COUNTRY_COLOURS, COUNTRY_NAMES, COUNTRY_SOURCES, latestLine, MOST_COUNTRIES, OTHER_COUNTRIES, roomForMore, SHARED_MEASURES, toggledCountry, withParam, type OtherCountry } from "./economy-countries";
import { countryHighlightLines } from "./highlights";
import { RANGE_LABELS } from "./history/HistoryPage";
import { Page } from "./page";
import { isHistoryRange, type CountriesPage, type HistoryRange } from "./server/api";

export const COUNTRIES_DEFAULT_RANGE: HistoryRange = "15y";
const RANGES: HistoryRange[] = ["5y", "15y", "all"];
const monthYear = new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
const time = (period: string) => Date.parse(`${period}T00:00:00Z`);

export const COUNTRIES_TITLE = "Britain's economy beside other countries'";

export interface CountriesSearch {
  /** The countries to show beside Britain, as "US,DE". Left out when it is all of them. */
  with?: string;
  range?: HistoryRange;
}

/** What is kept of a page's address: the countries as given, and the range when it is not the default. */
export const countriesSearch = (search: Record<string, unknown>): CountriesSearch => ({
  ...(typeof search.with === "string" && search.with ? { with: search.with } : {}),
  ...(isHistoryRange(search.range) && RANGES.includes(search.range) && search.range !== COUNTRIES_DEFAULT_RANGE ? { range: search.range } : {}),
});

export const CountriesError = () => (
  <Page title={COUNTRIES_TITLE}>
    <p className="notice">The data service isn't responding. Try again in a moment.</p>
  </Page>
);

/** Britain's economy beside the chosen countries': the same measures, each on one chart. */
export function CountriesCompare({ page }: { page: CountriesPage }) {
  const shown: Country[] = ["GB", ...page.others];
  const searchFor = (others: OtherCountry[], range: HistoryRange): CountriesSearch => ({ ...withParam(others), ...(range === COUNTRIES_DEFAULT_RANGE ? {} : { range }) });
  // Pointing at one chart shows the same month on all of them.
  const [hover, setHover] = useState<number | null>(null);
  const noticed = countryHighlightLines(page.highlights, shown, 8);
  const { months, valuesOf } = aligned(page.series);
  const times = months.map(time);
  const measures = SHARED_MEASURES.flatMap((measure) => {
    const lines = shown.flatMap((country) => {
      const values = valuesOf(country, measure.id);
      return values?.some((value) => value !== null) ? [{ country, values }] : [];
    });
    return lines.length > 0 ? [{ measure, lines }] : [];
  });

  return (
    <Page title={COUNTRIES_TITLE}>
      <p className="summary">
        Pick up to {MOST_COUNTRIES} countries to set beside Britain.{" "}
        <span className="updated wraps">
          Each chart shows the same measure for every country on one scale, and pointing at one shows that month on all of them. Daily figures
          are shown as the last of each month. Countries don't always measure a thing the same way; each chart says where they differ.
        </span>
      </p>

      <nav className="chips" aria-label="Countries to show beside Britain">
        <span className="chosen fixed">
          <span className="swatch" style={{ background: COUNTRY_COLOURS.GB }} />
          {COUNTRY_NAMES.GB.short}
        </span>
        {OTHER_COUNTRIES.map((country) => {
          const on = page.others.includes(country);
          // Full up: the rest wait until one is switched off.
          if (!on && !roomForMore(page.others)) {
            return (
              <span key={country} className="full" aria-disabled="true">
                <span className="swatch" style={{ background: "transparent" }} />
                {COUNTRY_NAMES[country].short}
              </span>
            );
          }
          return (
            <Link key={country} to={COUNTRIES_PATH} search={searchFor(toggledCountry(page.others, country), page.range)} className={on ? "chosen" : undefined} aria-pressed={on} replace>
              <span className="swatch" style={{ background: on ? COUNTRY_COLOURS[country] : "transparent" }} />
              {COUNTRY_NAMES[country].short}
            </Link>
          );
        })}
      </nav>
      {!roomForMore(page.others) && <p className="note">Up to {MOST_COUNTRIES} countries can be shown beside Britain at once. Switch one off to pick another.</p>}
      <nav className="tabs" aria-label="How far back to show">
        {RANGES.map((each) => (
          <Link key={each} to={COUNTRIES_PATH} search={searchFor(page.others, each)} className={each === page.range ? "chosen" : undefined} replace>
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
            const differences = page.others.flatMap((country) => (measure.caveats[country] ? [[country, measure.caveats[country]] as const] : []));
            return (
              <section className="card measure" key={measure.id}>
                <h2>{measure.label}</h2>
                <p className="meaning">{measure.meaning}</p>
                <table className="latest">
                  <tbody>
                    {shown.map((country) => (
                      <Latest key={country} country={country} line={latestLine(country, measure.id, page.latest[country] ?? null)} />
                    ))}
                  </tbody>
                </table>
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
                  ariaLabel={`Line chart of ${measure.label.toLowerCase()} in ${lines.map(({ country }) => COUNTRY_NAMES[country].long).join(", ")}, ${monthYear.format(times[0]!)} to ${monthYear.format(times.at(-1)!)}`}
                />
                {measure.sameLine && measure.sameLine.countries.filter((country) => page.others.includes(country)).length > 1 && <p className="note">{measure.sameLine.note}</p>}
                {differences.length > 0 && (
                  <details className="about">
                    <summary>How these figures differ</summary>
                    {differences.map(([country, caveat]) => (
                      <p className="note" key={country}>
                        {caveat}
                      </p>
                    ))}
                  </details>
                )}
              </section>
            );
          })}
        </div>
      )}

      <p className="note">
        Sources: {shown.map((country) => COUNTRY_SOURCES[country]).join("; ")}.
      </p>
      <p className="note">
        <Link to="/economy">← All economy measures</Link>
      </p>
      {noticed.length > 0 && (
        <section className="card noticed">
          <h2>Worth noticing</h2>
          <p className="note">Among the countries shown: figures that have just reached a level not seen for at least five years, and interest rates that have just been changed.</p>
          <ul>
            {noticed.map((each) => (
              <li key={each.id}>
                <div className="line">
                  <strong>
                    {each.label}
                    <span className="place">
                      {each.place !== "Euro area" && <span className="swatch" style={{ background: COUNTRY_COLOURS[each.country] }} />}
                      {each.place}
                    </span>
                  </strong>
                  <span>{each.line}</span>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </Page>
  );
}

/** One country's newest figure as a row, with its colour beside its name so the chart's key isn't the only guide. */
function Latest({ country, line }: { country: Country; line: string | null }) {
  const [figure, period] = line?.split(" · ") ?? [];
  return (
    <tr>
      <th scope="row">
        <span className="swatch" style={{ background: COUNTRY_COLOURS[country] }} aria-hidden="true" />
        {COUNTRY_NAMES[country].short}
      </th>
      <td className="figure">{figure ?? "No figure yet"}</td>
      <td className="when">{period}</td>
    </tr>
  );
}
