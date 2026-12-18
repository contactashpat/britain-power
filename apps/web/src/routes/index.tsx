import type {
  GenerationHistory,
  LatestGeneration,
  LatestMarket,
  MarketHistory,
  Status,
} from "@britain-power/api-contract";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useEffect } from "react";
import { formatGw, formatMw, formatPence, formatPercent, formatTime } from "../format";
import { TimeChart } from "../charts/TimeChart";
import { GridMap, STATIONS } from "../map/GridMap";
import { isStale, warnings } from "../freshness";
import { priceHistory, toPencePerKwh } from "../prices";
import { getDashboard } from "../server/api";
import { SOURCES, supplyHistory, supplyMix, type SourceShare } from "../sources";

const REFRESH_INTERVAL_MS = 60_000;

export const Route = createFileRoute("/")({
  loader: () => getDashboard(),
  component: Home,
  errorComponent: () => (
    <Shell>
      <p className="notice">The data service isn't responding and we have no earlier figures to show. This page will keep retrying.</p>
      <AutoRefresh />
    </Shell>
  ),
});

function Home() {
  const dashboard = Route.useLoaderData();
  const { latest, market, generationHistory, marketHistory, asOf } = dashboard;
  return (
    <Shell>
      {warnings(dashboard).map((warning) => (
        <p key={warning} className="warning" role="status">
          <span aria-hidden="true">⚠</span> {warning}
        </p>
      ))}
      {latest ? (
        <>
          <Dashboard latest={latest} market={market} asOf={asOf} />
          <History generation={generationHistory} market={marketHistory} />
        </>
      ) : (
        <p className="notice">No readings recorded yet. The first should arrive within a few minutes.</p>
      )}
      <SystemStatus status={dashboard.status} />
      <AutoRefresh />
    </Shell>
  );
}

const SERVICE_LABELS: Record<string, string> = {
  "ingest-generation": "Fuel mix reader",
  "ingest-market": "Price and carbon reader",
  recorder: "Recorder",
  api: "Data service",
};
const STATE_LABELS: Record<Status["services"][number]["state"], string> = {
  up: "Running",
  degraded: "Running with problems",
  down: "Not responding",
  unknown: "Checking",
};

/** Which of the services behind the page are running. State is given in words, not colour alone. */
function SystemStatus({ status }: { status: Status | null }) {
  return (
    <section>
      <h2>Behind the scenes</h2>
      {status ? (
        <ul className="services">
          {status.services.map((service) => (
            <li key={service.name}>
              <span className={`state ${service.state}`} aria-hidden="true" />
              <span>{SERVICE_LABELS[service.name] ?? service.name}</span>
              <span className="state-label">{STATE_LABELS[service.state]}</span>
              {service.problems.map((problem) => (
                <span key={problem} className="problem">
                  {problem}
                </span>
              ))}
            </li>
          ))}
        </ul>
      ) : (
        <p className="note">The data service can't be reached, so the state of the others is unknown.</p>
      )}
    </section>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main>
      <h1>Britain's power, right now</h1>
      {children}
    </main>
  );
}

