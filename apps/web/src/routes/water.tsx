import type { WaterLatest } from "@britain-power/api-contract";
import { createFileRoute } from "@tanstack/react-router";
import { About } from "../About";
import { TimeChart } from "../charts/TimeChart";
import { formatPercent, formatTime, formatWhen } from "../format";
import { formatAge } from "../freshness";
import { extremes, formatDegrees, formatMph, WARNING_COLORS, weatherWords } from "../weather";
import { WaterMap } from "../map/WaterMap";
import { AutoRefresh, Page, SystemStatus, Tile, Warnings } from "../page";
import { getWater, type WaterPage } from "../server/api";
import { countOf, floodCounts, FLOODS, formatCount, formatMetres, formatMm, outsideBy, rainSeries, riverName, RIVERS, riversMeasured, type River } from "../water";

const TITLE = "Floods, rivers and weather, right now";
/** River stations report every 15 minutes to a few hours; a long silence from all of them is worth saying. */
const RIVERS_STALE_AFTER_MS = 6 * 60 * 60 * 1000;
/** How many rivers a list shows before it stops. */
const LIST_LENGTH = 15;

export const Route = createFileRoute("/water")({
  loader: () => getWater(),
  head: () => ({ meta: [{ title: TITLE }] }),
  component: Water,
  errorComponent: () => (
    <Page title={TITLE}>
      <p className="notice">The data service isn't responding. This page will keep retrying.</p>
      <AutoRefresh />
    </Page>
  ),
});

function Water() {
  const page = Route.useLoaderData();
  const { floods, rivers } = page.water;
  const warnings: string[] = [];
  if (floods.observedAt && !floods.current) {
    warnings.push(
      `The list of flood warnings was last read at ${formatTime(floods.observedAt)}, ${formatAge(floods.observedAt, page.asOf)} ago, so it isn't shown. Check the government's flood warning service.`,
    );
  }
  if (rivers.measuredAt && Date.parse(page.asOf) - Date.parse(rivers.measuredAt) > RIVERS_STALE_AFTER_MS) {
    warnings.push(`New river readings have stopped arriving. The newest is from ${formatAge(rivers.measuredAt, page.asOf)} ago.`);
  }
  return (
    <Page title={TITLE}>
      <Warnings warnings={warnings} />
      {floods.observedAt || rivers.measuredAt ? (
        <Board page={page} />
      ) : (
        <p className="notice">No flood or river readings recorded yet. The first should arrive within a few minutes.</p>
      )}
      <SystemStatus status={page.status} />
      <AutoRefresh />
    </Page>
  );
}

