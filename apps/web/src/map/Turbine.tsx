const BLADE = "M0,0 L-0.15,-0.3 L0,-1 L0.15,-0.3 Z";

interface Props {
  x: number;
  y: number;
  /** Length of a blade, in map units. */
  size: number;
  /** Seconds per turn, or `null` to stand still. */
  turn: number | null;
  /** Where in its turn to start, 0 to 1, so that neighbours are out of step. */
  phase: number;
  active: boolean;
}

/** A wind farm, drawn as one turbine whose hub sits on the farm's position. */
export function Turbine({ x, y, size, turn, phase, active }: Props) {
  return (
    <g
      className={`turbine${turn === null ? " still" : ""}${active ? " active" : ""}`}
      transform={`translate(${x},${y}) scale(${size})`}
    >
      <line className="mast" x1={0} y1={0} x2={0} y2={1.35} />
      <g
        className="blades"
        style={turn === null ? undefined : { animationDuration: `${turn}s`, animationDelay: `${-phase * turn}s` }}
      >
        {/* Unseen, but it centres the group's box on the hub, which is what the blades turn about. */}
        <circle className="sweep" r={1} />
        {[0, 120, 240].map((angle) => (
          <path key={angle} d={BLADE} transform={`rotate(${angle + 20})`} />
        ))}
      </g>
    </g>
  );
}

/** The same turbine, small and still, for buttons and the key. */
export function TurbineIcon({ still = false, small = false }: { still?: boolean; small?: boolean }) {
  return (
    <svg className={`turbine-icon${still ? " still" : ""}${small ? " small" : ""}`} viewBox="-1.1 -1.1 2.2 2.6" aria-hidden="true">
      <line className="mast" x1={0} y1={0} x2={0} y2={1.35} />
      {[0, 120, 240].map((angle) => (
        <path key={angle} d={BLADE} transform={`rotate(${angle + 20})`} />
      ))}
    </svg>
  );
}

/** Three blades and a mast as one outline, for drawing hundreds at once. */
export const TURBINE_OUTLINE = [
  ...[20, 140, 260].map((angle) => {
    const [sin, cos] = [Math.sin((angle * Math.PI) / 180), Math.cos((angle * Math.PI) / 180)];
    const points = [
      [0, 0],
      [-0.15, -0.3],
      [0, -1],
      [0.15, -0.3],
    ].map(([x, y]) => `${(x! * cos - y! * sin).toFixed(3)},${(x! * sin + y! * cos).toFixed(3)}`);
    return `M${points.join("L")}Z`;
  }),
  "M-0.06,0L0.06,0L0.06,1.35L-0.06,1.35Z",
].join("");
