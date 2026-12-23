import { createFileRoute, Link } from "@tanstack/react-router";
import { About } from "../About";
import { BAR_ORDER, borderFlows, britainMix, combined, countryMixes, EUROPE_KINDS, type BorderFlow, type CountryMix } from "../europe";
import { formatGw, formatPercent, formatTime } from "../format";
import { EuropeMap, outlines } from "../map/EuropeMap";
import { AutoRefresh, Page, SystemStatus, Tile } from "../page";
import { getEurope } from "../server/api";

const TITLE = "Europe's electricity, a few hours ago";

export const Route = createFileRoute("/europe")({
  loader: () => getEurope(),
  head: () => ({ meta: [{ title: TITLE }] }),
  component: Europe,
  errorComponent: () => (
    <Page title={TITLE}>
      <p className="notice">The data service isn't responding. This page will keep retrying.</p>
      <AutoRefresh />
    </Page>
  ),
});

const money = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 0 });
const formatPrice = (price: NonNullable<CountryMix["price"]>) => `${price.currency}${money.format(price.amount)}`;

function Europe() {
  const page = Route.useLoaderData();
  const mixes = countryMixes(page.europe, britainMix(page.generation, page.gbpPerMwh));
  const missing = page.europe.countries.filter((country) => !country.generation).map((country) => country.name);
  const borders = borderFlows(page.europe.flows, outlines);
  const names: Record<string, string> = { GB: "Britain", ...Object.fromEntries(page.europe.countries.map((country) => [country.code, country.name])) };
  return (
    <Page title={TITLE}>
      {mixes.length > 0 ? (
        <Board mixes={mixes} missing={missing} borders={borders} names={names} />
      ) : (
        <p className="notice">No figures recorded yet. The first countries should arrive within a few minutes.</p>
      )}
      <SystemStatus status={page.status} />
      <AutoRefresh />
    </Page>
  );
}

