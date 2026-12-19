/** One end of a flow diagram: something power comes from, or goes to. */
export interface FlowNode {
  key: string;
  label: string;
  color: string;
  mw: number;
}

export interface PlacedNode extends FlowNode {
  /** Top and height of the node's own bar. */
  y: number;
  height: number;
  /** Top of the slice of the middle bar this node connects to; same height. */
  middleY: number;
}

/** Shares below this are folded into one "smaller" node, so labels have room. */
const SMALL_SHARE = 0.02;
/** Room a label needs, and the space between neighbouring nodes. */
const MIN_SLOT = 16;
const GAP = 4;
/** Height a node needs on average for the big ones to still look big. */
const ROOM_PER_NODE = 30;

/** Keep the big nodes, largest first, and add the rest up into one. */
export function foldSmall(nodes: FlowNode[], smaller: Omit<FlowNode, "mw">): FlowNode[] {
  const total = nodes.reduce((sum, node) => sum + node.mw, 0);
  const sorted = nodes.filter((node) => node.mw > 0).sort((a, b) => b.mw - a.mw);
  const big = sorted.filter((node) => node.mw / total >= SMALL_SHARE && node.key !== smaller.key);
  const rest = sorted.filter((node) => !big.includes(node));
  // One small node is clearer under its own name than as "smaller sources".
  if (rest.length === 1) return [...big, rest[0]!];
  const restMw = rest.reduce((sum, node) => sum + node.mw, 0);
  return restMw > 0 ? [...big, { ...smaller, mw: restMw }] : big;
}

/**
 * When there is not the height for every node, add the smallest ones into
 * the "smaller" node (which is kept last) until what is left fits.
 */
export function capNodes(nodes: FlowNode[], height: number, smaller: Omit<FlowNode, "mw">): FlowNode[] {
  const max = Math.max(Math.floor(height / ROOM_PER_NODE), 3);
  if (nodes.length <= max) return nodes;
  const named = nodes.filter((node) => node.key !== smaller.key).sort((a, b) => b.mw - a.mw);
  const kept = named.slice(0, max - 1);
  const folded = nodes.reduce((sum, node) => sum + node.mw, 0) - kept.reduce((sum, node) => sum + node.mw, 0);
  return [...kept, { ...smaller, mw: folded }];
}

const stackedHeight = (nodes: FlowNode[], scale: number) =>
  nodes.reduce((sum, node) => sum + Math.max(node.mw * scale, MIN_SLOT), 0) + GAP * (nodes.length - 1);

/**
 * Lay both sides out in `height` pixels. One scale (pixels per megawatt) is
 * shared, so a ribbon is as thick as the power it carries on both sides and
 * the middle bar is exactly as tall as everything flowing through it. The
 * scale is the largest at which the taller side, with its label room, fits.
 */
export function layoutFlow(sources: FlowNode[], uses: FlowNode[], height: number) {
  const total = sources.reduce((sum, node) => sum + node.mw, 0);
  let low = 0;
  let high = total > 0 ? height / total : 0;
  for (let i = 0; i < 40; i++) {
    const scale = (low + high) / 2;
    if (Math.max(stackedHeight(sources, scale), stackedHeight(uses, scale)) <= height) low = scale;
    else high = scale;
  }
  const scale = low;
  const middleHeight = total * scale;
  const middleTop = (height - middleHeight) / 2;

  const place = (nodes: FlowNode[]): PlacedNode[] => {
    let slotTop = (height - stackedHeight(nodes, scale)) / 2;
    let middleY = middleTop;
    return nodes.map((node) => {
      const nodeHeight = Math.max(node.mw * scale, 1);
      const slot = Math.max(nodeHeight, MIN_SLOT);
      const placed = { ...node, y: slotTop + (slot - nodeHeight) / 2, height: nodeHeight, middleY };
      slotTop += slot + GAP;
      middleY += node.mw * scale;
      return placed;
    });
  };
  return { sources: place(sources), uses: place(uses), middle: { y: middleTop, height: middleHeight }, total };
}
