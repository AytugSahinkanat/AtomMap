// The release gate of the Rule_Maps, per map (rule-maps spec, Requirements 8.4, 9.2).
import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { atomsNotNeededNote, ruleAnswerNote, type ChecksFile } from "./map-checks";
import { listedAddedBlocks, type AddedBlock, type RunRecord } from "./results";
import { ruleListed } from "../scenes/maps";
import { EXPERIMENTS, R_BY_LAW_ERROR } from "../lab/experiments";

const run = (map: string, seed: number): RunRecord => ({
  seed,
  map,
  picks: { Atoms_Alone: 1, Hybrid: 1, Annealing_Rules: 1, Coin_Flip_Rules: 1 } as RunRecord["picks"],
  quantum_share: { Atoms_Alone: 0, Hybrid: 0, Annealing_Rules: 0, Coin_Flip_Rules: 0 } as RunRecord["quantum_share"],
  atoms_not_needed: true,
  splits: 0,
  skipped_tiles: 0,
  status: "ok",
});
const block = (maps: string[]): AddedBlock => ({
  id: "rule-maps",
  protocol: { text: "p" },
  runs: maps.flatMap((m) => [1, 2].map((s) => run(m, s))),
});
const checkRuns = (share: number[]) =>
  [1, 2, 3].map((seed, i) => ({
    seed,
    seconds: 5,
    ok: true,
    totals: { Hybrid: 3 },
    quantum_share: { Hybrid: share[i] },
  }));
const file = (share: number[]): ChecksFile => ({
  maps: { billboards: { fixture: { osm_data_timestamp: "t", points: 1, edges: 1, r: 1 }, runs: checkRuns(share) } },
});

describe("the Results_Page block, per map", () => {
  it("shows only the runs of listed maps", () => {
    const out = listedAddedBlocks([block(["park_trees", "billboards"])], (m) => m === "billboards");
    expect(out).toHaveLength(1);
    expect(out[0].runs.every((r) => r.map === "billboards")).toBe(true);
    expect(out[0].runs).toHaveLength(2);
  });
  it("shows nothing of the block when no map is listed", () => {
    expect(listedAddedBlocks([block(["park_trees", "billboards"])], () => false)).toEqual([]);
    expect(listedAddedBlocks(undefined, () => true)).toEqual([]);
  });
  it("keeps the block as it is when both are listed", () => {
    const b = block(["park_trees", "billboards"]);
    expect(listedAddedBlocks([b], () => true)).toEqual([b]);
  });
  it("never shows a run of an unlisted map (property)", () => {
    fc.assert(
      fc.property(fc.boolean(), fc.boolean(), (park, bill) => {
        const listed = (m: string) => (m === "park_trees" ? park : bill);
        const out = listedAddedBlocks([block(["park_trees", "billboards"])], listed);
        for (const b of out) for (const r of b.runs) expect(listed(r.map)).toBe(true);
        expect(out.length > 0).toBe(park || bill);
      }),
    );
  });
  it("a Rule_Map is not listed with the setting off, whatever its check says", () => {
    expect(ruleListed("billboards", false, file([0, 0, 0]))).toBe(false);
    expect(ruleListed("billboards", true, file([0, 0, 0]))).toBe(true);
    expect(ruleListed("park_trees", true, file([0, 0, 0]))).toBe(false); // no check
  });
});

describe("the Answer_Box note of the Rule_Maps", () => {
  it("is the Billboards reason text when the share is 0 in all three seeds", () => {
    expect(ruleAnswerNote("billboards", file([0, 0, 0]))).toBe(atomsNotNeededNote("billboards"));
    expect(ruleAnswerNote("billboards", file([0, 0, 0]))).toContain("carriageway");
  });
  it("is absent when any seed has atoms picks, or the check is missing", () => {
    expect(ruleAnswerNote("billboards", file([0, 0.1, 0]))).toBeNull();
    expect(ruleAnswerNote("park_trees", file([0, 0, 0]))).toBeNull();
  });
  it("is Park_Trees' happened-and-invitation text only", () => {
    const f: ChecksFile = { maps: { park_trees: file([0, 0, 0]).maps!.billboards } };
    const t = ruleAnswerNote("park_trees", f)!;
    expect(t).toBe(atomsNotNeededNote("park"));
    expect(t).not.toContain("line up");
  });
  it("is null for the US maps and any other map", () => {
    const f: ChecksFile = { maps: { sf_bus_stops: file([0, 0, 0]).maps!.billboards } };
    expect(ruleAnswerNote("sf_bus_stops", f)).toBeNull();
    expect(ruleAnswerNote("kadikoy", f)).toBeNull();
  });
});

describe("the Lab card 'A bigger r'", () => {
  const x = EXPERIMENTS.find((e) => e.id === "bigger-r")!;
  const v = { seed: 1, r: 20, shots: 100, top_share: 0.4 };
  it("keeps its walking text on the six maps", () => {
    const r = x.set(v, { rReadOnly: true });
    expect(r).toEqual({ ok: false, error: "On walking distances r is fixed. Choose straight line on the map to try this." });
  });
  it("says the law fixes r on Billboards", () => {
    expect(x.set(v, { rReadOnly: true, rByLaw: true })).toEqual({ ok: false, error: R_BY_LAW_ERROR });
    expect(R_BY_LAW_ERROR).not.toMatch(/straight line/);
  });
});