function Board({
  mixes,
  missing,
  borders,
  names,
}: {
  mixes: CountryMix[];
  missing: string[];
  borders: BorderFlow[];
  names: Record<string, string>;
}) {
  const all = combined(mixes);
  const cleanest = mixes[0]!;
  const dirtiest = mixes.at(-1)!;
  // Only euro prices can be ranked against each other.
  const priced = mixes.filter((mix) => mix.price?.currency === "€").sort((a, b) => a.price!.amount - b.price!.amount);
  const [cheapest, dearest] = [priced[0], priced.at(-1)];
  const oldest = mixes.reduce((a, b) => (a.measuredAt < b.measuredAt ? a : b));

  return (
    <>
      <p className="summary">
        Across {mixes.length} countries, <strong>{all ? formatPercent(all.lowCarbon) : "–"}%</strong> of electricity is
        coming from nuclear and renewables. <strong>{cleanest.name}</strong> is the cleanest at{" "}
        <strong>{formatPercent(cleanest.lowCarbon)}%</strong>; <strong>{dirtiest.name}</strong> leans hardest on fossil
        fuels, with <strong>{formatPercent(dirtiest.lowCarbon)}%</strong>.{" "}
        <span className="updated">
          Each country reports an hour or more late; the oldest figures here are {oldest.name}'s, from {formatTime(oldest.measuredAt)}
        </span>
      </p>

      <dl className="tiles">
        <Tile label={`Being generated · ${mixes.length} countries`} value={all ? formatGw(all.totalMw) : "–"} unit="GW" />
        <Tile label="Low-carbon share" value={all ? formatPercent(all.lowCarbon) : "–"} unit="%" />
        <Tile label={`Cleanest · ${cleanest.name}`} value={formatPercent(cleanest.lowCarbon)} unit="% low-carbon" />
        <Tile label={`Most fossil · ${dirtiest.name}`} value={formatPercent(dirtiest.lowCarbon)} unit="% low-carbon" />
        {cheapest && dearest && cheapest !== dearest && (
          <Tile
            label={`Price · ${cheapest.name} to ${dearest.name}`}
            value={`${money.format(cheapest.price!.amount)}–${money.format(dearest.price!.amount)}`}
            unit="€/MWh"
          />
        )}
      </dl>

      <div className="board europe-board">
        <section className="card area-flow">
          <h2>How each country is making its electricity</h2>
          <div className="card-body">
            <ul className="mixes">
              {mixes.map((mix) => (
                <li key={mix.code}>
                  <span className="mix-name">{mix.code === "GB" ? <Link to="/power">{mix.name}</Link> : mix.name}</span>
                  <MixBar sources={mix.sources} total={mix.totalMw} label={`${mix.name}'s electricity by source`} />
                </li>
              ))}
            </ul>
          </div>
          <About>
            From Energy-Charts (Fraunhofer ISE), which gathers the grid operators' published figures; Britain's are
            this site's own. Low-carbon means nuclear, hydro, wind, solar and biomass. Each bar is what the country
            is generating itself, not what it is using: imports and exports are not in it.
            {missing.length > 0 && <> No recent figures for {missing.join(", ")}.</>}
          </About>
        </section>

        <section className="card area-map">
          <h2>Share of electricity that is low-carbon, and where it is flowing</h2>
          <EuropeMap mixes={mixes} borders={borders} names={names} />
        </section>

        <div className="area-side">
          <section className="card">
            <h2>Countries, cleanest first</h2>
            <div className="card-body">
              <table className="entries">
                <thead>
                  <tr>
                    <th scope="col">Country</th>
                    <th scope="col" className="num">GW</th>
                    <th scope="col">Mostly</th>
                    <th scope="col" className="num">Price/MWh</th>
                  </tr>
                </thead>
                <tbody>
                  {mixes.map((mix) => (
                    <tr key={mix.code}>
                      <th scope="row">{mix.name}</th>
                      <td className="num">{formatGw(mix.totalMw)}</td>
                      <td>
                        <span className="swatch round" style={{ background: EUROPE_KINDS[mix.biggest].color }} />
                        {mix.biggest === "biomass" ? "Biomass" : EUROPE_KINDS[mix.biggest].label}
                      </td>
                      <td className="num" title={mix.price?.note ? `Price for ${mix.price.note}` : undefined}>
                        {mix.price ? formatPrice(mix.price) : "–"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>

        <section className="card area-mix">
          <h2>All {mixes.length} countries together</h2>
          {all && <MixBar sources={all.sources} total={all.totalMw} label="All countries' electricity by source" tall />}
          <p className="mix-key">
            {BAR_ORDER.filter((source) => all && all.sources[source] / all.totalMw >= 0.005).map((source) => (
              <span key={source} className="key-item">
                <span className="swatch" style={{ background: EUROPE_KINDS[source].color }} />
                {source === "biomass" ? "Biomass" : EUROPE_KINDS[source].label} {all && formatPercent(all.sources[source] / all.totalMw)}%
              </span>
            ))}
          </p>
        </section>
      </div>

      <h2 className="detail-heading">More detail</h2>
      <div className="detail">
        <section className="card">
          <h2>Buying in or selling out</h2>
          <table>
            <thead>
              <tr>
                <th scope="col">Country</th>
                <th scope="col">Trading with neighbours</th>
                <th scope="col" className="num">GW</th>
                <th scope="col" className="num">As of</th>
              </tr>
            </thead>
            <tbody>
              {[...mixes]
                .filter((mix) => mix.netImportMw !== null)
                .sort((a, b) => a.netImportMw! - b.netImportMw!)
                .map((mix) => (
                  <tr key={mix.code}>
                    <th scope="row">{mix.name}</th>
                    <td>{Math.abs(mix.netImportMw!) < 50 ? "In balance" : mix.netImportMw! < 0 ? "Selling" : "Buying"}</td>
                    <td className="num">{formatGw(Math.abs(mix.netImportMw!))}</td>
                    <td className="num">{formatTime(mix.measuredAt)}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </section>
        <section className="card">
          <h2>Electricity crossing borders</h2>
          {borders.length > 0 ? (
            <table>
              <thead>
                <tr>
                  <th scope="col">From</th>
                  <th scope="col">To</th>
                  <th scope="col" className="num">GW</th>
                  <th scope="col" className="num">As of</th>
                </tr>
              </thead>
              <tbody>
                {borders.map((border) => (
                  <tr key={border.key}>
                    <th scope="row">{names[border.from] ?? border.from}</th>
                    <td>{names[border.to] ?? border.to}</td>
                    <td className="num">{formatGw(border.mw)}</td>
                    <td className="num">{formatTime(border.measuredAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="notice">No border figures recorded yet.</p>
          )}
          <About>
            Measured flows between the countries on this page, from Energy-Charts (Fraunhofer ISE). Each border is
            reported by both countries; the more recent report is shown. Flows to countries the page doesn't follow,
            such as Switzerland and Austria, are left out, so these don't add up to a country's total trade.
          </About>
        </section>
        <section className="card">
          <h2>The words on this page</h2>
          <dl className="glossary">
            <dt>Low-carbon</dt>
            <dd>Electricity made without burning coal, gas or oil: nuclear, hydro, wind, solar and biomass.</dd>
            <dt>GW</dt>
            <dd>Gigawatt: a rate of making electricity. One gigawatt runs roughly a million homes.</dd>
            <dt>Price per MWh</dt>
            <dd>
              What a megawatt-hour costs on the wholesale market for this hour, agreed the day before. Euros
              everywhere but Britain. Where a country is split into price zones, one zone stands for it; hover over
              its price to see which.
            </dd>
            <dt>Why countries differ</dt>
            <dd>Mostly geography and old decisions: mountains for hydro, coastlines for wind, and whether nuclear stations were built.</dd>
          </dl>
        </section>
      </div>
    </>
  );
}

/** One bar split by source, low-carbon kinds on the left. */
function MixBar({ sources, total, label, tall = false }: { sources: CountryMix["sources"]; total: number; label: string; tall?: boolean }) {
  const parts = BAR_ORDER.filter((source) => sources[source] > 0);
  return (
    <div
      className={`mix-bar${tall ? " tall" : ""}`}
      role="img"
      aria-label={`${label}: ${parts.map((source) => `${EUROPE_KINDS[source].label} ${formatPercent(sources[source] / total)}%`).join(", ")}`}
    >
      {parts.map((source) => (
        <span
          key={source}
          title={`${EUROPE_KINDS[source].label} ${formatPercent(sources[source] / total)}%`}
          style={{ flexGrow: sources[source], background: EUROPE_KINDS[source].color }}
        />
      ))}
    </div>
  );
}
