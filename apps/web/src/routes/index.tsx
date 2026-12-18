import type { LatestGeneration, LatestMarket } from "@britain-power/api-contract";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useEffect } from "react";
import { formatGw, formatMw, formatPercent, formatPounds, formatTime } from "../format";
import { getLatestGeneration, getLatestMarket } from "../server/api";
import { supplyMix, type SourceShare } from "../sources";

const REFRESH_INTERVAL_MS = 60_000;

export const Route = createFileRoute("/")({
  loader: async () => {
    const [latest, market] = await Promise.all([getLatestGeneration(), getLatestMarket()]);
    return { latest, market };
  },
  component: Home,
  errorComponent: () => (
    <Shell>
      <p className="notice">The data service isn't responding. This page will keep retrying.</p>
      <AutoRefresh />
    </Shell>
  ),
});

function Home() {
  const { latest, market } = Route.useLoaderData();
  return (
    <Shell>
      {latest ? (
        <Dashboard latest={latest} market={market} />
      ) : (
        <p className="notice">No readings recorded yet. The first should arrive within a few minutes.</p>
      )}
      <AutoRefresh />
    </Shell>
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

function Dashboard({ latest, market }: { latest: LatestGeneration; market: LatestMarket }) {
  const { price, carbon } = market;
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
            The wholesale price is <strong>{formatPounds(price.gbpPerMwh)}</strong> per MWh.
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
        {price && <Tile label="Wholesale price" value={formatPounds(price.gbpPerMwh)} unit="/MWh" />}
        {carbon && (
          <Tile
            label={`Carbon · ${carbon.rating}${carbon.isForecast ? " (forecast)" : ""}`}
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
          Large power stations and wind farms, plus imports. Rooftop solar and small local
          generators aren't measured by this feed yet.
        </p>
      </section>

      <section>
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
