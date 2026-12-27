import { useState } from "react";
import { formatTime } from "../format";
import { hourTicks, niceTicks } from "./scale";
import { useWidth } from "./useWidth";

export interface Series {
  key: string;
  label: string;
  color: string;
  /** One value per entry in `times`. Null where the series has no figure: a line passes straight over the gap. */
  values: (number | null)[];
  /** How this series' figures are written in the tooltip, where it differs from the chart's own. */
  format?: (value: number) => string;
}

interface Props {
  /** Milliseconds since the epoch, oldest first. */
  times: number[];
  series: Series[];
  /** Stack the series as filled areas; otherwise draw each as a line. */
  stacked?: boolean;
  formatValue: (value: number) => string;
  /** Shorter form for the axis, where the heading already gives the unit. */
  formatTick?: (value: number) => string;
  /** Label for the sum of all series in the tooltip. Stacked charts only. */
  totalLabel?: string;
  /** Values for the vertical axis, lowest first. Chosen automatically, from zero, when left out. */
  valueTicks?: number[];
  /** Labels for the time axis. Clock hours are used when left out. */
  timeTicks?: { time: number; label: string }[];
  /** How a moment is written in the tooltip. Clock time when left out. */
  formatMoment?: (time: number) => string;
  /** Pixels tall. */
  height?: number;
  /** Moments to mark with a numbered pin and a line down the chart, oldest first. The page lists what each number is. */
  markers?: { time: number; label: string; when?: string; detail?: string }[];
  /** Draw the numbered pins. False leaves only the lines, for a chart stacked under one that has the pins. */
  pins?: boolean;
  /** The entry of `times` under the pointer, when several charts share one: give both to keep them in step. */
  hover?: number | null;
  onHover?: (index: number | null) => void;
  /** Leave the legend out where the series are named beside the chart already. */
  legend?: boolean;
  ariaLabel: string;
}

const DEFAULT_HEIGHT = 220;
const SIDES = { top: 8, right: 8, bottom: 22, left: 44 };
/** Pins sit above the plot, in two rows so that neighbours don't cover each other. */
const PIN = { radius: 8, row: 19, rows: 2 };
/** How close, in pixels, the pointer must be to a marker's line for the tooltip to describe it. */
const MARKER_REACH = 12;
/** Roughly how wide a character of a marker's name is, to tell whether the name fits beside its pin. */
const NAME_CHARACTER_PX = 6.4;

