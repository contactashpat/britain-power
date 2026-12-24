import type { ParliamentLatest } from "@britain-power/api-contract";
import { chamber, formatCount, NO_PARTY_COLOUR, seatingOrder } from "../parliament";

type Seats = NonNullable<ParliamentLatest["seats"]>;

/**
 * One dot per seat in the House of Commons, coloured by party, with the
 * government's wedge on the left. The same numbers are in the key beneath
 * it, so the colours are never the only way to read it.
 */
export function Hemicycle({ seats }: { seats: Seats }) {
  const parties = seatingOrder(seats.parties);
  const layout = chamber(seats.total);
  let next = 0;
  const groups = parties.map((party) => {
    const places = layout.seats.slice(next, next + party.seats);
    next += party.seats;
    return { party, places };
  });

  return (
    <figure className="hemicycle">
      <div className="hemicycle-frame">
        <svg
          viewBox={`0 0 ${layout.width} ${layout.height}`}
          role="img"
          aria-label={`The ${formatCount(seats.total)} seats in the House of Commons by party: ${parties
            .map((party) => `${party.name} ${party.seats}`)
            .join(", ")}`}
        >
          {groups.map(({ party, places }) => (
            <g key={party.id} fill={party.colour ?? NO_PARTY_COLOUR}>
              <title>{`${party.name}: ${party.seats} ${party.seats === 1 ? "seat" : "seats"}`}</title>
              {places.map((seat, index) => (
                <circle key={index} className="seat" cx={seat.x} cy={seat.y} r={layout.dot} />
              ))}
            </g>
          ))}
          <text className="hemicycle-total" x={layout.width / 2} y={layout.height - 30} textAnchor="middle">
            {formatCount(seats.total)}
          </text>
          <text className="hemicycle-caption" x={layout.width / 2} y={layout.height - 14} textAnchor="middle">
            seats
          </text>
        </svg>
      </div>
      <figcaption>
        {parties.map((party) => (
          <span key={party.id} className="key-item">
            <span className="swatch round" style={{ background: party.colour ?? NO_PARTY_COLOUR }} />
            {party.name} <strong>{party.seats}</strong>
          </span>
        ))}
      </figcaption>
    </figure>
  );
}
