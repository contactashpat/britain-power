import type { Frequency, LatestGeneration, LatestMarket, Status } from "@britain-power/api-contract";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useEffect } from "react";
import { About } from "../About";
import { formatGw, formatMw, formatPence, formatPercent, formatTime } from "../format";
import { FlowChart } from "../charts/FlowChart";
import { TimeChart } from "../charts/TimeChart";
import { agoTicks, describeFrequency, frequencyTicks } from "../frequency";
import { Outages } from "../Outages";
import { Producers } from "../Producers";
import { GridMap } from "../map/GridMap";
import { isStale, warnings } from "../freshness";
import { priceHistory, toPencePerKwh } from "../prices";
import { getDashboard, type Dashboard as DashboardData } from "../server/api";
import { SMALLER_SOURCES, supplyFlow, supplyHistory, supplyMix } from "../sources";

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
  const { latest } = dashboard;
  return (
    <Shell>
      {warnings(dashboard).map((warning) => (
        <p key={warning} className="warning" role="status">
          <span aria-hidden="true">⚠</span> {warning}
        </p>
      ))}
      {latest ? (
        <Board dashboard={dashboard} latest={latest} />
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
  "ingest-outages": "Power cut reader",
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
    <section className="card">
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

/**
 * The dashboard. On a wide screen the first screenful holds the headline
 * figures, the flow of power, the map and the two live lists; the tables
 * and slower-moving charts follow below for anyone who wants the detail.
 */
function Board({ dashboard, latest }: { dashboard: DashboardData; latest: LatestGeneration }) {
  const { market, stations, outages, frequency, asOf } = dashboard;
  const flow = supplyFlow(latest);
  const mix = supplyMix(latest);
  const supply = supplyHistory(dashboard.generationHistory);
  const prices = priceHistory(dashboard.marketHistory);
  const hasSolar = latest.fuels.some((f) => f.fuel === "solar");

  return (
    <>
      <Headline latest={latest} market={market} frequency={frequency} asOf={asOf} />

      <div className="board">
        <section className="card area-flow">
          <h2>Where the electricity is coming from</h2>
          <FlowChart
            sources={flow.sources}
            uses={flow.uses}
            middleLabel={`Britain ${formatGw(latest.totals.supplyMw + latest.totals.exportMw)} GW`}
            smaller={SMALLER_SOURCES}
            ariaLabel="Diagram of power flowing from each source, through Britain's grid, to use in Britain and export; figures are in the table of sources further down"
          />
          <About>
            Large power stations and wind farms are metered, and imports are added.{" "}
            {hasSolar
              ? "Solar is an estimate from Sheffield Solar, about half an hour behind, because most panels sit on rooftops where the grid can't meter them."
              : "No recent solar estimate is available, so solar is left out for now."}{" "}
            Other small local generators aren't counted.
          </About>
        </section>

        <section className="card area-map">
          <h2>Power stations, power cuts and undersea links</h2>
          <GridMap interconnectors={latest.interconnectors} stations={stations} outages={outages} asOf={asOf} />
        </section>

        <div className="area-side">
          <Producers output={stations} />
          <Outages outages={outages} asOf={asOf} />
        </div>

        <section className="card area-mix">
          <h2>Last 24 hours, GW</h2>
          <TimeChart
            times={supply.times}
            series={supply.series}
            stacked
            height={132}
            legend={false}
            formatValue={(megawatts) => `${formatGw(megawatts)} GW`}
            formatTick={(megawatts) => String(megawatts / 1000)}
            totalLabel="Total"
            ariaLabel="Stacked area chart of supply by source over the last 24 hours, in the same colours as the diagram above"
          />
        </section>
      </div>

      <h2 className="detail-heading">More detail</h2>
      <div className="detail">
        <section className="card">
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
        <section className="card">
          <h2>Carbon intensity, g per kWh</h2>
          <TimeChart
            times={dashboard.marketHistory.carbon.map((point) => Date.parse(point.periodStart))}
            series={[
              {
                key: "carbon",
                label: "Carbon",
                color: "#338ced",
                values: dashboard.marketHistory.carbon.map((c) => c.gramsPerKwh),
              },
            ]}
            formatValue={(grams) => String(Math.round(grams))}
            ariaLabel="Line chart of carbon intensity over the last 24 hours"
          />
        </section>
        <Balance frequency={frequency} supplyMw={latest.totals.supplyMw} />
        <section className="card">
          <h2>Sources</h2>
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
        </section>
        <section className="card">
          <h2>Undersea links</h2>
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
      </div>
    </>
  );
}

/** The sentence and the row of figures that answer "what is happening right now?". */
function Headline({
  latest,
  market,
  frequency,
  asOf,
}: {
  latest: LatestGeneration;
  market: LatestMarket;
  frequency: Frequency;
  asOf: string;
}) {
  const { price, carbon, household } = market;
  const biggest = supplyMix(latest)[0];
  const net = latest.totals.importMw - latest.totals.exportMw;
  const hz = frequency.points.at(-1)?.hz;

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
        )}{" "}
        <span className="updated">
          Reading from {formatTime(latest.measuredAt)} · checks for a new one every minute
        </span>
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
        {hz !== undefined && (
          <Tile label={`Frequency · ${describeFrequency(hz).toLowerCase()}`} value={hz.toFixed(2)} unit="Hz" />
        )}
      </dl>
    </>
  );
}

/** Grid frequency: the one number that shows whether supply is matching demand. */
function Balance({ frequency, supplyMw }: { frequency: Frequency; supplyMw: number }) {
  const { points } = frequency;
  const latest = points.at(-1);
  if (!latest || points.length < 2) return null;
  const times = points.map((point) => Date.parse(point.measuredAt));
  return (
    <section className="card">
      <h2>Is supply keeping up with demand?</h2>
      <p className="headline-figure">
        <strong>{latest.hz.toFixed(3)} Hz</strong> {describeFrequency(latest.hz)} · Britain is using{" "}
        <strong>{formatGw(supplyMw)} GW</strong>
      </p>
      <TimeChart
        times={times}
        series={[{ key: "frequency", label: "Frequency", color: "#338ced", values: points.map((p) => p.hz) }]}
        formatValue={(hz) => `${hz.toFixed(3)} Hz`}
        formatTick={(hz) => hz.toFixed(1)}
        valueTicks={frequencyTicks(points)}
        timeTicks={agoTicks(times[0]!, times.at(-1)!)}
        ariaLabel="Line chart of grid frequency over the last hour"
      />
      <p className="note">
        The grid runs at 50 Hz. A dip below 50 means Britain is briefly using a bit more than it's
        generating; above 50, generating a bit more than it's using. Small dips are normal: the
        control room keeps it between 49.8 and 50.2.
      </p>
    </section>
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
