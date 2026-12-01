// The Summary equals an independent count (pages spec, Property 7, and the guard of Decision 12).

import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { formatRange, summaryLines } from "./measured-summary";
import type { ResultsFile, RunRecord } from "./results";
import committedText from "../../public/results.json?raw";

const COMMITTED: ResultsFile = JSON.parse(committedText);
const ALL = () => true;
const NONE = () => false;

function run(map: string, hybrid: number, status: RunRecord["status"] = "ok"): RunRecord {
  const q = { Atoms_Alone: 100, Hybrid: hybrid, Annealing_Rules: 0, Coin_Flip_Rules: 0 };
  return { seed: 1, map, picks: { Atoms_Alone: 1, Hybrid: 1, Annealing_Rules: 1, Coin_Flip_Rules: 1 }, quantum_share: q, atoms_not_needed: hybrid === 0, splits: 0, skipped_tiles: 0, status };
}

/** Independent count: the expected line for one map, written differently from the code under test. */
function expectedLine(map: string, runs: RunRecord[]): string {
  const okShares: number[] = [];
  let bad = 0;
  for (const r of runs) {
    if (r.status === "ok") okShares.push(r.quantum_share.Hybrid);
    else bad += 1;
  }
  const r1 = (x: number) => String(Math.round(x * 10) / 10);
  const nonZero = okShares.filter((s) => s > 0).sort((a, b) => a - b);
  const zeros = okShares.length - nonZero.length;
  const range = nonZero.length === 0 ? "" : nonZero[0] === nonZero[nonZero.length - 1] || r1(nonZero[0]) === r1(nonZero[nonZero.length - 1]) ? `${r1(nonZero[0])}%` : `${r1(nonZero[0])} to ${r1(nonZero[nonZero.length - 1])}%`;
  if (okShares.length === 0) return `${map}: no run finished`;
  let t: string;
  if (nonZero.length === 0) t = `${map}: the rules finished alone in all ${okShares.length} runs`;
  else if (zeros === 0) t = `${map}: the atoms made ${range} of the hybrid's picks (${okShares.length} runs)`;
  else t = `${map}: the rules finished alone in ${zeros} of ${okShares.length} runs; in the other ${nonZero.length} the atoms made ${range} of the hybrid's picks`;
  if (bad > 0) t += `; ${bad} ${bad === 1 ? "run did not finish and is" : "runs did not finish and are"} not counted`;
  return t;
}

describe("formatRange", () => {
  it("writes one decimal at most, no trailing .0", () => {
    expect(formatRange(8.6, 20.6)).toBe("8.6 to 20.6%");
    expect(formatRange(4, 9.7)).toBe("4 to 9.7%");
    expect(formatRange(3.8, 3.8)).toBe("3.8%");
    expect(formatRange(4.0001, 4)).toBe("4%");
  });
});

describe("summaryLines", () => {
  it("covers the four forms and the not-ok suffix", () => {
    const f = { runs: [run("A", 0), run("A", 0), run("B", 5), run("B", 10), run("C", 0), run("C", 20), run("D", 0), run("D", 0, "failed"), run("E", 0, "bad")], added: undefined };
    const lines = summaryLines(f, ALL, (m) => m).map((l) => l.text);
    expect(lines).toEqual([
      "A: the rules finished alone in all 2 runs",
      "B: the atoms made 5 to 10% of the hybrid's picks (2 runs)",
      "C: the rules finished alone in 1 of 2 runs; in the other 1 the atoms made 20% of the hybrid's picks",
      "D: the rules finished alone in all 1 runs; 1 run did not finish and is not counted",
      "E: no run finished",
    ]);
  });

  it("Property 7: equals an independent count", () => {
    // Feature: pages, Property 7: The Summary equals an independent count
    const runArb = fc.record({
      map: fc.constantFrom("m1", "m2", "m3"),
      share: fc.oneof(fc.constant(0), fc.integer({ min: 0, max: 1000 }).map((x) => x / 10)),
      status: fc.constantFrom<RunRecord["status"]>("ok", "ok", "ok", "failed", "bad"),
    });
    fc.assert(
      fc.property(fc.array(runArb, { maxLength: 40 }), (specs) => {
        const runs = specs.map((s) => run(s.map, s.share, s.status));
        const lines = summaryLines({ runs }, ALL, (m) => m);
        const order = [...new Set(runs.map((r) => r.map))];
        expect(lines.map((l) => l.map)).toEqual(order);
        for (const l of lines) {
          expect(l.text).toBe(expectedLine(l.map, runs.filter((r) => r.map === l.map)));
        }
      }),
      { numRuns: 100 },
    );
  });
});

describe("the committed results.json", () => {
  it("guard (Decision 12): has a Wifi hall and every Hybrid share is under 50", () => {
    const all = [...COMMITTED.runs, ...(COMMITTED.added ?? []).flatMap((b) => b.runs)];
    expect(all.some((r) => r.map === "Wifi hall")).toBe(true);
    for (const r of all) expect(r.quantum_share.Hybrid).toBeLessThan(50);
  });

  it("lines equal the independent count for all five maps (rule maps listed)", () => {
    const all = [...COMMITTED.runs, ...(COMMITTED.added ?? []).flatMap((b) => b.runs)];
    const maps = [...new Set(all.map((r) => r.map))];
    expect(maps).toHaveLength(5);
    const nameOf = (m: string) => (m === "park_trees" ? "Park trees" : m === "billboards" ? "Billboards" : m);
    const lines = summaryLines(COMMITTED, ALL);
    expect(lines.map((l) => l.text)).toEqual(maps.map((m) => expectedLine(nameOf(m), all.filter((r) => r.map === m))));
  });

  it("shows only the three measured maps when the rule maps are not listed", () => {
    const lines = summaryLines(COMMITTED, NONE);
    expect(lines).toHaveLength(3);
    expect(lines.map((l) => l.map)).toEqual([...new Set(COMMITTED.runs.map((r) => r.map))]);
  });
});
