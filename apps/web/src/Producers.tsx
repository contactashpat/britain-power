import type { StationOutput } from "@britain-power/api-contract";
import type { Fuel } from "@britain-power/events";
import { useState } from "react";
import { About } from "./About";
import { formatGw, formatMw, formatTime } from "./format";
import { SOURCES, SOURCE_BY_FUEL } from "./sources";

/** The tabs above the table. Hydro and pumped storage are few, so they share one. */
const GROUPS: { key: string; label: string; fuels: Fuel[] | null }[] = [
  { key: "all", label: "All", fuels: null },
  { key: "gas", label: "Gas", fuels: ["gas"] },
  { key: "nuclear", label: "Nuclear", fuels: ["nuclear"] },
  { key: "wind", label: "Wind", fuels: ["wind"] },
  { key: "biomass", label: "Biomass", fuels: ["biomass"] },
  { key: "water", label: "Hydro & storage", fuels: ["hydro", "pumpedStorage"] },
];
const ROWS_TO_START = 8;

/**
 * What each large station plans to be producing now, against the most it
 * can. The bar repeats the two numbers beside it, so nothing is read from
 * the bar alone.
 */
export function Producers({ output }: { output: StationOutput }) {
  const [group, setGroup] = useState("all");
  const [showAll, setShowAll] = useState(false);

  const fuels = GROUPS.find((g) => g.key === group)?.fuels;
  const matching = output.stations.filter((station) => !fuels || fuels.includes(station.fuel));
  const rows = showAll ? matching : matching.slice(0, ROWS_TO_START);
  const windTurnedDown = [...output.stations.filter((station) => station.fuel === "wind"), ...output.windFarms]
    .filter((farm) => farm.turnedDownMw > 0)
    .sort((a, b) => b.turnedDownMw - a.turnedDownMw);
  // The biggest are named; a long list of farms would bury the figure.
  const named = windTurnedDown.slice(0, 3).map((farm) => farm.name);
  const unnamed = windTurnedDown.length - named.length;
  const windHeldBack = windTurnedDown.reduce((sum, station) => sum + station.turnedDownMw, 0);
  const producing = output.stations.reduce((sum, station) => sum + Math.max(station.mw ?? 0, 0), 0);

  return (
    <section className="card area-producers">
      <div className="section-head">
        <h2>Biggest producers right now</h2>
        {output.measuredAt && (
          <p className="headline-figure">
            <strong>{formatGw(producing)} GW</strong> expected from {output.stations.length} large stations
          </p>
        )}
      </div>
      {output.measuredAt ? (
        <div className="card-body">
          {windHeldBack > 0 && (
            <p className="note held-back">
              <strong>{formatMw(windHeldBack)} MW of wind is being held back.</strong> The control room has told{" "}
              {new Intl.ListFormat("en-GB").format(unnamed > 0 ? [...named, `${unnamed} other wind ${unnamed === 1 ? "farm" : "farms"}`] : named)} to make less than planned, usually because the
              wires nearby cannot carry more.
            </p>
          )}
          <div className="tabs" role="group" aria-label="Show stations of this type">
            {GROUPS.map((g) => (
              <button
                key={g.key}
                type="button"
                aria-pressed={g.key === group}
                onClick={() => {
                  setGroup(g.key);
                  setShowAll(false);
                }}
              >
                {g.label}
              </button>
            ))}
          </div>
          <table className="producers">
            <thead>
              <tr>
                <th scope="col">Station</th>
                <th scope="col" className="type">Type</th>
                <th scope="col" className="bar-cell">Output against capacity</th>
                <th scope="col" className="num">MW</th>
                <th scope="col" className="num cap">Capacity</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((station) => {
                const source = SOURCES[SOURCE_BY_FUEL[station.fuel]];
                const fraction = Math.min(Math.max((station.mw ?? 0) / station.capacityMw, 0), 1);
                return (
                  <tr key={station.id}>
                    <th scope="row">
                      {station.name}
                      {station.turnedDownMw > 0 && <span className="told"> told to make {formatMw(station.turnedDownMw)} MW less</span>}
                    </th>
                    <td className="type">
                      <span className="swatch round" style={{ background: source.color }} />
                      {source.label}
                    </td>
                    <td className="bar-cell">
                      <div className="meter" aria-hidden="true">
                        <div style={{ width: `${fraction * 100}%`, background: source.color }} />
                      </div>
                    </td>
                    <td className="num">
                      {station.mw === null
                        ? "No reading"
                        : station.mw < 0
                          ? `Pumping ${formatMw(-station.mw)}`
                          : formatMw(station.mw)}
                    </td>
                    <td className="num cap">{formatMw(station.capacityMw)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {matching.length > ROWS_TO_START && (
            <button type="button" className="more" onClick={() => setShowAll(!showAll)}>
              {showAll ? `Show the top ${ROWS_TO_START}` : `Show all ${matching.length}`}
            </button>
          )}
          <About>
            Stations of 300 MW or more, as of {formatTime(output.measuredAt)}. These are the plans operators
            give the grid for each half-hour, changed by any instruction the control room has given since.
            They are not meter readings: for wind farms the plans are forecasts.
          </About>
        </div>
      ) : (
        <p className="note">No station readings yet. The first should arrive within a few minutes.</p>
      )}
    </section>
  );
}
