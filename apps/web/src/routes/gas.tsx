import type { GasLatest } from "@britain-power/api-contract";
import { createFileRoute, Link } from "@tanstack/react-router";
import { About } from "../About";
import { FlowChart } from "../charts/FlowChart";
import { TimeChart } from "../charts/TimeChart";
import { formatGw, formatPence, formatPercent, formatTime } from "../format";
import { formatAge } from "../freshness";
import { formatMcm, formatTwh, gasByGroup, gasFlow, gasSupplyHistory, GAS_SOURCE_PHRASES, GAS_SOURCES, isGasGroup, OTHER_GAS, storageFill } from "../gas";
import { GasMap } from "../map/GasMap";
import { AutoRefresh, Page, SystemStatus, Tile, Warnings } from "../page";
import { getGas, type GasPage } from "../server/api";
import { supplyMix } from "../sources";

const TITLE = "Britain's gas, right now";
/** National Gas publishes about every 12 minutes; a few hours without a new reading is worth saying. */
const STALE_AFTER_MS = 3 * 60 * 60 * 1000;

export const Route = createFileRoute("/gas")({
  loader: () => getGas(),
  head: () => ({ meta: [{ title: TITLE }] }),
  component: Gas,
  errorComponent: () => (
    <Page title={TITLE}>
      <p className="notice">The data service isn't responding. This page will keep retrying.</p>
      <AutoRefresh />
    </Page>
  ),
});

function Gas() {
  const page = Route.useLoaderData();
  const { flows } = page.gas;
  const stale = flows && Date.parse(page.asOf) - Date.parse(flows.measuredAt) > STALE_AFTER_MS;
  return (
    <Page title={TITLE}>
      <Warnings
        warnings={
          flows && stale
            ? [`New readings have stopped arriving. The gas figures are from ${formatTime(flows.measuredAt)}, ${formatAge(flows.measuredAt, page.asOf)} ago.`]
            : []
        }
      />
      {flows ? (
        <Board page={page} flows={flows} />
      ) : (
        <p className="notice">No gas readings recorded yet. The first should arrive within a few minutes.</p>
      )}
      <SystemStatus status={page.status} />
      <AutoRefresh />
    </Page>
  );
}

/** A day written as "21 Dec". */
const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const formatDay = (gasDay: string) => day.format(new Date(`${gasDay}T00:00:00Z`));

