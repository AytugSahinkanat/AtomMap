// The Map_Opening plan, when it plays and how a skip is swallowed (experience spec, Requirement 35).
import { describe, expect, it } from "vitest";
import * as fc from "fast-check";
import {
  BG_END_S,
  CLICK_WINDOW_MS,
  EDGE_END_S,
  EDGE_START_S,
  OPENING_END_S,
  RING_S,
  backgroundFull,
  backgroundRadius,
  createSkipMachine,
  dotAlpha,
  edgeAlpha,
  fillFrame,
  makeFrame,
  makePlan,
  openingDone,
  p95,
  recordsFrames,
  ringAt,
  shouldPlayOpening,
} from "./opening";
import { MAP_SLUGS, type MapSlug } from "../scenes/router";

const pts = fc.array(fc.tuple(fc.integer({ min: 0, max: 900 }), fc.integer({ min: 0, max: 600 })), { minLength: 1, maxLength: 60 });
const flat = (a: readonly (readonly [number, number])[]): number[] => a.flatMap(([x, y]) => [x, y]);

describe("the plan", () => {
  it("the circle grows from 0 to dmax over 0.7 s, ease-out, and is then dropped", () => {
    const plan = makePlan([0, 0, 100, 0], [], 50, 0);
    expect(plan.dmax).toBe(50);
    expect(backgroundRadius(plan, 0)).toBe(0);
    expect(backgroundRadius(plan, BG_END_S)).toBeCloseTo(50, 9);
    // ease-out: more than half the way at half the time
    expect(backgroundRadius(plan, BG_END_S / 2)).toBeGreaterThan(25);
    expect(backgroundFull(0.69)).toBe(false);
    expect(backgroundFull(0.7)).toBe(true);
  });
  it("dmax counts the street and wall midpoints too", () => {
    expect(makePlan([50, 0], [250, 0], 50, 0).dmax).toBe(200);
  });
  it("a Point starts at 0.6 + 0.5 d / dmax", () => {
    const plan = makePlan([50, 0, 150, 0, 100, 0], [200, 0], 100, 0);
    expect(Array.from(plan.starts)).toEqual([0.85, 0.85, 0.6]);
  });
  it("a map with one Point in the centre has dmax 0 and starts at 0.6", () => {
    const plan = makePlan([5, 5], [], 5, 5);
    expect(plan.dmax).toBe(0);
    expect(plan.starts[0]).toBe(0.6);
  });
  it("timings are monotone: later Points start later, nothing fades backwards", () => {
    fc.assert(
      fc.property(pts, fc.array(fc.double({ min: 0, max: 2, noNaN: true }), { minLength: 2, maxLength: 12 }), (a, ts) => {
        const plan = makePlan(flat(a), [], 450, 300);
        const order = [...plan.starts.keys()].sort((i, j) => Math.hypot(a[i][0] - 450, a[i][1] - 300) - Math.hypot(a[j][0] - 450, a[j][1] - 300));
        for (let k = 1; k < order.length; k++) expect(plan.starts[order[k]]).toBeGreaterThanOrEqual(plan.starts[order[k - 1]]);
        const sorted = [...ts].sort((x, y) => x - y);
        for (let k = 1; k < sorted.length; k++) {
          expect(backgroundRadius(plan, sorted[k])).toBeGreaterThanOrEqual(backgroundRadius(plan, sorted[k - 1]));
          expect(edgeAlpha(sorted[k])).toBeGreaterThanOrEqual(edgeAlpha(sorted[k - 1]));
          for (let i = 0; i < plan.starts.length; i++) expect(dotAlpha(plan, i, sorted[k])).toBeGreaterThanOrEqual(dotAlpha(plan, i, sorted[k - 1]));
        }
      }),
    );
  });
  it("every start lies in 0.6 to 1.1 s and every ring ends by 1.7 s", () => {
    fc.assert(
      fc.property(pts, (a) => {
        const plan = makePlan(flat(a), [], 450, 300);
        for (const s of plan.starts) {
          expect(s).toBeGreaterThanOrEqual(0.6);
          expect(s).toBeLessThanOrEqual(1.1 + 1e-9);
          expect(s + RING_S).toBeLessThanOrEqual(OPENING_END_S + 1e-9);
        }
      }),
    );
  });
  it("the last ring ends at 1.7 s: the farthest Point starts at 1.1 s", () => {
    const plan = makePlan([0, 0, 100, 0, 200, 0], [150, 0], 100, 0);
    const last = Math.max(...plan.starts);
    expect(last + RING_S).toBeCloseTo(OPENING_END_S, 9);
    expect(ringAt(plan, 0, last + RING_S)).toBeNull();
    expect(ringAt(plan, 0, last + RING_S - 0.01)).not.toBeNull();
  });
  it("a ring grows from 4 to 14 px and fades from 0.6 to 0", () => {
    const plan = makePlan([0, 0], [], 0, 0);
    const s = plan.starts[0];
    const a = ringAt(plan, 0, s)!;
    expect(a.r).toBe(4);
    expect(a.a).toBeCloseTo(0.6, 9);
    const b = ringAt(plan, 0, s + RING_S - 1e-6)!;
    expect(b.r).toBeCloseTo(14, 3);
    expect(b.a).toBeLessThan(1e-5);
    expect(ringAt(plan, 0, s - 0.001)).toBeNull();
  });
  it("the dot fades in over 0.2 s and the edges over 1.25 to 1.65 s", () => {
    const plan = makePlan([0, 0], [], 0, 0);
    expect(dotAlpha(plan, 0, 0.5)).toBe(0);
    expect(dotAlpha(plan, 0, 0.7)).toBeCloseTo(0.5, 9);
    expect(dotAlpha(plan, 0, 0.8)).toBe(1);
    expect(edgeAlpha(EDGE_START_S)).toBe(0);
    expect(edgeAlpha(EDGE_END_S)).toBe(1);
    expect(edgeAlpha(1.45)).toBeCloseTo(0.5, 9);
  });
  it("at the end the state is the normal draw: dots at full alpha, no rings, edges at 1, no circle", () => {
    fc.assert(
      fc.property(pts, (a) => {
        const plan = makePlan(flat(a), [], 450, 300);
        const f = makeFrame(a.length);
        fillFrame(plan, OPENING_END_S, f);
        expect(Array.from(f.alpha)).toEqual(a.map(() => 1));
        expect(Array.from(f.ringA)).toEqual(a.map(() => 0));
        expect(edgeAlpha(OPENING_END_S)).toBe(1);
        expect(backgroundFull(OPENING_END_S)).toBe(true);
        expect(openingDone(OPENING_END_S)).toBe(true);
        expect(openingDone(OPENING_END_S - 0.01)).toBe(false);
      }),
    );
  });
  it("at the start nothing of the Points is drawn", () => {
    const plan = makePlan([0, 0, 10, 10], [], 5, 5);
    const f = makeFrame(2);
    fillFrame(plan, 0, f);
    expect(Array.from(f.alpha)).toEqual([0, 0]);
    expect(Array.from(f.ringA)).toEqual([0, 0]);
  });
});

