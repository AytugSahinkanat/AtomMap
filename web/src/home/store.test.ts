// Home_Store and Path_Strip counts (experience spec, task 23; Requirements 31.2, 31.3, 31.5; Property 13).
import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { HOME_KEY, emptyHome, loadHome, pathCounts, recordExperiment, recordRun, saveHome, type StoreLike } from "./store";
import { CHALLENGE_IDS } from "../code/items";
import { EXPERIMENTS } from "../lab/experiments";
import { MAP_SLUGS, isMapSlug } from "../scenes/router";
import { labTarget } from "../scenes/top-bar";

const LISTED = ["hall", "kadikoy", "your-map", "today", "sf-bus", "nyc-bike"];
const mem = (raw: string | null): StoreLike => ({ getItem: () => raw, setItem: () => {} });
const throwing: StoreLike = {
  getItem: () => {
    throw new Error("blocked");
  },
  setItem: () => {
    throw new Error("full");
  },
};

describe("loadHome and saveHome", () => {
  it("is empty without storage, with a throwing storage and with wrong data", () => {
    for (const s of [null, throwing, mem(null), mem("not json"), mem("[]"), mem('{"v":2}'), mem('{"v":1,"ran":"x","experiments":[],"lastMap":null,"tab":null}')]) {
      expect(loadHome(s)).toEqual(emptyHome());
    }
  });
  it("drops unknown map slugs and experiment ids", () => {
    const raw = JSON.stringify({ v: 1, ran: ["hall", "moon", "hall"], experiments: ["seed", "nope"], lastMap: "moon", tab: "own" });
    expect(loadHome(mem(raw))).toEqual({ v: 1, ran: ["hall"], experiments: ["seed"], lastMap: null, tab: "own" });
  });
  it("round-trips and never throws on save", () => {
    let kept = "";
    const h = recordExperiment(recordRun(emptyHome(), "kadikoy"), "shots");
    saveHome({ getItem: () => kept, setItem: (_k, v) => (kept = v) }, h);
    expect(loadHome(mem(kept))).toEqual(h);
    expect(() => saveHome(throwing, h)).not.toThrow();
    expect(() => saveHome(null, h)).not.toThrow();
    expect(HOME_KEY).toBe("atommap.home.v1");
  });
  it("recordExperiment ignores unknown ids and repeats", () => {
    const h = recordExperiment(emptyHome(), "seed");
    expect(recordExperiment(h, "seed")).toBe(h);
    expect(recordExperiment(h, "nope")).toBe(h);
  });
});

describe("pathCounts", () => {
  it("shows zeros for an empty store, with step 1 next", () => {
    expect(pathCounts(emptyHome(), LISTED, [], true)).toEqual({ maps: [0, 6], experiments: [0, 5], challenges: [0, 3], next: 1 });
  });
  it("counts only listed maps, known experiments and the three challenge ids", () => {
    const h = { ...emptyHome(), ran: ["hall", "sf-bus", "park-trees"], experiments: ["seed", "ghost"] };
    const c = pathCounts(h, ["hall", "kadikoy"], ["ring-of-seven", "ring", "x"], true);
    expect(c.maps).toEqual([1, 2]);
    expect(c.experiments).toEqual([1, 5]);
    expect(c.challenges).toEqual([1, 3]);
  });
  it("has no third card with CODE_AREA off, and no next when all are complete", () => {
    const done = { ...emptyHome(), ran: [...LISTED], experiments: EXPERIMENTS.map((x) => x.id) };
    expect(pathCounts(done, LISTED, [], false)).toEqual({ maps: [6, 6], experiments: [5, 5], challenges: null, next: null });
    expect(pathCounts(done, LISTED, [...CHALLENGE_IDS], true).next).toBeNull();
    expect(pathCounts(done, LISTED, [], true).next).toBe(3);
  });
  it("has three challenges", () => {
    expect(CHALLENGE_IDS).toHaveLength(3);
    expect(EXPERIMENTS).toHaveLength(5);
  });
});

describe("Property 13: the Home_Store never breaks the first page", () => {
  /**
   * **Validates: Requirements 28.3, 31.2, 31.5, 38.1**
   */
  const anyJson = fc.oneof(fc.jsonValue().map((v) => JSON.stringify(v)), fc.string(), fc.constant(null));
  const shaped = fc.record({
    v: fc.constantFrom(1, 2),
    ran: fc.array(fc.oneof(fc.constantFrom(...MAP_SLUGS), fc.string())),
    experiments: fc.array(fc.oneof(fc.constantFrom(...EXPERIMENTS.map((x) => x.id)), fc.string())),
    lastMap: fc.oneof(fc.constant(null), fc.constantFrom(...MAP_SLUGS), fc.string()),
    tab: fc.constantFrom(null, "places", "rules", "own", "x"),
  }).map((v) => JSON.stringify(v));
  it("gives a valid store, counts within their totals and a listed Lab target", () => {
    fc.assert(
      fc.property(
        fc.oneof(anyJson, shaped),
        fc.boolean(),
        fc.array(fc.string()),
        fc.boolean(),
        (raw, isThrowing, solved, codeArea) => {
          const h = loadHome(isThrowing ? throwing : mem(raw));
          expect(h.v).toBe(1);
          expect(h.ran.every(isMapSlug)).toBe(true);
          const c = pathCounts(h, LISTED, solved, codeArea);
          for (const [n, m] of [c.maps, c.experiments, ...(c.challenges ? [c.challenges] : [])]) {
            expect(n).toBeGreaterThanOrEqual(0);
            expect(n).toBeLessThanOrEqual(m);
          }
          expect(c.challenges === null).toBe(!codeArea);
          expect(LISTED).toContain(labTarget(h, (s) => LISTED.includes(s)));
        },
      ),
      { numRuns: 200 },
    );
  });
});
