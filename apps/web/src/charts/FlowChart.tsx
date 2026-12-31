import { formatGw, formatPercent } from "../format";
import { capNodes, layoutFlow, type FlowNode, type PlacedNode } from "./flow";
import { useSize } from "./useWidth";

interface Props {
  /** Where the power comes from, top to bottom. */
  sources: FlowNode[];
  /** Where it goes, top to bottom. Must add up to the same total as `sources`. */
  uses: FlowNode[];
  middleLabel: string;
  /** The node that small sources are added into when the diagram is short of height. */
  smaller: Omit<FlowNode, "mw">;
  ariaLabel: string;
}

/** Shorter than this and the labels collide. */
const MIN_HEIGHT = 260;
const TOP = 24;
const BAR = 12;
/** How wide a letter is on average, as a share of the font size. Generous, so a label is never cut. */
const CHARACTER_WIDTH = 0.56;

/**
 * Power flowing from its sources, through the grid, to where it is used.
 * Every ribbon is as thick as the power it carries. Each node is labelled
 * with its share, so nothing depends on telling the colours apart.
 */
export function FlowChart({ sources, uses, middleLabel, smaller, ariaLabel }: Props) {
  // The diagram takes the height its card has to give.
  const [ref, size] = useSize<HTMLDivElement>({ width: 680, height: 380 });
  const width = size.width;
  const HEIGHT = Math.max(size.height, MIN_HEIGHT);
  const narrow = width < 520;
  // Room for the labels on each side.
  const tight = width < 400;
  // The labels' own length decides it on a small screen, where the usual room would cut a long one short.
  const fontSize = tight ? 11 : narrow ? 12 : 13;
  const roomFor = (nodes: FlowNode[]) => Math.ceil(Math.max(0, ...nodes.map((node) => `${node.label} 00%`.length)) * fontSize * CHARACTER_WIDTH) + 10;
  const leftBar = Math.max(tight ? 122 : narrow ? 136 : 190, roomFor(sources));
  const rightBar = width - Math.max(tight ? 116 : narrow ? 148 : 190, roomFor(uses)) - BAR;
  const middleBar = (leftBar + rightBar) / 2;

  const room = HEIGHT - TOP - 4;
  const layout = layoutFlow(capNodes(sources, room, smaller), uses, room);
  const share = (node: FlowNode) => `${formatPercent(node.mw / layout.total)}%`;

  /** A ribbon between a node's bar and its slice of the middle bar. */
  const ribbon = (node: PlacedNode, nodeX: number, middleX: number) => {
    const bend = (nodeX + middleX) / 2;
    const [n0, n1] = [TOP + node.y, TOP + node.y + node.height];
    const [m0, m1] = [TOP + node.middleY, TOP + node.middleY + node.height];
    return `M${nodeX},${n0}C${bend},${n0} ${bend},${m0} ${middleX},${m0}L${middleX},${m1}C${bend},${m1} ${bend},${n1} ${nodeX},${n1}Z`;
  };

  if (layout.total <= 0) return null;
  return (
    <div className={`chart flowchart${narrow ? " narrow" : ""}${tight ? " tight" : ""}`} ref={ref}>
      <svg width={width} height={HEIGHT} role="img" aria-label={ariaLabel}>
        {layout.sources.map((node) => (
          <g key={node.key} className="flowchart-node">
            <path className="ribbon" d={ribbon(node, leftBar + BAR, middleBar)} fill={node.color}>
              <title>{`${node.label}: ${formatGw(node.mw)} GW`}</title>
            </path>
            <rect x={leftBar} y={TOP + node.y} width={BAR} height={node.height} rx={2} fill={node.color} />
            <text x={leftBar - 8} y={TOP + node.y + node.height / 2} dy="0.35em" textAnchor="end">
              {node.label} <tspan className="amount">{share(node)}</tspan>
            </text>
          </g>
        ))}
        {layout.uses.map((node) => (
          <g key={node.key} className="flowchart-node">
            <path className="ribbon" d={ribbon(node, rightBar, middleBar + BAR)} fill={node.color}>
              <title>{`${node.label}: ${formatGw(node.mw)} GW`}</title>
            </path>
            <rect x={rightBar} y={TOP + node.y} width={BAR} height={node.height} rx={2} fill={node.color} />
            <text x={rightBar + BAR + 8} y={TOP + node.y + node.height / 2} dy="0.35em">
              {node.label} <tspan className="amount">{share(node)}</tspan>
            </text>
          </g>
        ))}
        <rect className="flow-middle" x={middleBar} y={TOP + layout.middle.y} width={BAR} height={layout.middle.height} rx={2} />
        <text className="flow-title" x={middleBar + BAR / 2} y={TOP + layout.middle.y - 8} textAnchor="middle">
          {middleLabel}
        </text>
      </svg>
    </div>
  );
}
