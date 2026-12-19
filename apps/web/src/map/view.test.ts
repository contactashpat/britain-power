import { describe, expect, it } from "vitest";
import { clampView, MAX_ZOOM, viewAround } from "./view";

describe("clampView", () => {
  it("shows the whole map at zoom 1, wherever it is asked to centre", () => {
    expect(clampView({ zoom: 1, x: 0, y: 900 }, 720, 600)).toEqual({ zoom: 1, x: 360, y: 300 });
  });

  it("keeps the window inside the map and the zoom in range", () => {
    expect(clampView({ zoom: 4, x: 0, y: 0 }, 720, 600)).toEqual({ zoom: 4, x: 90, y: 75 });
    expect(clampView({ zoom: 99, x: 360, y: 300 }, 720, 600).zoom).toBe(MAX_ZOOM);
  });
});

describe("viewAround", () => {
  it("fits a cluster of points with a margin", () => {
    const view = viewAround([[400, 400], [460, 430]], 720, 600)!;
    expect(view.x).toBe(430);
    expect(view.y).toBe(415);
    expect(720 / view.zoom).toBeGreaterThan(60);
    expect(720 / view.zoom).toBeLessThan(120);
  });

  it("copes with one point and with none", () => {
    expect(viewAround([[400, 400]], 720, 600)?.zoom).toBe(MAX_ZOOM);
    expect(viewAround([], 720, 600)).toBeNull();
  });
});