describe("when it plays", () => {
  it("a card or the switcher plays once per map", () => {
    for (const source of ["card", "switcher"] as const) {
      const opened = new Set<MapSlug>();
      expect(shouldPlayOpening(opened, "kadikoy", source, false)).toBe(true);
      expect(shouldPlayOpening(opened, "kadikoy", source, false)).toBe(false);
      expect(shouldPlayOpening(opened, "hall", source, false)).toBe(true);
    }
  });
  it("an address never plays, and adds the slug", () => {
    const opened = new Set<MapSlug>();
    expect(shouldPlayOpening(opened, "kadikoy", "address", false)).toBe(false);
    expect(opened.has("kadikoy")).toBe(true);
    // a later card does not play either: the map was opened in this visit
    expect(shouldPlayOpening(opened, "kadikoy", "card", false)).toBe(false);
  });
  it("reduced motion never plays", () => {
    const opened = new Set<MapSlug>();
    expect(shouldPlayOpening(opened, "kadikoy", "card", true)).toBe(false);
    expect(shouldPlayOpening(opened, "hall", "switcher", true)).toBe(false);
  });
  it("only the first opening of a map can play, whatever the sequence", () => {
    fc.assert(
      fc.property(
        fc.array(fc.tuple(fc.constantFrom<MapSlug>(...MAP_SLUGS), fc.constantFrom("card", "switcher", "address" as const), fc.boolean()), { maxLength: 30 }),
        (steps) => {
          const opened = new Set<MapSlug>();
          const seen = new Set<MapSlug>();
          for (const [slug, source, reduced] of steps) {
            const played = shouldPlayOpening(opened, slug, source as never, reduced);
            if (played) {
              expect(seen.has(slug)).toBe(false);
              expect(source).not.toBe("address");
              expect(reduced).toBe(false);
            }
            seen.add(slug);
          }
        },
      ),
    );
  });
});