function Board({ page, flows }: { page: GasPage; flows: NonNullable<GasLatest["flows"]> }) {
  const { gas, history, generation } = page;
  const groups = gasByGroup(flows);
  const biggest = groups[0];
  const flow = gasFlow(flows);
  const supply = gasSupplyHistory(history);
  const fill = storageFill(gas.storage);
  const change = gas.linepack ? flows.linepackMcm - gas.linepack.openingMcm : null;
  const gasPower = generation && supplyMix(generation).find((source) => source.key === "gas");
  const entries = [...flows.entries].sort((a, b) => b.mcmPerDay - a.mcmPerDay);

  return (
    <>
      <p className="summary">
        Britain is taking in <strong>{formatMcm(flows.supplyMcmPerDay)} million m³</strong> of gas a day and using{" "}
        <strong>{formatMcm(flows.demandMcmPerDay)} million</strong>
        {biggest && biggest.mcmPerDay > 0 && (
          <>
            ; the biggest source is {biggest.key === "northSea" || biggest.key === "norway" ? "" : "gas from "}
            <strong>{GAS_SOURCE_PHRASES[biggest.key]}</strong> at{" "}
            <strong>{formatPercent(biggest.mcmPerDay / flows.supplyMcmPerDay)}%</strong>
          </>
        )}
        .
        {gasPower && generation && (
          <>
            {" "}
            Gas is making <strong>{formatGw(gasPower.mw)} GW</strong> of electricity,{" "}
            <strong>{formatPercent(gasPower.share)}%</strong> of <Link to="/power">Britain's supply</Link>.
          </>
        )}{" "}
        <span className="updated">Reading from {formatTime(flows.measuredAt)} · checks for a new one every minute</span>
      </p>
      {gas.balancingNotice && (
        <p className="warning" role="status">
          <span aria-hidden="true">⚠</span> National Gas has asked for more gas today because supply is tight (a Gas
          Balancing Notification).
        </p>
      )}

      <dl className="tiles">
        <Tile label="Coming in" value={formatMcm(flows.supplyMcmPerDay)} unit="million m³ a day" />
        <Tile label="Being used" value={formatMcm(flows.demandMcmPerDay)} unit="million m³ a day" />
        <Tile
          label={`In the pipes${change === null ? "" : ` · ${change >= 0 ? "up" : "down"} ${formatMcm(Math.abs(change))} since 5am`}`}
          value={formatMcm(flows.linepackMcm)}
          unit="million m³"
        />
        {fill !== null && gas.storage && (
          <Tile label={`Stores · ${formatDay(gas.storage.gasDay)}`} value={formatPercent(fill)} unit="% full" />
        )}
        {gas.price && (
          <Tile label={`Wholesale price · ${formatDay(gas.price.gasDay)}`} value={formatPence(gas.price.pencePerKwh)} unit="p/kWh" />
        )}
      </dl>

      <div className="board gas-board">
        <section className="card area-flow">
          <h2>Where the gas comes from, and where it goes</h2>
          <FlowChart
            sources={flow.sources}
            uses={flow.uses}
            middleLabel={`Britain's pipes ${formatMcm(flows.supplyMcmPerDay)}`}
            smaller={OTHER_GAS}
            ariaLabel="Diagram of gas flowing from each source, through Britain's pipes, to each kind of user; the same figures are in the tables further down"
          />
          <About>
            Measured by National Gas on the high-pressure national network, in millions of cubic metres a day. Gas
            landed at St Fergus includes some from Norway that the figures don't separate, so Norway is an undercount.
            What comes in and what is used rarely match exactly: the difference is packed into the pipes or drawn out
            of them.
          </About>
        </section>

        <section className="card area-map">
          <h2>Where gas is entering the network</h2>
          <GasMap entries={flows.entries} />
        </section>

        <div className="area-side">
          <section className="card">
            <h2>Entry points</h2>
            <div className="card-body">
              <table className="entries">
                <thead>
                  <tr>
                    <th scope="col">Entry point</th>
                    <th scope="col" className="num">
                      Million m³ a day
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {entries.map((entry) => (
                    <tr key={entry.id} className={entry.mcmPerDay < 0.05 ? "idle" : undefined}>
                      <th scope="row">
                        <span className="swatch round" style={{ background: isGasGroup(entry.group) ? GAS_SOURCES[entry.group].color : OTHER_GAS.color }} />
                        {entry.label}
                      </th>
                      <td className="num">{entry.mcmPerDay < 0.05 ? "–" : formatMcm(entry.mcmPerDay)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
          <section className="card">
            <h2>How full are the stores?</h2>
            <div className="card-body">
              {fill !== null && gas.storage ? (
                <>
                  <p className="headline-figure">
                    <strong>{formatPercent(fill)}% full</strong> · {formatTwh(gas.storage.stockKwh)} TWh in store, room for{" "}
                    {formatTwh(gas.storage.spaceKwh)} more
                  </p>
                  <div
                    className="meter"
                    role="img"
                    aria-label={`Storage is ${formatPercent(fill)}% full`}
                    style={{ "--fill": fill } as React.CSSProperties}
                  />
                  <p className="note">
                    As of the morning after {formatDay(gas.storage.gasDay)}. At today's rate of use, what is in store
                    would cover about{" "}
                    <strong>{formatMcm(gas.storage.stockKwh / (flows.demandMcmPerDay * KWH_PER_MCM))} days</strong> of
                    Britain's demand by itself. Britain keeps little in store and relies on steady deliveries instead.
                  </p>
                </>
              ) : (
                <p className="note">No storage figure has been published yet.</p>
              )}
            </div>
          </section>
        </div>

        <section className="card area-mix">
          <h2>Last 24 hours, million m³ a day</h2>
          {supply.times.length > 1 ? (
            <TimeChart
              times={supply.times}
              series={supply.series}
              stacked
              height={132}
              legend={false}
              formatValue={(mcm) => `${formatMcm(mcm)} million m³ a day`}
              formatTick={(mcm) => String(mcm)}
              totalLabel="Total"
              ariaLabel="Stacked area chart of gas supply by source over the last 24 hours, in the same colours as the diagram above"
            />
          ) : (
            <p className="note">This fills in as readings are recorded, one about every ten minutes, up to the last 24 hours.</p>
          )}
        </section>
      </div>

      <h2 className="detail-heading">More detail</h2>
      <div className="detail">
        <section className="card">
          <h2>Gas in the pipes, million m³</h2>
          {history.points.length > 1 ? (
            <TimeChart
              times={history.points.map((point) => Date.parse(point.measuredAt))}
              series={[{ key: "linepack", label: "In the pipes", color: "#338ced", values: history.points.map((point) => point.linepackMcm) }]}
              formatValue={(mcm) => `${formatMcm(mcm)} million m³`}
              formatTick={(mcm) => String(Math.round(mcm))}
              valueTicks={linepackTicks(history.points.map((point) => point.linepackMcm))}
              ariaLabel="Line chart of the gas held in the pipes over the last 24 hours"
            />
          ) : (
            <p className="note">This fills in as readings are recorded.</p>
          )}
          {gas.linepack && (
            <p className="note">
              Started the gas day at {formatMcm(gas.linepack.openingMcm)}
              {gas.linepack.predictedClosingMcm !== null && <>; forecast to end it at {formatMcm(gas.linepack.predictedClosingMcm)}</>}.
            </p>
          )}
        </section>
        <section className="card">
          <h2>Who is using it</h2>
          <table>
            <thead>
              <tr>
                <th scope="col">Use</th>
                <th scope="col" className="num">Share</th>
                <th scope="col" className="num">Million m³ a day</th>
              </tr>
            </thead>
            <tbody>
              {flow.uses
                .filter((use) => use.key !== "pipes")
                .map((use) => (
                  <tr key={use.key}>
                    <th scope="row">{USE_NAMES[use.key] ?? use.label}</th>
                    <td className="num">{formatPercent(use.mw / flows.demandMcmPerDay)}%</td>
                    <td className="num">{formatMcm(use.mw)}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </section>
        <section className="card">
          <h2>The words on this page</h2>
          <dl className="glossary">
            <dt>Million m³ a day</dt>
            <dd>How the gas network measures flow, even for a single moment: the amount that would pass in a day at this rate.</dd>
            <dt>Gas day</dt>
            <dd>Runs from 5am to 5am UK time, so every daily figure does too.</dd>
            <dt>In the pipes (linepack)</dt>
            <dd>The gas packed into the pipes themselves. It rises when more comes in than is used, and falls when less does.</dd>
            <dt>LNG</dt>
            <dd>Gas cooled to −162°C so tankers can carry it, then warmed back into gas at the terminals.</dd>
          </dl>
          <p className="emergency">
            <strong>Smell gas?</strong> Call the National Gas Emergency number, free, 24 hours: <strong>0800 111 999</strong>.
          </p>
        </section>
      </div>
    </>
  );
}

/** Fuller names than the diagram has room for. */
const USE_NAMES: Record<string, string> = {
  local: "Homes, shops, offices and smaller industry",
  industry: "Large industry on the national network",
  exports: "Exported to Ireland and the continent",
};

/** Roughly how much energy a million cubic metres of gas holds: 39 megajoules a cubic metre. */
const KWH_PER_MCM = (39 / 3.6) * 1_000_000;

/** A few round values spanning the readings, so small movements are visible. */
function linepackTicks(values: number[]): number[] {
  const step = 5;
  const low = Math.floor(Math.min(...values) / step) * step;
  const high = Math.max(Math.ceil(Math.max(...values) / step) * step, low + step);
  const ticks: number[] = [];
  for (let tick = low; tick <= high; tick += Math.max(step, Math.ceil((high - low) / 4 / step) * step)) ticks.push(tick);
  return ticks.at(-1)! < high ? [...ticks, high] : ticks;
}
