import { describe, expect, it } from "vitest";
import { capNodes, foldSmall, layoutFlow, type FlowNode } from "./flow";

const node = (key: string, mw: number): FlowNode => ({ key, label: key, color: "#fff", mw });
const smaller = { key: "smaller", label: "Smaller sources", color: "#888" };

describe("foldSmall", () => {
  it("keeps big nodes largest first and adds the small ones together", () => {
    const folded = foldSmall([node("a", 10), node("wind", 600), node("b", 5), node("gas", 385)], smaller);
    expect(folded.map((n) => [n.key, n.mw])).toEqual([
      ["wind", 600],
      ["gas", 385],
      ["smaller", 15],
    ]);
  });

  it("leaves a lone small node under its own name and drops empty ones", () => {
    const folded = foldSmall([node("wind", 990), node("hydro", 10), node("coal", 0)], smaller);
    expect(folded.map((n) => n.key)).toEqual(["wind", "hydro"]);
  });
});

describe("layoutFlow", () => {
  const sources = [node("wind", 600), node("gas", 380), node("hydro", 20)];
  const uses = [node("used", 950), node("export", 50)];
  const layout = layoutFlow(sources, uses, 300);

  it("fits both sides in the height given", () => {
    for (const side of [layout.sources, layout.uses]) {
      expect(side[0]!.y).toBeGreaterThanOrEqual(0);
      const last = side.at(-1)!;
      expect(last.y + last.height).toBeLessThanOrEqual(300);
    }
  });

  it("makes the middle bar exactly as tall as everything flowing through it", () => {
    const thickness = (side: typeof layout.sources) => side.reduce((sum, n) => sum + n.height, 0);
    expect(thickness(layout.sources)).toBeCloseTo(layout.middle.height, 5);
    const lastUse = layout.uses.at(-1)!;
    expect(lastUse.middleY + lastUse.height).toBeCloseTo(layout.middle.y + layout.middle.height, 5);
  });

  it("draws each node in proportion to its power", () => {
    const [wind, gas] = layout.sources;
    expect(wind!.height / gas!.height).toBeCloseTo(600 / 380, 5);
  });
});

describe("capNodes", () => {
  const nodes = [node("a", 50), node("b", 30), node("c", 10), node("d", 6), node("smaller", 4)];

  it("leaves the nodes alone when there is room", () => {
    expect(capNodes(nodes, 400, smaller)).toBe(nodes);
  });

  it("adds the smallest into the smaller node, keeping the total", () => {
    const capped = capNodes(nodes, 90, smaller);
    expect(capped.map((n) => [n.key, n.mw])).toEqual([
      ["a", 50],
      ["b", 30],
      ["smaller", 20],
    ]);
  });
});