export function TimeChart({
  times,
  series,
  stacked = false,
  formatValue,
  formatTick = formatValue,
  totalLabel,
  valueTicks,
  timeTicks,
  formatMoment = formatTime,
  height: HEIGHT = DEFAULT_HEIGHT,
  markers = [],
  pins: showPins = true,
  hover: sharedHover,
  onHover,
  legend = true,
  ariaLabel,
}: Props) {
  const [ref, width] = useWidth<HTMLDivElement>(680);
  const [ownHover, setOwnHover] = useState<number | null>(null);
  const hover = sharedHover === undefined ? ownHover : sharedHover;
  const setHover = onHover ?? setOwnHover;

  const first = times[0];
  const last = times.at(-1);
  if (first === undefined || last === undefined || last === first) {
    return <p className="note">Not enough history yet. This fills in as readings arrive.</p>;
  }

  // tops[s][i] is the upper edge of series s at time i; for lines it is the value itself.
  const tops: (number | null)[][] = [];
  for (const [s, { values }] of series.entries()) {
    tops.push(values.map((value, i) => (stacked ? (tops[s - 1]?.[i] ?? 0) + (value ?? 0) : value)));
  }
  const all = tops.flat().filter((value) => value !== null);
  const ticks = valueTicks ?? niceTicks(Math.min(0, ...all), Math.max(...all));
  const yMin = ticks[0] ?? 0;
  const yMax = ticks.at(-1) ?? 1;

  const MARGIN = { ...SIDES, top: SIDES.top + (markers.length > 0 && showPins ? PIN.row * PIN.rows : 0) };
  const innerWidth = Math.max(width - MARGIN.left - MARGIN.right, 10);
  const innerHeight = HEIGHT - MARGIN.top - MARGIN.bottom;
  const x = (time: number) => MARGIN.left + ((time - first) / (last - first)) * innerWidth;
  const y = (value: number) => MARGIN.top + (1 - (value - yMin) / (yMax - yMin)) * innerHeight;
  const line = (values: (number | null)[]) => {
    let started = false;
    return values
      .map((value, i) => {
        if (value === null) return "";
        const command = started ? "L" : "M";
        started = true;
        return `${command}${x(times[i]!).toFixed(1)},${y(value).toFixed(1)}`;
      })
      .join("");
  };
  const area = (top: (number | null)[], bottom: (number | null)[] | undefined) =>
    `${line(top)}${[...times.keys()]
      .reverse()
      .map((i) => `L${x(times[i]!).toFixed(1)},${y(bottom?.[i] ?? 0).toFixed(1)}`)
      .join("")}Z`;

  const nearest = (clientX: number, left: number) => {
    const time = first + ((clientX - left - MARGIN.left) / innerWidth) * (last - first);
    let best = 0;
    for (const [i, t] of times.entries()) {
      if (Math.abs(t - time) < Math.abs(times[best]! - time)) best = i;
    }
    return best;
  };

  // A pin goes on the lower row when the one before it is too close on the upper row.
  let lastUpper = -Infinity;
  const pins = markers
    .filter((marker) => marker.time >= first && marker.time <= last)
    .map((marker, index) => {
      const at = x(marker.time);
      const lower = at - lastUpper < PIN.radius * 2 + 2;
      if (!lower) lastUpper = at;
      const top = showPins ? SIDES.top + PIN.radius + (lower ? PIN.row : 0) : MARGIN.top - PIN.radius;
      return { ...marker, number: index + 1, at, top };
    });

  const hoverX = hover === null ? 0 : x(times[hover]!);
  const pinsNearHover = hover === null ? [] : pins.filter((pin) => Math.abs(pin.at - hoverX) <= MARKER_REACH);
  // A marker's name is written beside its pin when it fits before the next pin on the top row or the chart's edge.
  const named = pins.filter((pin, index) => {
    if (pin.top !== SIDES.top + PIN.radius) return false;
    const next = pins.slice(index + 1).find((later) => later.top === pin.top);
    const room = (next ? next.at - PIN.radius : width - MARGIN.right) - (pin.at + PIN.radius + 5);
    return room >= pin.label.length * NAME_CHARACTER_PX + 6;
  });
  const total = hover === null ? 0 : series.reduce((sum, s) => sum + (s.values[hover] ?? 0), 0);

  return (
    <div className="chart" ref={ref}>
      {legend && series.length > 1 && (
        <ul className="legend">
          {series.map((s) => (
            <li key={s.key}>
              <span className="swatch" style={{ background: s.color }} />
              {s.label}
            </li>
          ))}
        </ul>
      )}
      <svg
        width={width}
        height={HEIGHT}
        role="img"
        aria-label={ariaLabel}
        onPointerMove={(event) => setHover(nearest(event.clientX, event.currentTarget.getBoundingClientRect().left))}
        onPointerLeave={() => setHover(null)}
      >
        {ticks.map((tick) => (
          <g key={tick}>
            <line className={tick === 0 ? "baseline" : "grid"} x1={MARGIN.left} x2={width - MARGIN.right} y1={y(tick)} y2={y(tick)} />
            <text className="tick" x={MARGIN.left - 8} y={y(tick)} dy="0.32em" textAnchor="end">
              {formatTick(tick)}
            </text>
          </g>
        ))}
        {(
          timeTicks ??
          hourTicks(first, last, width < 480 ? 6 : 3).map((time) => ({ time, label: formatTime(time) }))
        ).map(({ time, label }) => (
          <text
            key={time}
            className="tick"
            x={x(time)}
            y={HEIGHT - 4}
            // A label at the right edge would be cut off if centred on its tick.
            textAnchor={x(time) > width - MARGIN.right - 20 ? "end" : "middle"}
          >
            {label}
          </text>
        ))}

        {pins.map((pin) => (
          <line key={pin.number} className="pin-line" x1={pin.at} x2={pin.at} y1={pin.top + PIN.radius} y2={HEIGHT - MARGIN.bottom} />
        ))}

        {series.map((s, index) =>
          stacked ? (
            <path key={s.key} className="area" d={area(tops[index]!, tops[index - 1])} fill={s.color} />
          ) : (
            <path key={s.key} className="line" d={line(s.values)} stroke={s.color} />
          ),
        )}

        {showPins && pins.map((pin) => (
          <g key={pin.number} className={pinsNearHover.includes(pin) ? "pin near" : "pin"}>
            <title>{pin.label}</title>
            <circle cx={pin.at} cy={pin.top} r={PIN.radius} />
            <text x={pin.at} y={pin.top} dy="0.35em" textAnchor="middle">
              {pin.number}
            </text>
          </g>
        ))}

        {showPins &&
          named.map((pin) => (
            <text key={pin.number} className="pin-name" x={pin.at + PIN.radius + 5} y={pin.top} dy="0.35em">
              {pin.label}
            </text>
          ))}

        {hover !== null && (
          <>
            <line className="crosshair" x1={hoverX} x2={hoverX} y1={MARGIN.top} y2={HEIGHT - MARGIN.bottom} />
            {!stacked &&
              series.map((s) => {
                const value = s.values[hover];
                return value == null ? null : <circle key={s.key} className="marker" cx={hoverX} cy={y(value)} r={4} fill={s.color} />;
              })}
          </>
        )}
      </svg>

      {hover !== null && (
        <div
          className="chart-tooltip"
          style={{ ...(hoverX > width / 2 ? { right: width - hoverX + 12 } : { left: hoverX + 12 }), ...(pins.length > 0 ? { top: MARGIN.top + 28 } : {}) }}
        >
          <div className="chart-tooltip-time">{formatMoment(times[hover]!)}</div>
          {/* Top of the stack first, matching what the eye sees. */}
          {[...series]
            .reverse()
            .filter((s) => (stacked ? (s.values[hover] ?? 0) > 0 : s.values[hover] != null))
            .map((s) => (
              <div key={s.key} className="chart-tooltip-row">
                <span>
                  <span className="swatch" style={{ background: s.color }} />
                  {s.label}
                </span>
                <span className="num">{(s.format ?? formatValue)(s.values[hover] ?? 0)}</span>
              </div>
            ))}
          {pinsNearHover.map((pin) => (
            <div key={pin.number} className="chart-tooltip-event">
              <strong>
                {pin.number}. {pin.label}
              </strong>
              {pin.when && <span className="when"> · {pin.when}</span>}
              {pin.detail && <p>{pin.detail}</p>}
            </div>
          ))}
          {stacked && totalLabel && (
            <div className="chart-tooltip-row chart-tooltip-total">
              <span>{totalLabel}</span>
              <span className="num">{formatValue(total)}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
