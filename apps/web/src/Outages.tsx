import type { Outages as OutagesData } from "@britain-power/api-contract";
import { useState } from "react";
import { formatMw, formatTime, formatWhen } from "./format";

const ROWS_TO_START = 8;

/**
 * Power cuts open right now, biggest first. Only some network operators are
 * covered, and the section says which, so an empty table is never read as
 * "no power cuts in Britain".
 */
export function Outages({ outages, asOf }: { outages: OutagesData; asOf: string }) {
  const [showAll, setShowAll] = useState(false);
  const current = outages.operators.filter((operator) => operator.current);
  const quiet = outages.operators.filter((operator) => !operator.current);
  const cuts = outages.outages;
  const rows = showAll ? cuts : cuts.slice(0, ROWS_TO_START);
  const customers = cuts.reduce((sum, cut) => sum + cut.customers, 0);
  const coverage = outages.operators.map((operator) => `${operator.name} (${operator.area})`).join(", ");

  return (
    <section>
      <div className="section-head">
        <h2>Power cuts right now</h2>
        {current.length > 0 && (
          <p className="headline-figure">
            <strong>{formatMw(customers)}</strong> homes and businesses without power, in {cuts.length} cut
            {cuts.length === 1 ? "" : "s"}
          </p>
        )}
      </div>
      {quiet.map((operator) => (
        <p key={operator.id} className="note">
          {operator.name} {operator.observedAt
            ? `hasn't updated its list since ${formatWhen(operator.observedAt, asOf)}, so its cuts aren't shown.`
            : "hasn't reported yet."}
        </p>
      ))}
      {current.length > 0 && cuts.length === 0 && <p className="note">No power cuts are open in the areas covered.</p>}
      {cuts.length > 0 && (
        <>
          <table className="cuts">
            <thead>
              <tr>
                <th scope="col">Area</th>
                <th scope="col">Type</th>
                <th scope="col" className="num">Without power</th>
                <th scope="col" className="when">Since</th>
                <th scope="col" className="when">Expected back</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((cut) => (
                <tr key={`${cut.operator}:${cut.id}`}>
                  <th scope="row">{cut.area ?? "Not given"}</th>
                  <td>
                    <span className={`swatch cut ${cut.kind}`} />
                    {cut.kind === "planned" ? "Planned work" : "Unplanned"}
                  </td>
                  <td className="num">{formatMw(cut.customers)}</td>
                  <td className="when">{cut.startedAt ? formatWhen(cut.startedAt, asOf) : "Not given"}</td>
                  <td className="when">
                    {cut.estimatedRestoreAt ? formatWhen(cut.estimatedRestoreAt, asOf) : "No estimate yet"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {cuts.length > ROWS_TO_START && (
            <button type="button" className="more" onClick={() => setShowAll(!showAll)}>
              {showAll ? `Show the biggest ${ROWS_TO_START}` : `Show all ${cuts.length}`}
            </button>
          )}
        </>
      )}
      <p className="note">
        Covers {coverage} only; the rest of Britain isn't included yet. Areas are postcode districts.
        {current[0]?.observedAt && ` List as of ${formatTime(current[0].observedAt)}.`} Contains data from UK Power
        Networks, licensed CC BY 4.0.
      </p>
    </section>
  );
}
