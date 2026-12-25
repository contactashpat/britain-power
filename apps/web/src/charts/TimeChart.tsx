import { useState } from "react";
import { formatTime } from "../format";
import { hourTicks, niceTicks } from "./scale";
import { useWidth } from "./useWidth";

export interface Series {
  key: string;
  label: string;
  color: string;
  /** One value per entry in `times`. */
  values: number[];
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
  /** Leave the legend out where the series are named beside the chart already. */
  legend?: boolean;
  ariaLabel: string;
}

const DEFAULT_HEIGHT = 220;
const MARGIN = { top: 8, right: 8, bottom: 22, left: 44 };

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
  legend = true,
  ariaLabel,
}: Props) {
  const [ref, width] = useWidth<HTMLDivElement>(680);
  const [hover, setHover] = useState<number | null>(null);

  const first = times[0];
  const last = times.at(-1);
  if (first === undefined || last === undefined || last === first) {
    return <p className="note">Not enough history yet. This fills in as readings arrive.</p>;
  }

  // tops[s][i] is the upper edge of series s at time i; for lines it is the value itself.
  const tops: number[][] = [];
  for (const [s, { values }] of series.entries()) {
    tops.push(values.map((value, i) => (stacked ? (tops[s - 1]?.[i] ?? 0) + value : value)));
  }
  const all = tops.flat();
  const ticks = valueTicks ?? niceTicks(Math.min(0, ...all), Math.max(...all));
  const yMin = ticks[0] ?? 0;
  const yMax = ticks.at(-1) ?? 1;

  const innerWidth = Math.max(width - MARGIN.left - MARGIN.right, 10);
  const innerHeight = HEIGHT - MARGIN.top - MARGIN.bottom;
  const x = (time: number) => MARGIN.left + ((time - first) / (last - first)) * innerWidth;
  const y = (value: number) => MARGIN.top + (1 - (value - yMin) / (yMax - yMin)) * innerHeight;
  const line = (values: number[]) =>
    values.map((value, i) => `${i ? "L" : "M"}${x(times[i]!).toFixed(1)},${y(value).toFixed(1)}`).join("");
  const area = (top: number[], bottom: number[] | undefined) =>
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

  const hoverX = hover === null ? 0 : x(times[hover]!);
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

        {series.map((s, index) =>
          stacked ? (
            <path key={s.key} className="area" d={area(tops[index]!, tops[index - 1])} fill={s.color} />
          ) : (
            <path key={s.key} className="line" d={line(s.values)} stroke={s.color} />
          ),
        )}

        {hover !== null && (
          <>
            <line className="crosshair" x1={hoverX} x2={hoverX} y1={MARGIN.top} y2={HEIGHT - MARGIN.bottom} />
            {!stacked &&
              series.map((s) => (
                <circle key={s.key} className="marker" cx={hoverX} cy={y(s.values[hover] ?? 0)} r={4} fill={s.color} />
              ))}
          </>
        )}
      </svg>

      {hover !== null && (
        <div
          className="chart-tooltip"
          style={hoverX > width / 2 ? { right: width - hoverX + 12 } : { left: hoverX + 12 }}
        >
          <div className="chart-tooltip-time">{formatMoment(times[hover]!)}</div>
          {/* Top of the stack first, matching what the eye sees. */}
          {[...series]
            .reverse()
            .filter((s) => !stacked || (s.values[hover] ?? 0) > 0)
            .map((s) => (
              <div key={s.key} className="chart-tooltip-row">
                <span>
                  <span className="swatch" style={{ background: s.color }} />
                  {s.label}
                </span>
                <span className="num">{formatValue(s.values[hover] ?? 0)}</span>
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