function Board({ page }: { page: WaterPage }) {
  const { water, rain: rainHistory, weather, asOf } = page;
  const range = weather && extremes(weather.places);
  const { floods, rivers, rain } = water;
  const counts = floodCounts(floods.warnings);
  const measured = riversMeasured(rivers);
  // Furthest outside its range first, in metres, as the lists show it.
  const furthest = (state: River["state"]) =>
    rivers.notable.filter((river) => river.state === state).sort((a, b) => outsideBy(b) - outsideBy(a));
  const [high, low] = [furthest("high"), furthest("low")];
  const raining = rainSeries(rainHistory);

  return (
    <>
      <p className="summary">
        {floods.current ? (
          <>
            England has <strong>{countOf(counts.severe + counts.warning, "warning")}</strong> and{" "}
            <strong>{countOf(counts.alert, "alert")}</strong> in force.{" "}
          </>
        ) : (
          <>The list of flood warnings can't be read at the moment. </>
        )}
        {measured > 0 && (
          <>
            Of {formatCount(measured)} places where rivers are measured, <strong>{formatCount(rivers.counts.high)}</strong>{" "}
            {rivers.counts.high === 1 ? "is" : "are"} above the usual range.{" "}
          </>
        )}
        {rain && (
          <>
            Rain is falling at <strong>{formatPercent(rain.raining / rain.gauges)}%</strong> of rain gauges.{" "}
          </>
        )}
        {range && (
          <>
            Across the UK it is between <strong>{formatDegrees(range.coldest.temperatureC)}°C</strong> in {range.coldest.name} and{" "}
            <strong>{formatDegrees(range.warmest.temperatureC)}°C</strong> in {range.warmest.name}.{" "}
          </>
        )}
        <span className="updated">
          {floods.observedAt && <>Warnings read at {formatTime(floods.observedAt)} · </>}checks for new readings every minute · floods and rivers are England only
        </span>
      </p>

      {weather?.warnings.items.map((warning) => (
        <p key={warning.id} className="warning weather-warning" role="status">
          <span className="swatch triangle" style={{ "--color": WARNING_COLORS[warning.level] } as React.CSSProperties} />
          <span>
            <strong>Met Office: {warning.title}.</strong>{" "}
            {warning.link && (
              <a href={warning.link} rel="noreferrer">
                Read the warning
              </a>
            )}
          </span>
        </p>
      ))}

      <dl className="tiles">
        <Tile label="Flood warnings · flooding expected" value={floods.current ? formatCount(counts.severe + counts.warning) : "–"} unit="in force" />
        <Tile label="Flood alerts · flooding possible" value={floods.current ? formatCount(counts.alert) : "–"} unit="in force" />
        <Tile label="Rivers above their usual range" value={formatCount(rivers.counts.high)} unit={`of ${formatCount(measured)}`} />
        <Tile label="Rivers below their usual range" value={formatCount(rivers.counts.low)} unit={`of ${formatCount(measured)}`} />
        {rain && (
          <Tile label={`Raining · ${formatTime(rain.measuredAt)}`} value={formatCount(rain.raining)} unit={`of ${formatCount(rain.gauges)} gauges`} />
        )}
      </dl>

      <div className="board water-board">
        <section className="card area-flow">
          <h2>Flood warnings in force</h2>
          <div className="card-body">
            {!floods.current ? (
              <p className="note">Not shown, because the list hasn't been read recently enough to trust.</p>
            ) : floods.warnings.length === 0 ? (
              <p className="note">None. No flood alerts or warnings are in force anywhere in England.</p>
            ) : (
              <ul className="floods">
                {floods.warnings.map((warning) => (
                  <li key={warning.id}>
                    <span className="swatch triangle" style={{ "--color": FLOODS[warning.severity].color } as React.CSSProperties} />
                    <div>
                      <strong>{warning.area}</strong>
                      <span className="note">
                        {FLOODS[warning.severity].label}
                        {warning.county && <> · {warning.county}</>}
                        {warning.raisedAt && <> · updated {formatWhen(warning.raisedAt, asOf)}</>}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <About>
            Issued by the Environment Agency, which covers England; Scotland, Wales and Northern Ireland issue their
            own and are not shown here. An alert means flooding is possible, a warning that it is expected, and a
            severe warning that there is danger to life.
          </About>
        </section>

        <section className="card area-map">
          <h2>Rivers and flood warnings across England</h2>
          <WaterMap water={water} />
        </section>

        <div className="area-side">
          <section className="card">
            <h2>Rivers furthest above their usual range</h2>
            <div className="card-body">
              <RiverTable rivers={high} empty="No measured river is above its usual range." />
            </div>
          </section>
          <section className="card">
            <h2>Rain right now</h2>
            <div className="card-body">
              {rain ? (
                <>
                  <p className="headline-figure">
                    <strong>
                      {formatCount(rain.raining)} of {formatCount(rain.gauges)}
                    </strong>{" "}
                    rain gauges caught rain in the 15 minutes to {formatTime(rain.measuredAt)}
                  </p>
                  <div
                    className="meter"
                    role="img"
                    aria-label={`${formatPercent(rain.raining / rain.gauges)}% of rain gauges are catching rain`}
                    style={{ "--fill": rain.raining / rain.gauges } as React.CSSProperties}
                  />
                  <p className="note">
                    {rain.raining > 0
                      ? `The wettest caught ${formatMm(rain.maxMm)} mm in that time. `
                      : "It is dry at every gauge. "}
                    Rain takes hours to days to reach the rivers, so levels follow the rain rather than match it.
                  </p>
                </>
              ) : (
                <p className="note">No rainfall readings yet.</p>
              )}
            </div>
          </section>
        </div>

        <section className="card area-mix">
          <h2>Rain gauges catching rain, last 24 hours, %</h2>
          {raining.times.length > 1 ? (
            <TimeChart
              times={raining.times}
              series={[{ key: "raining", label: "Gauges catching rain", color: RIVERS.high.color, values: raining.values }]}
              height={132}
              legend={false}
              formatValue={(percent) => `${Math.round(percent)}% of gauges`}
              formatTick={(percent) => String(Math.round(percent))}
              ariaLabel="Line chart of the share of England's rain gauges catching rain over the last 24 hours"
            />
          ) : (
            <p className="note">This fills in as readings are recorded, one every 15 minutes, up to the last 24 hours.</p>
          )}
        </section>
      </div>

      <h2 className="detail-heading">More detail</h2>
      <div className="detail">
        <section className="card">
          <h2>Weather across the UK{weather?.measuredAt ? `, ${formatTime(weather.measuredAt)}` : ""}</h2>
          {weather && weather.places.length > 0 ? (
            <>
              <table>
                <thead>
                  <tr>
                    <th scope="col">Place</th>
                    <th scope="col">Weather</th>
                    <th scope="col" className="num">°C</th>
                    <th scope="col" className="num">Wind, mph</th>
                    <th scope="col" className="num">Gusts</th>
                  </tr>
                </thead>
                <tbody>
                  {weather.places.map((place) => (
                    <tr key={place.id}>
                      <th scope="row">{place.name}</th>
                      <td>{weatherWords(place.code)}</td>
                      <td className="num">{formatDegrees(place.temperatureC)}</td>
                      <td className="num">{formatMph(place.windMph)}</td>
                      <td className="num">{place.gustMph === null ? "–" : formatMph(place.gustMph)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="note">
                North to south. From Open-Meteo, which works these out from weather services' forecast models rather
                than a thermometer in each city.{" "}
                {weather.warnings.current
                  ? weather.warnings.items.length === 0 && "The Met Office has no severe weather warnings in force."
                  : "The Met Office's weather warnings can't be read at the moment."}
              </p>
            </>
          ) : (
            <p className="note">No weather readings yet.</p>
          )}
        </section>
        <section className="card">
          <h2>Rivers furthest below their usual range</h2>
          <RiverTable rivers={low} empty="No measured river is below its usual range." />
        </section>
        <section className="card">
          <h2>The words on this page</h2>
          <dl className="glossary">
            <dt>Usual range</dt>
            <dd>
              The band each river stays within most of the time at that spot, worked out by the Environment Agency
              from past readings. A river above it is not necessarily flooding; a few always are.
            </dd>
            <dt>Level</dt>
            <dd>The height of the water against a fixed mark at that station, in metres. It can't be compared between rivers, only against the same station's range.</dd>
            {(["alert", "warning", "severe"] as const).map((severity) => (
              <div key={severity}>
                <dt>{FLOODS[severity].label}</dt>
                <dd>{FLOODS[severity].meaning}.</dd>
              </div>
            ))}
            <dt>Rain gauge</dt>
            <dd>A bucket that tips each time it fills with a fixed amount of rain, counted every 15 minutes.</dd>
          </dl>
          <p className="emergency">
            <strong>Worried about flooding?</strong> Call Floodline, 24 hours: <strong>0345 988 1188</strong>. If
            life is in danger, call <strong>999</strong>.
          </p>
        </section>
      </div>
    </>
  );
}

function RiverTable({ rivers, empty }: { rivers: River[]; empty: string }) {
  if (rivers.length === 0) return <p className="note">{empty}</p>;
  const above = rivers[0]!.state === "high";
  return (
    <>
      <table className="entries">
        <thead>
          <tr>
            <th scope="col">River</th>
            <th scope="col" className="num">
              Metres {above ? "above" : "below"}
            </th>
          </tr>
        </thead>
        <tbody>
          {rivers.slice(0, LIST_LENGTH).map((river) => (
            <tr key={river.id}>
              <th scope="row">
                <span className="swatch round" style={{ background: RIVERS[river.state].color }} />
                {riverName(river)}
              </th>
              <td className="num">{formatMetres(outsideBy(river))}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {rivers.length > LIST_LENGTH && <p className="note">And {formatCount(rivers.length - LIST_LENGTH)} more.</p>}
    </>
  );
}
