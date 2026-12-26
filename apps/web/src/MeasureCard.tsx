import type { ReactNode } from "react";
import { About } from "./About";
import { niceTicks, yearTicks } from "./charts/scale";
import { TimeChart } from "./charts/TimeChart";

const LINE_COLOUR = "#338ced";

interface Props {
  label: string;
  /** One line under the heading: what the number is. */
  meaning: string;
  /** The newest figure, and the stretch of time it covers. */
  figure: string;
  period: string;
  /** How the figure compares with earlier ones. */
  note: ReactNode;
  /** Oldest first. */
  history: { period: string; value: number }[];
  formatValue: (value: number) => string;
  formatTick: (value: number) => string;
  formatPeriod: (period: string) => string;
  /** Start the chart's scale at zero. */
  fromZero: boolean;
  /** Something under the chart, such as a link to more. */
  footer?: ReactNode;
  /** The longer explanation, folded away. */
  children: ReactNode;
}

const time = (period: string) => Date.parse(`${period}T00:00:00Z`);

/** One slowly-moving measure: its newest figure, how that compares, and its history as a line. */
export function MeasureCard({ label, meaning, figure, period, note, history, formatValue, formatTick, formatPeriod, fromZero, footer, children }: Props) {
  const values = history.map((point) => point.value);
  const times = history.map((point) => time(point.period));
  return (
    <section className="card measure">
      <h2>{label}</h2>
      <p className="meaning">{meaning}</p>
      <p className="figure">
        {figure}
        <span className="unit">{period}</span>
      </p>
      <p className="note">{note}</p>
      {history.length > 1 && (
        <TimeChart
          times={times}
          series={[{ key: label, label, color: LINE_COLOUR, values }]}
          formatValue={formatValue}
          formatTick={formatTick}
          formatMoment={(moment) => formatPeriod(new Date(moment).toISOString().slice(0, 10))}
          valueTicks={fromZero ? undefined : niceTicks(Math.min(...values), Math.max(...values))}
          timeTicks={yearTicks(times[0]!, times.at(-1)!)}
          height={170}
          legend={false}
          ariaLabel={`Line chart of ${label.toLowerCase()} from ${formatPeriod(history[0]!.period)} to ${formatPeriod(history.at(-1)!.period)}`}
        />
      )}
      {footer}
      <About>
        {children}
        {fromZero ? "" : " The chart's scale does not start at zero, so small moves look bigger than they are."}
      </About>
    </section>
  );
}