describe("skip", () => {
  it("a press skips, and its pointerup and click are swallowed", () => {
    const m = createSkipMachine();
    m.start();
    expect(m.pointerDown(1, 100)).toBe("skip");
    expect(m.playing).toBe(false);
    expect(m.pointerUp(1, 150)).toBe("swallow");
    expect(m.click(160)).toBe("swallow");
    // only one click belongs to the press
    expect(m.click(170)).toBe("pass");
  });
  it("a later press is a normal press", () => {
    const m = createSkipMachine();
    m.start();
    m.pointerDown(1, 0);
    m.pointerUp(1, 10);
    m.click(11);
    expect(m.pointerDown(2, 5000)).toBe("pass");
    expect(m.pointerUp(2, 5050)).toBe("pass");
    expect(m.click(5051)).toBe("pass");
  });
  it("a click that comes too late is not swallowed", () => {
    const m = createSkipMachine();
    m.start();
    m.pointerDown(1, 0);
    m.pointerUp(1, 10);
    expect(m.click(10 + CLICK_WINDOW_MS + 1)).toBe("pass");
  });
  it("a press with no pointerup yet keeps its click for later, and a new press clears it", () => {
    const m = createSkipMachine();
    m.start();
    m.pointerDown(1, 0);
    expect(m.pointerDown(2, 20)).toBe("pass");
    expect(m.click(30)).toBe("pass");
  });
  it("a key skips and is not swallowed afterwards; Tab and Shift do not skip", () => {
    const m = createSkipMachine();
    m.start();
    expect(m.key("Tab")).toBe("pass");
    expect(m.key("Shift")).toBe("pass");
    expect(m.playing).toBe(true);
    expect(m.key("Enter")).toBe("skip");
    expect(m.playing).toBe(false);
    expect(m.key("Enter")).toBe("pass");
    expect(m.click(1)).toBe("pass");
  });
  it("a wheel or pinch skips and swallows nothing", () => {
    const m = createSkipMachine();
    m.start();
    expect(m.gesture()).toBe("skip");
    expect(m.click(1)).toBe("pass");
    expect(m.gesture()).toBe("pass");
  });
  it("when no Map_Opening plays nothing is skipped or swallowed", () => {
    const m = createSkipMachine();
    expect(m.pointerDown(1, 0)).toBe("pass");
    expect(m.pointerUp(1, 1)).toBe("pass");
    expect(m.click(2)).toBe("pass");
    expect(m.key("a")).toBe("pass");
    m.start();
    m.stop();
    expect(m.pointerDown(1, 3)).toBe("pass");
  });
  it("no key skips except Tab and Shift", () => {
    fc.assert(
      fc.property(fc.string({ minLength: 1, maxLength: 12 }), (k) => {
        const m = createSkipMachine();
        m.start();
        expect(m.key(k)).toBe(k === "Tab" || k === "Shift" ? "pass" : "skip");
      }),
    );
  });
});

describe("the frame-time hook", () => {
  it("is on with ?openingFrames or the global flag, else off", () => {
    expect(recordsFrames("?openingFrames", undefined)).toBe(true);
    expect(recordsFrames("?a=1&openingFrames=1", undefined)).toBe(true);
    expect(recordsFrames("", true)).toBe(true);
    expect(recordsFrames("?x=1", undefined)).toBe(false);
    expect(recordsFrames("?notopeningFrames", false)).toBe(false);
  });
  it("p95 by nearest rank", () => {
    expect(p95([])).toBe(0);
    expect(p95([5])).toBe(5);
    const xs = Array.from({ length: 100 }, (_, i) => i + 1);
    expect(p95(xs)).toBe(95);
  });
});
