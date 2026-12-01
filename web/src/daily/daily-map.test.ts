// Daily_Map (experience spec, Property 6 and task 10.3; Requirements 11.3, 11.4, 11.7, 22.4).
import { describe, expect, it } from "vitest";
import fc from "fast-check";
import {
  DAILY_AREA_M,
  DAILY_R_M,
  FALLBACK_CLUSTER,
  repairKinds,
  type SmallKind,
  adjacencyMasks,
  buildDailyMap,
  clusterOk,
  placedFallback,
  reachableCounts,
  type DailyMap,
} from "./daily-map";
import { dailySeed } from "../run-number";
import { POINT_LIMIT } from "../settings";

/** Neighbour sets of the map's edges. */
function neighbours(m: DailyMap): Map<string, Set<string>> {
  const nb = new Map(m.points.map((p) => [p.id, new Set<string>()]));
  for (const [a, b] of m.edges) {
    nb.get(a)!.add(b);
    nb.get(b)!.add(a);
  }
  return nb;
}

/** A Point is simplicial when its neighbours (inside `ids`) are all joined. */
function simplicial(id: string, ids: Set<string>, nb: Map<string, Set<string>>): boolean {
  const ns = [...nb.get(id)!].filter((x) => ids.has(x));
  return ns.every((a, i) => ns.slice(i + 1).every((b) => nb.get(a)!.has(b)));
}

function edgeCount(ids: Set<string>, nb: Map<string, Set<string>>): number {
  let e = 0;
  for (const id of ids) for (const x of nb.get(id)!) if (ids.has(x)) e++;
  return e / 2;
}

function isConnected(ids: string[], nb: Map<string, Set<string>>): boolean {
  const set = new Set(ids);
  const seen = new Set([ids[0]]);
  const todo = [ids[0]];
  while (todo.length) for (const x of nb.get(todo.pop()!)!) if (set.has(x) && !seen.has(x)) { seen.add(x); todo.push(x); }
  return seen.size === ids.length;
}

/** Every rule of Requirements 11.3 and 11.7 on one map. Returns the problems found. */
function problems(m: DailyMap): string[] {
  const out: string[] = [];
  const n = m.points.length;
  if (n < 30 || n > 40 || n > POINT_LIMIT) out.push(`${n} points`);
  if (m.r !== DAILY_R_M || m.area.width !== DAILY_AREA_M.width || m.area.height !== DAILY_AREA_M.height) out.push("area or r");
  for (const p of m.points) if (p.x < 0 || p.y < 0 || p.x > DAILY_AREA_M.width || p.y > DAILY_AREA_M.height) out.push(`${p.id} outside`);
  const nb = neighbours(m);
  const partOf = new Map<string, number>();
  m.parts.forEach((part, i) => part.ids.forEach((id) => partOf.set(id, i)));
  if (partOf.size !== n) out.push("parts do not cover the points");
  for (const [a, b] of m.edges) if (partOf.get(a) !== partOf.get(b)) out.push(`edge ${a}-${b} joins two parts`);
  let chains = 0;
  let rings = 0;
  let clusters = 0;
  for (const part of m.parts) {
    const ids = new Set(part.ids);
    const k = ids.size;
    if (!isConnected(part.ids, nb)) out.push(`${part.kind} not connected`);
    const anySimplicial = part.ids.some((id) => simplicial(id, ids, nb));
    const tree = edgeCount(ids, nb) === k - 1;
    if (part.kind === "chain") {
      // A path the rules solve: a tree with a simplicial end.
      if (tree && anySimplicial && k >= 3) chains++;
      else out.push("bad chain");
    } else if (part.kind === "ring" || part.kind === "square") {
      // A cycle of 4 to 6 Points with no simplicial Point.
      if (k >= 4 && k <= 6 && !anySimplicial && edgeCount(ids, nb) === k) rings++;
      else out.push(`bad ${part.kind}`);
    } else if (part.kind === "cluster") {
      clusters++;
      if (k < 8 || k > 12) out.push(`cluster of ${k}`);
      const pts = part.ids.map((id) => m.points.find((p) => p.id === id)!).map((p) => [p.x, p.y] as [number, number]);
      if (reachableCounts(adjacencyMasks(pts, m.r)).size < 2) out.push("cluster has one reachable count");
    } else if (part.kind === "single" && k !== 1) out.push("bad single");
  }
  if (chains < 1) out.push("no chain");
  if (rings < 1) out.push("no ring or square");
  if (clusters !== 1) out.push(`${clusters} clusters`);
  return out;
}

const key = (m: DailyMap) => JSON.stringify(m.points.map((p) => [p.x, p.y]));

