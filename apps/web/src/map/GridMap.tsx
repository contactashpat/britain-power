import type { LatestGeneration, Outages, StationOutput } from "@britain-power/api-contract";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { About } from "../About";
import { formatMw, formatPower, formatWhen } from "../format";
import { useSize } from "../charts/useWidth";
import { SOURCES, type SourceKey } from "../sources";
import map from "./map-data.json";
import { project } from "./project";
import { MarkerLabel, type Marker } from "./MarkerLabel";
import { Turbine, TURBINE_OUTLINE, TurbineIcon } from "./Turbine";
import { turnSeconds } from "./spin";
import { clampView, MAX_ZOOM, viewAround, zoomAbout, type View } from "./view";

type Point = [number, number];
interface LinkGeometry {
  /** What the map calls the link: "NSL". */
  name: string;
  from: Point;
  to: Point;
  side: "above" | "below";
}
/** The undersea links, by Elexon's code for each. */
const LINKS = map.links as unknown as Record<string, LinkGeometry>;
/** Where each connected country's name and total are written. */
const COUNTRIES = map.countries as unknown as Record<string, { at: Point; label: { dx: number; dy: number; anchor: "start" | "end" } }>;

export interface Station {
  id: string;
  name: string;
  fuel: SourceKey;
  capacityMw: number;
  x: number;
  y: number;
}
/** Britain's largest power stations and wind farms, biggest first. */
export const STATIONS = map.stations as Station[];
/** Every other working wind farm. Most are too small to report their output one by one; those that do have an id. */
interface FarmMarker extends Marker {
  id?: string;
  capacityMw: number;
}
const WIND_FARMS = (map.windFarms as { id?: string; name: string; capacityMw: number; x: number; y: number }[]).map((farm, index): FarmMarker => ({
  key: `farm-${index}`,
  id: farm.id,
  capacityMw: farm.capacityMw,
  x: farm.x,
  y: farm.y,
  radius: 2.6 + Math.sqrt(farm.capacityMw) / 4,
  title: farm.name,
  detail: `Wind · ${formatPower(farm.capacityMw)} · no live reading`,
}));
type FarmReading = StationOutput["windFarms"][number];
/** A farm's mark as it stands now: with what it is making, when it reports that. */
const withReading = (farm: FarmMarker, reading: FarmReading | undefined): FarmMarker =>
  reading
    ? { ...farm, detail: `Wind · ${formatPower(Math.max(reading.mw, 0))} of ${formatPower(farm.capacityMw)}${reading.turnedDownMw > 0 ? ` · told to make ${formatPower(reading.turnedDownMw)} less` : ""}` }
    : farm;
/** The kinds of station on the map, in the order the buttons list them. */
const STATION_FUELS = (["wind", "gas", "nuclear", "biomass", "pumpedStorage"] as const).filter((fuel) =>
  STATIONS.some((station) => station.fuel === fuel),
);

/** A dot's area, not its width, grows with what it stands for. */
const stationRadius = (capacityMw: number) => 2 + Math.sqrt(capacityMw) / 9;
/** A turbine is mostly empty space, so its blades reach further than a dot of the same weight. */
const TURBINE_SCALE = 2.2;
const outageRadius = (customers: number) => Math.min(2.5 + Math.sqrt(customers) / 4, 8);

/** Dots are small, so the area that responds to the pointer is at least this big. */
const HIT_RADIUS = 9;
/** Below this a link is shown as idle rather than flowing. */
const IDLE_BELOW_MW = 5;
/** Roughly how wide one character of a link's name is on screen. A name is only written where its line is long enough to carry it. */
const LINK_NAME_CHAR_WIDTH = 5.2;
const WHOLE_MAP: View = { zoom: 1, x: map.width / 2, y: map.height / 2 };

/** Something on the map that can be pointed at: where it is, and what to say about it. */

interface StationMarker extends Marker {
  color: string;
  /** For a wind farm: seconds per turn of its blades, `null` when still. Not set for other stations. */
  turn?: number | null;
  /** The control room has told it to make less than it planned. */
  turnedDown: boolean;
}