/** Re-runs the loader on an interval, so the page follows the grid on its own. */
function AutoRefresh() {
  const router = useRouter();
  useEffect(() => {
    const timer = setInterval(() => void router.invalidate(), REFRESH_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [router]);
  return null;
}

function Dashboard({ latest, market, asOf }: { latest: LatestGeneration; market: LatestMarket; asOf: string }) {
  const { price, carbon, household } = market;
  const hasSolar = latest.fuels.some((f) => f.fuel === "solar");
  const mix = supplyMix(latest);
  const biggest = mix[0];
  const net = latest.totals.importMw - latest.totals.exportMw;

  return (
    <>
      <p className="summary">
        Britain's grid is supplying <strong>{formatGw(latest.totals.supplyMw)} GW</strong>
        {biggest && (
          <>
            ; {biggest.label.toLowerCase()} is the biggest source at{" "}
            <strong>{formatPercent(biggest.share)}%</strong>
          </>
        )}
        . {net >= 0 ? "Net importing" : "Net exporting"} <strong>{formatGw(Math.abs(net))} GW</strong>.
        {price && (
          <>
            {" "}
            The wholesale price is <strong>{formatPence(toPencePerKwh(price.gbpPerMwh))}p</strong> per kWh
            {household && (
              <>
                ; a household on a half-hourly tariff pays <strong>{formatPence(household.pencePerKwh)}p</strong>
              </>
            )}
            .
          </>
        )}
      </p>
      <p className="updated">
        Reading from {formatTime(latest.measuredAt)} · checks for a new one every minute
      </p>

      <dl className="tiles">
        <Tile label="Grid is supplying" value={formatGw(latest.totals.supplyMw)} unit="GW" />
        {biggest && <Tile label={biggest.label} value={formatPercent(biggest.share)} unit="%" />}
        <Tile label={net >= 0 ? "Net imports" : "Net exports"} value={formatGw(Math.abs(net))} unit="GW" />
        {price && (
          <Tile
            label={`Wholesale price${isStale("price", price.periodStart, asOf) ? ` · from ${formatTime(price.periodStart)}` : ""}`}
            value={formatPence(toPencePerKwh(price.gbpPerMwh))}
            unit="p/kWh"
          />
        )}
        {household && <Tile label="Household price" value={formatPence(household.pencePerKwh)} unit="p/kWh" />}
        {carbon && (
          <Tile
            label={`Carbon · ${carbon.rating}${carbon.isForecast ? " (forecast)" : ""}${isStale("carbon", carbon.periodStart, asOf) ? ` · from ${formatTime(carbon.periodStart)}` : ""}`}
            value={String(Math.round(carbon.gramsPerKwh))}
            unit="g/kWh"
          />
        )}
      </dl>

      <section>
        <h2>Where the electricity is coming from</h2>
        <MixBar mix={mix} />
        <table>
          <thead>
            <tr>
              <th scope="col">Source</th>
              <th scope="col" className="num">Share</th>
              <th scope="col" className="num">GW</th>
            </tr>
          </thead>
          <tbody>
            {mix.map((source) => (
              <tr key={source.key}>
                <th scope="row">
                  <span className="swatch" style={{ background: source.color }} />
                  {source.label}
                </th>
                <td className="num">{formatPercent(source.share)}%</td>
                <td className="num">{formatGw(source.mw)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="note">
          Large power stations and wind farms are metered, and imports are added.{" "}
          {hasSolar
            ? "Solar is an estimate from Sheffield Solar, about half an hour behind, because most panels sit on rooftops where the grid can't meter them."
            : "No recent solar estimate is available, so solar is left out for now."}{" "}
          Other small local generators aren't counted.
        </p>
      </section>

      <section>
        <h2>Power stations and undersea links</h2>
        <GridMap interconnectors={latest.interconnectors} />
        <details className="stations">
          <summary>List the {STATIONS.length} power stations on the map</summary>
          <table>
            <thead>
              <tr>
                <th scope="col">Station</th>
                <th scope="col">Type</th>
                <th scope="col" className="num">Can produce, MW</th>
              </tr>
            </thead>
            <tbody>
              {STATIONS.map((station) => (
                <tr key={station.name}>
                  <th scope="row">
                    <span className="swatch" style={{ background: SOURCES[station.fuel].color }} />
                    {station.name}
                  </th>
                  <td>{SOURCES[station.fuel].label}</td>
                  <td className="num">{formatMw(station.capacityMw)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="note">
            Capacity is the most each can produce, not what it is producing now. Positions of the
            newest offshore wind farms are approximate.
          </p>
        </details>
        <table>
          <thead>
            <tr>
              <th scope="col">Link</th>
              <th scope="col">To</th>
              <th scope="col">Direction</th>
              <th scope="col" className="num">MW</th>
            </tr>
          </thead>
          <tbody>
            {latest.interconnectors.map((link) => (
              <tr key={link.id}>
                <th scope="row">{link.name}</th>
                <td>{link.country}</td>
                <td>{link.mw > 0 ? "Importing" : link.mw < 0 ? "Exporting" : "Idle"}</td>
                <td className="num">{formatMw(Math.abs(link.mw))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}

function History({ generation, market }: { generation: GenerationHistory; market: MarketHistory }) {
  const supply = supplyHistory(generation);
  const prices = priceHistory(market);
  return (
    <>
      <section>
        <h2>Where the electricity came from, last 24 hours, GW</h2>
        <TimeChart
          times={supply.times}
          series={supply.series}
          stacked
          formatValue={(megawatts) => `${formatGw(megawatts)} GW`}
          formatTick={(megawatts) => String(megawatts / 1000)}
          totalLabel="Total"
          ariaLabel="Stacked area chart of supply by source over the last 24 hours"
        />
      </section>
      <div className="pair">
        <section>
          <h2>Price of electricity, pence per kWh</h2>
          <TimeChart
            times={prices.times}
            series={prices.series}
            formatValue={(pence) => `${formatPence(pence)}p`}
            formatTick={(pence) => String(pence)}
            ariaLabel="Line chart of the wholesale and household price of electricity over the last 24 hours"
          />
          {prices.series.length > 1 && (
            <p className="note">
              Household is Octopus Agile in London, VAT included. It follows the wholesale price,
              with network charges and taxes on top.
            </p>
          )}
        </section>
        <section>
          <h2>Carbon intensity, g per kWh</h2>
          <TimeChart
            times={market.carbon.map((point) => Date.parse(point.periodStart))}
            series={[{ key: "carbon", label: "Carbon", color: "#338ced", values: market.carbon.map((c) => c.gramsPerKwh) }]}
            formatValue={(grams) => String(Math.round(grams))}
            ariaLabel="Line chart of carbon intensity over the last 24 hours"
          />
        </section>
      </div>
    </>
  );
}

function Tile({ label, value, unit }: { label: string; value: string; unit: string }) {
  return (
    <div className="tile">
      <dt>{label}</dt>
      <dd>
        {value}
        <span className="unit">{unit}</span>
      </dd>
    </div>
  );
}

/** One bar split by source. The table beneath carries the same numbers as text. */
function MixBar({ mix }: { mix: SourceShare[] }) {
  return (
    <div className="mixbar" role="img" aria-label="Share of supply by source; figures are in the table below">
      {mix.map((source) => (
        <div
          key={source.key}
          className="segment"
          style={{ flexGrow: source.mw, background: source.color }}
          tabIndex={0}
        >
          <span className="tooltip">
            {source.label} · {formatPercent(source.share)}% · {formatGw(source.mw)} GW
          </span>
        </div>
      ))}
    </div>
  );
}