describe("buildDailyMap", () => {
  it("every day of 2028 meets Requirements 11.3 and 11.7, and at most one pair of days is equal", () => {
    const seen = new Map<string, number>();
    let equalPairs = 0;
    for (let d = 0; d < 366; d++) {
      const date = new Date(Date.UTC(2028, 0, 1 + d));
      const m = buildDailyMap(dailySeed(date));
      expect(problems(m), date.toISOString().slice(0, 10)).toEqual([]);
      const k = key(m);
      equalPairs += seen.get(k) ?? 0;
      seen.set(k, (seen.get(k) ?? 0) + 1);
    }
    expect(equalPairs).toBeLessThanOrEqual(1);
  });

  it("the ten Daily_Check dates (2026-12-01 to 2026-12-10)", () => {
    for (let day = 1; day <= 10; day++) {
      const seed = 20261200 + day;
      expect(problems(buildDailyMap(seed)), String(seed)).toEqual([]);
    }
  });

  it("is the same map on every call, for any date from 2020 to 2040 (Property 6)", () => {
    fc.assert(
      fc.property(fc.integer({ min: Date.UTC(2020, 0, 1), max: Date.UTC(2040, 11, 31) }), (t) => {
        const seed = dailySeed(new Date(t));
        const a = buildDailyMap(seed);
        expect(buildDailyMap(seed)).toEqual(a);
        expect(problems(a)).toEqual([]);
      }),
      { numRuns: 60 },
    );
  });

  it("the fallback cluster passes the same test, wherever it is placed", () => {
    expect(FALLBACK_CLUSTER.length).toBeGreaterThanOrEqual(8);
    for (const [x, y] of [[5.1, 5.1], [35.1, 31.8], [65.1, 58.5], [5.1, 58.5]]) expect(clusterOk(placedFallback(x, y))).toBe(true);
    expect([...reachableCounts(adjacencyMasks(FALLBACK_CLUSTER.slice(), DAILY_R_M))].sort()).toEqual([3, 4]);
  });

  it("a ring alone and a chain alone each have one reachable count (the reason for the cluster)", () => {
    // 6-ring with an 8 m chord, 4-chain with 7.5 m steps (the shapes of the generator).
    const ring = Array.from({ length: 6 }, (_, i) => [8 * Math.cos((Math.PI * i) / 3), 8 * Math.sin((Math.PI * i) / 3)] as [number, number]);
    const chain: [number, number][] = [[0, 0], [5.75, 4.82], [11.49, 0], [17.24, 4.82]];
    expect(reachableCounts(adjacencyMasks(ring, DAILY_R_M)).size).toBe(1);
    expect(reachableCounts(adjacencyMasks(chain, DAILY_R_M)).size).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// Daily map point count fix, task 1: bug condition exploration (Property 6 in full).

/** Copy of partChecks from web/src/properties.test.ts, unchanged. */
function partChecks(m: DailyMap): { chain: boolean; ring: boolean; clusters: number; clusterOk: boolean; crossEdges: number } {
  const nb = new Map(m.points.map((p) => [p.id, new Set<string>()]));
  for (const [a, b] of m.edges) {
    nb.get(a)!.add(b);
    nb.get(b)!.add(a);
  }
  const partOf = new Map<string, number>();
  m.parts.forEach((p, i) => p.ids.forEach((id) => partOf.set(id, i)));
  const simplicial = (id: string, ids: Set<string>) => {
    const ns = [...nb.get(id)!].filter((x) => ids.has(x));
    return ns.every((a, i) => ns.slice(i + 1).every((b) => nb.get(a)!.has(b)));
  };
  const edgesIn = (ids: Set<string>) => [...ids].reduce((s, id) => s + [...nb.get(id)!].filter((x) => ids.has(x)).length, 0) / 2;
  let chain = false;
  let ring = false;
  let clusters = 0;
  let clusterOk = true;
  for (const part of m.parts) {
    const ids = new Set(part.ids);
    const k = ids.size;
    const anySimplicial = part.ids.some((id) => simplicial(id, ids));
    if (k >= 2 && anySimplicial && edgesIn(ids) === k - 1) chain = true; // a tree with a simplicial Point
    if (k >= 4 && k <= 6 && !anySimplicial) ring = true;
    if (part.kind === "cluster") {
      clusters++;
      const pts = part.ids.map((id) => m.points.find((p) => p.id === id)!).map((p) => [p.x, p.y] as [number, number]);
      clusterOk &&= k >= 8 && k <= 12 && reachableCounts(adjacencyMasks(pts, m.r)).size >= 2;
    }
  }
  const crossEdges = m.edges.filter(([a, b]) => partOf.get(a) !== partOf.get(b)).length;
  return { chain, ring, clusters, clusterOk, crossEdges };
}

/** Every check of Property 6 on the map of one seed; the problems found, each naming the check. */
function property6Problems(seed: number): string[] {
  const out: string[] = [];
  const m = buildDailyMap(seed);
  try {
    expect(buildDailyMap(seed)).toEqual(m);
  } catch {
    out.push("determinism: two calls differ");
  }
  const n = m.points.length;
  if (!(n >= 30 && n <= 40 && n <= POINT_LIMIT)) out.push(`count: ${n} Points, expected 30 to 40`);
  const c = partChecks(m);
  const want = { chain: true, ring: true, clusters: 1, clusterOk: true, crossEdges: 0 };
  for (const k of Object.keys(want) as (keyof typeof want)[]) if (c[k] !== want[k]) out.push(`partChecks.${k}: ${c[k]}, expected ${want[k]}`);
  return out;
}

describe("daily map point count (bug condition exploration)", () => {
  it("2040-10-02 (seed 20401002) has 30 to 40 Points and passes Property 6", () => {
    const seed = dailySeed(new Date(Date.UTC(2040, 9, 2)));
    expect(seed).toBe(20401002);
    const m = buildDailyMap(seed);
    expect(m.points.length, "Points on 2040-10-02").toBeGreaterThanOrEqual(30);
    expect(m.points.length).toBeLessThanOrEqual(40);
    expect(problems(m)).toEqual([]);
    expect(property6Problems(seed)).toEqual([]);
  });

  it("every date from 2020-01-01 to 2040-12-31 passes Property 6", () => {
    const failures: string[] = [];
    const end = Date.UTC(2040, 11, 31);
    let dates = 0;
    for (let t = Date.UTC(2020, 0, 1); t <= end; t += 86_400_000) {
      dates++;
      const date = new Date(t).toISOString().slice(0, 10);
      for (const p of property6Problems(dailySeed(new Date(t)))) failures.push(`${date}: ${p}`);
    }
    expect(dates).toBe(7671);
    expect(failures).toEqual([]);
  }, 30_000);
});

// ---------------------------------------------------------------------------
// Daily map point count fix, task 3.4: unit tests for the repair.

const SIZES: Record<SmallKind, number> = { chain3: 3, chain4: 4, ring5: 5, ring6: 6, square: 4, single: 1 };
const sum = (ks: SmallKind[]) => ks.reduce((s, k) => s + SIZES[k], 0);
const isChain = (k: SmallKind) => k === "chain3" || k === "chain4";
const isRing = (k: SmallKind) => k === "ring5" || k === "ring6" || k === "square";

describe("2040-10-02 (seed 20401002)", () => {
  const m = buildDailyMap(20401002);

  it("is the same map on two calls", () => {
    expect(buildDailyMap(20401002)).toEqual(m);
  });

  it("has at most 12 parts, one per slot", () => {
    expect(m.parts.length).toBeLessThanOrEqual(12);
    const ids = m.parts.flatMap((p) => p.ids);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("passes every check of Property 6", () => {
    expect(m.points.length).toBeGreaterThanOrEqual(30);
    expect(m.points.length).toBeLessThanOrEqual(40);
    expect(partChecks(m)).toEqual({ chain: true, ring: true, clusters: 1, clusterOk: true, crossEdges: 0 });
    expect(problems(m)).toEqual([]);
  });
});

describe("repairKinds", () => {
  // 9 small parts of 28 Points in all, 10 slots: the shape of the 2040-10-02 dead end.
  const dead = (): SmallKind[] => ["chain3", "ring5", "ring6", "chain4", "square", "chain3", "single", "single", "single"];

  it("a rest of 2 with one slot free gives a total of 30", () => {
    const kinds = dead();
    expect(repairKinds(kinds, 28, 10)).toBe(30);
    expect(kinds.length).toBeLessThanOrEqual(10);
  });

  it("no step overshoots 30, for any start below 30", () => {
    for (let total = 1; total < 30; total++) {
      for (let slotsFree = 2; slotsFree <= 10; slotsFree++) {
        const kinds: SmallKind[] = ["chain3", "ring5"];
        const t = repairKinds(kinds, total, slotsFree);
        expect(t, `total ${total}, slots ${slotsFree}`).toBeLessThanOrEqual(30);
        expect(t - total).toBe(sum(kinds) - 8);
      }
    }
  });

  it("an input at 30 or more comes back unchanged", () => {
    for (const total of [30, 31, 35, 40]) {
      const kinds = dead();
      const before = [...kinds];
      expect(repairKinds(kinds, total, 10)).toBe(total);
      expect(kinds).toEqual(before);
    }
  });

  it("repaired kinds keep a chain, a ring or square, and the map still has one cluster and passes partChecks", () => {
    const kinds = dead();
    repairKinds(kinds, 28, 10);
    expect(isChain(kinds[0])).toBe(true);
    expect(isRing(kinds[1])).toBe(true);
    expect(kinds.filter((k) => k === "chain3" || k === "chain4").length).toBeGreaterThanOrEqual(1);
    expect(kinds.some(isRing)).toBe(true);
    // The map built from the repaired seed has exactly one cluster and passes partChecks.
    const m = buildDailyMap(20401002);
    expect(m.parts.filter((p) => p.kind === "cluster").length).toBe(1);
    expect(partChecks(m)).toEqual({ chain: true, ring: true, clusters: 1, clusterOk: true, crossEdges: 0 });
  });
});
