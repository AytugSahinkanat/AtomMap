// Map zoom (experience spec, task 18.3; Requirement 25.4, 25.6, 25.7): the view, and the tap and
// drag rule on a zoomed map.
import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { FIT, MAX_K, clampZoom, panBy, zoomAt, zoomBetween, zoomedView, type Zoom } from "./zoom";
import { fitView, toScreenX, toScreenY, toWorldX, toWorldY, type View } from "./static-layer";
import { createGestures, TAP_PX } from "./gestures";
import { nearestPoint } from "./hit";

const W = 700;
const H = 340;
// A dense cluster, like Kadıköy's top cluster: 30 points 15 m apart, in a map that is a
// kilometre wide (at 1x that is a few px, closer than the 12 px hit radius).
const cluster = Array.from({ length: 30 }, (_, i) => ({ id: `c${i}`, x: 500 + (i % 6) * 15, y: 600 + Math.floor(i / 6) * 15 }));
const scene = { points: [...cluster, { id: "w", x: 0, y: 0 }, { id: "e", x: 1000, y: 800 }], edges: [] };
const fit = fitView(scene, W, H);

const screenOf = (v: View, p: { x: number; y: number }) => [toScreenX(v, p.x), toScreenY(v, p.y)] as const;

describe("the zoomed view", () => {
  it("FIT is today's fit view, exactly", () => {
    expect(zoomedView(fit, FIT)).toBe(fit);
    expect(zoomedView(fit, { k: 1, tx: 0, ty: 0 })).toEqual(fit);
    expect(clampZoom({ k: 1, tx: -30, ty: 12 }, W, H)).toEqual(FIT); // at 1x there is no pan
  });

  it("zoom around a point keeps that point under the cursor", () => {
    const p = cluster[14];
    const [sx, sy] = screenOf(fit, p);
    const z = zoomAt(FIT, 4, sx, sy, W, H);
    const [nx, ny] = screenOf(zoomedView(fit, z), p);
    expect(nx).toBeCloseTo(sx, 9);
    expect(ny).toBeCloseTo(sy, 9);
  });

  it("stays from 1x to 8x", () => {
    let z: Zoom = FIT;
    for (let i = 0; i < 10; i++) z = zoomAt(z, 2, 100, 100, W, H);
    expect(z.k).toBe(MAX_K);
    for (let i = 0; i < 10; i++) z = zoomAt(z, 0.5, 100, 100, W, H);
    expect(z).toEqual(FIT);
    expect(clampZoom({ k: 0.2, tx: 0, ty: 0 }, W, H).k).toBe(1);
    expect(clampZoom({ k: 99, tx: 0, ty: 0 }, W, H).k).toBe(MAX_K);
  });

  it("the pan is clamped so the map always covers its box", () => {
    const z = zoomAt(FIT, 4, W / 2, H / 2, W, H);
    for (const [dx, dy] of [[1e6, 1e6], [-1e6, -1e6], [1e6, -1e6]]) {
      const q = panBy(z, dx, dy, W, H);
      // The box's corners (0,0) and (W,H) in fit screen space go to k*corner + t: they must stay outside the box.
      expect(q.tx).toBeLessThanOrEqual(0);
      expect(q.ty).toBeLessThanOrEqual(0);
      expect(q.k * W + q.tx).toBeGreaterThanOrEqual(W - 1e-9);
      expect(q.k * H + q.ty).toBeGreaterThanOrEqual(H - 1e-9);
    }
  });

  it("toWorld(toScreen(x)) round trips at any zoom and pan (property)", () => {
    fc.assert(
      fc.property(
        fc.double({ min: 1, max: MAX_K, noNaN: true }),
        fc.double({ min: -1, max: 1, noNaN: true }),
        fc.double({ min: -1, max: 1, noNaN: true }),
        fc.double({ min: -2000, max: 2000, noNaN: true }),
        fc.double({ min: -2000, max: 2000, noNaN: true }),
        (k, a, b, x, y) => {
          const z = clampZoom({ k, tx: a * (k - 1) * W, ty: b * (k - 1) * H }, W, H);
          const v = zoomedView(fit, z);
          expect(toWorldX(v, toScreenX(v, x))).toBeCloseTo(x, 6);
          expect(toWorldY(v, toScreenY(v, y))).toBeCloseTo(y, 6);
          // And the zoom is the screen transform k * screen + t of the fit view.
          expect(toScreenX(v, x)).toBeCloseTo(z.k * toScreenX(fit, x) + z.tx, 6);
          expect(toScreenY(v, y)).toBeCloseTo(z.k * toScreenY(fit, y) + z.ty, 6);
        },
      ),
      { numRuns: 500 },
    );
  });

  it("an animated step never leaves 1x to 8x or the clamp, and ends at the target", () => {
    const to = zoomAt(FIT, 8, 50, 300, W, H);
    for (const t of [0, 0.1, 0.5, 0.9, 1]) {
      const s = zoomBetween(FIT, to, t, W, H);
      expect(clampZoom(s, W, H)).toEqual(s);
    }
    expect(zoomBetween(to, FIT, 1, W, H)).toEqual(FIT);
  });
});