/**
 * Britain and its neighbours, with a mark per power station and wind farm, one per
 * power cut and one named line per undersea link. The buttons above choose
 * what is shown; the map can be zoomed and dragged. Marks keep their size on
 * screen as the map zooms, so zooming in pulls a cluster apart. Each link
 * carries its own flow; a country's name has the total of its links under it.
 */
export function GridMap({
  interconnectors,
  stations: output,
  outages,
  asOf,
}: {
  interconnectors: LatestGeneration["interconnectors"];
  stations: StationOutput;
  outages: Outages;
  asOf: string;
}) {
  const mwByCountry = new Map<string, number>();
  for (const link of interconnectors) {
    mwByCountry.set(link.country, (mwByCountry.get(link.country) ?? 0) + link.mw);
  }
  // A link the map has no line for, such as one built since, still counts towards its country's total.
  const linkLines = interconnectors.flatMap((link) => {
    const line = LINKS[link.id];
    if (!line) return [];
    const direction = Math.abs(link.mw) < IDLE_BELOW_MW ? "idle" : link.mw > 0 ? "in" : "out";
    const marker: Marker = {
      key: `link-${link.id}`,
      x: (line.from[0] + line.to[0]) / 2,
      y: (line.from[1] + line.to[1]) / 2,
      radius: 4,
      title: `${link.name} · ${link.country}`,
      detail: direction === "idle" ? "Idle" : `${formatPower(Math.abs(link.mw))} ${direction === "in" ? "coming in" : "going out"}`,
    };
    return [{ ...line, id: link.id, mw: link.mw, direction, marker }];
  });
  const outputMw = new Map(output.stations.map((station) => [station.id, station.mw]));
  const turnedDownMw = new Map(output.stations.map((station) => [station.id, station.turnedDownMw]));
  const farmReadings = useMemo(() => new Map(output.windFarms.map((farm) => [farm.id, farm])), [output.windFarms]);

  // The mark under the pointer, or focused with the keyboard.
  const [active, setActive] = useState<Marker | null>(null);
  // Layers switched off with the buttons. Everything is shown to begin with.
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());
  const farmsTurnedDown = hidden.has("wind") ? [] : WIND_FARMS.filter((farm) => farm.id && (farmReadings.get(farm.id)?.turnedDownMw ?? 0) > 0);
  const toggle = (layer: string) => {
    const next = new Set(hidden);
    if (!next.delete(layer)) next.add(layer);
    setHidden(next);
    setActive(null);
  };

  const [view, setView] = useState(WHOLE_MAP);
  const moveTo = (next: View) => {
    setView(clampView(next, map.width, map.height));
    setActive(null);
  };
  // The map is fitted inside its frame, so whichever side is tighter sets how
  // many map units one screen pixel covers. Multiply a size by `s` and it
  // stays that many pixels on screen, at any zoom and any size of frame.
  const [frame, frameSize] = useSize<HTMLDivElement>({ width: map.width, height: map.height });
  const fit = Math.max(map.width / frameSize.width, map.height / frameSize.height);
  const s = fit / view.zoom;
  // On a small map, marks drawn at full size would crowd each other out, so they shrink a little with it.
  const markScale = Math.min(Math.max(1 / fit, 0.7), 1);
  const viewBox = [
    view.x - map.width / view.zoom / 2,
    view.y - map.height / view.zoom / 2,
    map.width / view.zoom,
    map.height / view.zoom,
  ];

  const svg = useRef<SVGSVGElement>(null);
  /** Where a screen position falls in the visible map, as fractions across and down it. */
  const fractionAt = (clientX: number, clientY: number): [number, number] => {
    const box = svg.current!.getBoundingClientRect();
    // The map is fitted inside its frame and centred, so one side may have a margin.
    const pixelsPerUnit = Math.min(box.width / map.width, box.height / map.height);
    const [drawnWidth, drawnHeight] = [map.width * pixelsPerUnit, map.height * pixelsPerUnit];
    return [
      (clientX - box.left - (box.width - drawnWidth) / 2) / drawnWidth,
      (clientY - box.top - (box.height - drawnHeight) / 2) / drawnHeight,
    ];
  };

  // One finger or the mouse drags the map once it is zoomed in; two fingers pinch to zoom.
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<
    | { kind: "drag"; x: number; y: number; view: View }
    | { kind: "pinch"; distance: number; fx: number; fy: number; view: View }
    | null
  >(null);
  const fingers = () => [...pointers.current.values()];
  const spread = () => {
    const [a, b] = fingers();
    return Math.hypot(a!.x - b!.x, a!.y - b!.y);
  };
  const onPointerDown = (event: React.PointerEvent<SVGSVGElement>) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = fingers();
      const [fx, fy] = fractionAt((a!.x + b!.x) / 2, (a!.y + b!.y) / 2);
      gesture.current = { kind: "pinch", distance: spread(), fx, fy, view };
    } else if (pointers.current.size === 1 && view.zoom > 1) {
      gesture.current = { kind: "drag", x: event.clientX, y: event.clientY, view };
    } else {
      return;
    }
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const onPointerMove = (event: React.PointerEvent<SVGSVGElement>) => {
    if (!pointers.current.has(event.pointerId) || !svg.current) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const from = gesture.current;
    if (from?.kind === "pinch" && pointers.current.size === 2) {
      const zoom = (from.view.zoom * spread()) / from.distance;
      moveTo(zoomAbout(from.view, zoom, from.fx, from.fy, map.width, map.height));
    } else if (from?.kind === "drag" && pointers.current.size === 1) {
      const box = svg.current.getBoundingClientRect();
      const perPixel = Math.max(map.width / box.width, map.height / box.height) / from.view.zoom;
      moveTo({
        zoom: from.view.zoom,
        x: from.view.x - (event.clientX - from.x) * perPixel,
        y: from.view.y - (event.clientY - from.y) * perPixel,
      });
    }
  };
  const onPointerEnd = (event: React.PointerEvent<SVGSVGElement>) => {
    pointers.current.delete(event.pointerId);
    gesture.current = null;
  };

  // The wheel zooms about the pointer, but only with Ctrl or ⌘ held, so that
  // scrolling the page with the pointer over the map still scrolls the page.
  // A trackpad pinch arrives as a wheel event with Ctrl set, so it just works.
  const [hint, setHint] = useState(false);
  useEffect(() => {
    const element = svg.current;
    if (!element) return;
    let hideHint: ReturnType<typeof setTimeout> | undefined;
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) {
        setHint(true);
        clearTimeout(hideHint);
        hideHint = setTimeout(() => setHint(false), 1500);
        return;
      }
      event.preventDefault();
      setHint(false);
      const [fx, fy] = fractionAt(event.clientX, event.clientY);
      // Pinch deltas are small and wheel notches large; this makes both feel even.
      const factor = Math.exp(-event.deltaY * (event.deltaMode === 1 ? 0.05 : 0.01));
      setView((current) => zoomAbout(current, current.zoom * factor, fx, fy, map.width, map.height));
      setActive(null);
    };
    // Not passive, so the browser's own page zoom can be held off.
    element.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      element.removeEventListener("wheel", onWheel);
      clearTimeout(hideHint);
    };
  }, []);

  const stations = STATIONS.filter((station) => !hidden.has(station.fuel));
  const stationMarkers: StationMarker[] = stations.map((station) => {
    const mw = outputMw.get(station.id) ?? null;
    const toldLess = turnedDownMw.get(station.id) ?? 0;
    const making = mw === null ? "" : mw < 0 ? `pumping ${formatPower(-mw)} · ` : `${formatPower(mw)} of `;
    return {
      key: station.id,
      x: station.x,
      y: station.y,
      radius: stationRadius(station.capacityMw) * markScale,
      color: SOURCES[station.fuel].color,
      title: station.name,
      detail: `${SOURCES[station.fuel].label} · ${making}${formatPower(station.capacityMw)}${toldLess ? ` · told to make ${formatPower(toldLess)} less` : ""}`,
      turnedDown: toldLess > 0,
      ...(station.fuel === "wind" && { turn: turnSeconds(mw, station.capacityMw) }),
    };
  });

  const located = outages.outages.filter((outage) => outage.position !== null);
  // Largest first, so a small cut is drawn on top of a big one it overlaps.
  const cutMarkers: (Marker & { kind: string })[] = (hidden.has("cuts") ? [] : located).map((outage) => {
    const [x, y] = project(outage.position!.lon, outage.position!.lat);
    const since = outage.startedAt ? ` since ${formatWhen(outage.startedAt, asOf)}` : "";
    return {
      key: `${outage.operator}:${outage.id}`,
      x,
      y,
      radius: outageRadius(outage.customers) * markScale,
      kind: outage.kind,
      title: `${outage.area ?? "Power cut"} · ${formatMw(outage.customers)} without power`,
      detail: `${outage.kind === "planned" ? "Planned work" : "Unplanned cut"}${since}`,
    };
  });
  const cutsView = viewAround(cutMarkers.map((cut) => [cut.x, cut.y]), map.width, map.height);

  const hoverFarm = useCallback((marker: Marker | null) => {
    setActive((current) => marker ?? (current?.key.startsWith("farm-") ? null : current));
  }, []);
  const hover = (marker: Marker) => ({
    onPointerEnter: () => setActive(marker),
    onPointerLeave: () => setActive((current) => (current?.key === marker.key ? null : current)),
    onFocus: () => setActive(marker),
    onBlur: () => setActive((current) => (current?.key === marker.key ? null : current)),
  });

  return (
    <figure className="map">
      <div className="filters" role="group" aria-label="Choose what the map shows">
        {outages.operators.some((operator) => operator.current) && (
          <button type="button" aria-pressed={!hidden.has("cuts")} onClick={() => toggle("cuts")}>
            <span className="swatch cut" />
            Power cuts
            <span className="count">{located.length}</span>
          </button>
        )}
        {STATION_FUELS.map((fuel) => (
          <button key={fuel} type="button" aria-pressed={!hidden.has(fuel)} onClick={() => toggle(fuel)}>
            {fuel === "wind" ? <TurbineIcon /> : <span className="swatch round" style={{ background: SOURCES[fuel].color }} />}
            {SOURCES[fuel].label}
            <span className="count">
              {(STATIONS.filter((station) => station.fuel === fuel).length + (fuel === "wind" ? WIND_FARMS.length : 0)).toLocaleString("en-GB")}
            </span>
          </button>
        ))}
        {hidden.size > 0 && (
          <button type="button" className="reset" onClick={() => setHidden(new Set())}>
            Show all
          </button>
        )}
      </div>
      <div className="map-frame" ref={frame}>
        <svg
          ref={svg}
          viewBox={viewBox.join(" ")}
          className={view.zoom > 1 ? "draggable" : undefined}
          style={
            {
              "--s": s,
              // Small farms are packed tight on the whole map, so they start small and grow a little as zooming makes room.
              "--farm": markScale * view.zoom ** 0.4,
            } as React.CSSProperties
          }
          role="img"
          aria-label="Map of Britain's largest power stations, of power cuts, and of power flowing between Britain and its neighbours; all are listed in the tables below"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerEnd}
          onPointerCancel={onPointerEnd}
        >
          <path className="neighbours" d={map.neighbours} />
          <path className="britain" d={map.britain} />
          {!hidden.has("wind") && <WindFarms readings={farmReadings} onHover={hoverFarm} />}
          {stationMarkers.map((marker, index) =>
            marker.turn !== undefined ? (
              <Turbine
                key={marker.key}
                x={marker.x}
                y={marker.y}
                size={marker.radius * TURBINE_SCALE * s * view.zoom ** 0.4}
                turn={marker.turn}
                phase={(index * 0.37) % 1}
                active={marker.key === active?.key}
              />
            ) : (
              <circle
                key={marker.key}
                className={`station${marker.key === active?.key ? " active" : ""}`}
                cx={marker.x}
                cy={marker.y}
                r={marker.radius * s}
                fill={marker.color}
              />
            ),
          )}
          {linkLines.map(({ id, name, from, to, side, mw, direction, marker }) => {
            // Drawn from where the power starts, so the dashes always travel along the path.
            const [start, end] = direction === "in" ? [to, from] : [from, to];
            // The name runs along the line, turned so that it never reads upside down.
            const [left, right] = from[0] <= to[0] ? [from, to] : [to, from];
            const angle = (Math.atan2(right[1] - left[1], right[0] - left[0]) * 180) / Math.PI;
            return (
              <g key={id} className={`link ${direction}`}>
                <path
                  className="flow"
                  d={`M${start[0]},${start[1]}L${end[0]},${end[1]}`}
                  strokeWidth={direction === "idle" ? 1 : 1.5 + Math.min(Math.abs(mw) / 700, 3)}
                />
                <circle cx={from[0]} cy={from[1]} r={2.5 * s} />
                <circle cx={to[0]} cy={to[1]} r={2.5 * s} />
                {Math.hypot(to[0] - from[0], to[1] - from[1]) / s >= name.length * LINK_NAME_CHAR_WIDTH + 4 && (
                <text className="link-name" transform={`translate(${marker.x} ${marker.y}) rotate(${angle.toFixed(1)})`} y={(side === "above" ? -5 : 12) * s} textAnchor="middle">
                  {name}
                </text>
                )}
              </g>
            );
          })}
          {Object.entries(COUNTRIES).map(([country, { at, label }]) => {
            const mw = mwByCountry.get(country);
            if (mw === undefined) return null;
            const labelX = at[0] + label.dx * s;
            return (
              <g key={country} className="link">
                <text x={labelX} y={at[1] + label.dy * s} textAnchor={label.anchor}>
                  <tspan className="place">{country}</tspan>
                  <tspan className="amount" x={labelX} dy="1.25em">
                    {Math.abs(mw) < IDLE_BELOW_MW ? "Idle" : `${formatPower(Math.abs(mw))} ${mw > 0 ? "in" : "out"}`}
                  </tspan>
                </text>
              </g>
            );
          })}
          {stationMarkers
            .filter((marker) => marker.turnedDown)
            .map((marker) => (
              <circle
                key={marker.key}
                className="turned-down"
                cx={marker.x}
                cy={marker.y}
                r={(marker.turn !== undefined ? marker.radius * TURBINE_SCALE * view.zoom ** 0.4 : marker.radius) * s + 3 * s}
              />
            ))}
          {farmsTurnedDown.map((farm) => (
            <circle key={farm.key} className="turned-down" cx={farm.x} cy={farm.y} r={farm.radius * markScale * view.zoom ** 0.4 * s + 2 * s} />
          ))}
          {/* Shape as well as colour: stations are round, cuts are diamonds; planned work is hollow. */}
          {cutMarkers.map((marker) => {
            const half = marker.radius * s * 0.9;
            return (
              <rect
                key={marker.key}
                className={`cut ${marker.kind}${marker.key === active?.key ? " active" : ""}`}
                x={marker.x - half}
                y={marker.y - half}
                width={half * 2}
                height={half * 2}
                transform={`rotate(45 ${marker.x} ${marker.y})`}
              />
            );
          })}
          {/* Above everything drawn, so a mark under a line can still be reached. */}
          {linkLines.map(({ id, from, to, marker }) => (
            <path
              key={id}
              className="map-target link-target"
              d={`M${from[0]},${from[1]}L${to[0]},${to[1]}`}
              tabIndex={0}
              role="img"
              aria-label={`${marker.title}, ${marker.detail}`}
              {...hover(marker)}
            />
          ))}
          {[...stationMarkers, ...cutMarkers].map((marker) => (
            <circle
              key={marker.key}
              className="map-target"
              cx={marker.x}
              cy={marker.y}
              r={Math.max(marker.radius, HIT_RADIUS) * s}
              tabIndex={0}
              role="img"
              aria-label={`${marker.title}, ${marker.detail}`}
              {...hover(marker)}
            />
          ))}
          {active && <MarkerLabel marker={active} s={s} viewBox={viewBox} />}
        </svg>
        {hint && (
          <p className="zoom-hint" role="status">
            Hold Ctrl or ⌘ and scroll to zoom
          </p>
        )}
        <div className="zoom" role="group" aria-label="Zoom the map">
          <button type="button" aria-label="Zoom in" disabled={view.zoom >= MAX_ZOOM} onClick={() => moveTo({ ...view, zoom: view.zoom * 2 })}>
            +
          </button>
          <button type="button" aria-label="Zoom out" disabled={view.zoom <= 1} onClick={() => moveTo({ ...view, zoom: view.zoom / 2 })}>
            −
          </button>
          {cutsView && (
            <button type="button" className="wide" onClick={() => moveTo(cutsView)}>
              Power cuts
            </button>
          )}
          <button type="button" className="wide" disabled={view.zoom === 1} onClick={() => moveTo(WHOLE_MAP)}>
            Reset
          </button>
        </div>
      </div>
      <figcaption>
        <span className="key-item">
          <span className="swatch cut" /> Unplanned cut
        </span>
        <span className="key-item">
          <span className="swatch cut planned" /> Planned work
        </span>
        {!hidden.has("wind") && (
          <>
            <span className="key-item">
              <TurbineIcon /> Wind farm, turning faster the more it makes
            </span>
            <span className="key-item">
              <TurbineIcon still /> Not generating
            </span>
            <span className="key-item">
              <TurbineIcon small /> Smaller wind farm, green when generating
            </span>
          </>
        )}
        {(stationMarkers.some((marker) => marker.turnedDown) || farmsTurnedDown.length > 0) && (
          <span className="key-item">
            <span className="swatch ring" /> Told to make less than planned
          </span>
        )}
        <span className="key-item">(cuts: {outages.operators.map((operator) => operator.name).join(", ")} area only)</span>
        <span className="key-item">
          <span className="key in" /> Importing
        </span>
        <span className="key-item">
          <span className="key out" /> Exporting
        </span>
      </figcaption>
      <About label="About this map">
        Round dots are power stations of 300 MW or more; a bigger dot can produce more. Wind farms of
        that size are turbines that turn with their planned output. A dashed ring marks a station the
        control room has told to make less than it planned, most often a wind farm whose power the
        wires near it cannot carry away. The small grey turbines are every
        other working wind farm in Great Britain, from the government's Renewable Energy Planning
        Database (Open Government Licence v3.0). About a hundred of them report their output to the grid and turn
        green while they are generating; the rest don't report one by one. None of them spin.
        Point at any mark or line for details. Each line is one undersea link, named where the line is long enough; zoom in to see the names of the short ones. Dashes move the
        way the power flows, and thicker lines carry more. Under each country's name is the total over its links.
        Zoom with the buttons, by pinching, or by scrolling with Ctrl or ⌘ held; then drag to move the map. Power cuts are shown for{" "}
        {outages.operators.map((operator) => `${operator.name} (${operator.area})`).join(", ")} only. The rest
        of Britain is not covered yet, so no mark there does not mean no cuts.
      </About>
      <details className="stations">
        <summary>
          List the {stations.length} power stations {STATION_FUELS.some((fuel) => hidden.has(fuel)) ? "shown" : "on the map"}
        </summary>
        <table>
          <thead>
            <tr>
              <th scope="col">Station</th>
              <th scope="col">Type</th>
              <th scope="col" className="num">Can produce, MW</th>
            </tr>
          </thead>
          <tbody>
            {stations.map((station) => (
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
          Capacity is the most each can produce; what each is producing now is in the table
          further down. Positions of the newest offshore wind farms are approximate.
        </p>
      </details>
    </figure>
  );
}


/** A mark's name and details on a plate beside it, on whichever side has room in the visible map. */
/**
 * The smaller wind farms. There are hundreds, so they are drawn once and
 * left alone: their size follows the zoom through CSS, and one pair of
 * listeners on the group serves them all.
 */
const WindFarms = memo(function WindFarms({ readings, onHover }: { readings: Map<string, FarmReading>; onHover: (marker: Marker | null) => void }) {
  const readingOf = (farm: FarmMarker) => (farm.id ? readings.get(farm.id) : undefined);
  const farmAt = (event: React.PointerEvent) => {
    const index = (event.target as Element).closest<SVGGElement>("[data-farm]")?.dataset.farm;
    const farm = index === undefined ? undefined : WIND_FARMS[Number(index)];
    return farm ? withReading(farm, readingOf(farm)) : null;
  };
  return (
    <g className="farms" onPointerOver={(event) => onHover(farmAt(event))} onPointerOut={() => onHover(null)}>
      {WIND_FARMS.map((farm, index) => (
        <g
          key={farm.key}
          data-farm={index}
          className={turnSeconds(readingOf(farm)?.mw ?? null, farm.capacityMw) === null ? undefined : "making"}
          style={{
            transform: `translate(${farm.x}px, ${farm.y}px) scale(calc(var(--s) * var(--farm) * ${farm.radius.toFixed(2)}))`,
          }}
        >
          <circle r={1.1} />
          <path d={TURBINE_OUTLINE} />
        </g>
      ))}
    </g>
  );
});