describe("taps and drags on a zoomed map", () => {
  const z = zoomAt(FIT, 8, ...screenOf(fit, cluster[14]), W, H);
  const v = zoomedView(fit, z);
  const xy = scene.points.flatMap((p) => [...screenOf(v, p)]);

  it("at 1x the dense cluster is too tight to pick one point; at 8x it spreads out", () => {
    const fitXY = scene.points.flatMap((p) => [...screenOf(fit, p)]);
    const gap = (q: number[], i: number, j: number) => Math.hypot(q[2 * i] - q[2 * j], q[2 * i + 1] - q[2 * j + 1]);
    expect(gap(fitXY, 14, 15)).toBeLessThan(12); // closer than the 12 px hit radius
    expect(gap(xy, 14, 15)).toBeGreaterThan(12);
  });

  it("a tap still hits the right point, with the 12 px radius", () => {
    for (const i of [0, 7, 14, 29]) {
      const [x, y] = [xy[2 * i], xy[2 * i + 1]];
      if (x < 0 || x > W || y < 0 || y > H) continue; // off screen at this zoom
      const g = createGestures();
      g.down(1, x + 2, y - 2, true);
      g.move(1, x + 3, y - 1); // a small wobble is still a tap
      const a = g.up(1, x + 3, y - 1);
      expect(a.kind).toBe("tap");
      if (a.kind === "tap") expect(nearestPoint(xy, a.x, a.y, 12)).toBe(i);
    }
  });

  it("a drag pans and never taps, also back over the start", () => {
    const g = createGestures();
    const [x, y] = [xy[28], xy[29]];
    g.down(1, x, y, true);
    const pans = [g.move(1, x + 20, y), g.move(1, x + 40, y + 10), g.move(1, x, y)];
    expect(pans.map((p) => p.kind)).toEqual(["pan", "pan", "pan"]);
    expect(pans[0]).toEqual({ kind: "pan", dx: 20, dy: 0 });
    expect(g.up(1, x, y).kind).toBe("none");
  });

  it("at 1x a drag neither pans nor taps (the page scrolls), and a pinch is never a tap", () => {
    const g = createGestures();
    g.down(1, 100, 100, false);
    expect(g.move(1, 100, 100 + TAP_PX + 1).kind).toBe("none");
    expect(g.up(1, 100, 100 + TAP_PX + 1).kind).toBe("none");
    const p = createGestures();
    p.down(1, 100, 100, false);
    p.down(2, 200, 100, false);
    const a = p.move(2, 300, 100);
    expect(a.kind).toBe("pinch");
    if (a.kind === "pinch") expect(a.factor).toBeCloseTo(2, 9);
    expect(p.up(2, 300, 100).kind).toBe("none");
    expect(p.up(1, 100, 100).kind).toBe("none");
  });

  it("a cancelled press (the browser scrolled) is no tap", () => {
    const g = createGestures();
    g.down(1, 50, 50, false);
    g.cancel(1);
    expect(g.up(1, 50, 50).kind).toBe("none");
  });

  it("a click on Your map adds the point at the metres under the cursor in the zoomed view", () => {
    const area = fitView({ points: [], edges: [], bounds: { minX: 0, minY: 0, maxX: 90, maxY: 60 } }, W, H);
    const zz = zoomAt(FIT, 5, 400, 120, W, H);
    const vv = zoomedView(area, zz);
    const x = toWorldX(vv, 400);
    const y = toWorldY(vv, 120);
    // The same metres seen at 1x land where the fit view puts them, and the zoomed view puts them back under the cursor.
    expect(toScreenX(vv, x)).toBeCloseTo(400, 9);
    expect(toScreenY(vv, y)).toBeCloseTo(120, 9);
    expect(toScreenX(area, x)).toBeCloseTo((400 - zz.tx) / zz.k, 9);
  });
});
