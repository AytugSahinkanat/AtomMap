// The Hero_Shots file on the web side and Property 11 (experience spec, task 28.1; Requirements
// 29.6, 30.2, 30.4, 30.5, 38.1).
import { describe, expect, it } from "vitest";
import fc from "fast-check";
import raw from "../../public/hero-shots.json";
import { createFollowState } from "./follow";
import { followSequence, followStats, frame, lines, neighbours, parseHeroShots, type HeroShots } from "./replay";

const file = parseHeroShots(raw)!;

describe("the committed hero-shots.json", () => {
  it("has 6 atoms, 100 shots of 6 cells each, and the Braket order note", () => {
    expect(file).not.toBeNull();
    expect(file.positions_um).toHaveLength(6);
    expect(file.shots).toHaveLength(100);
    expect(file.program.shots).toBe(100);
    for (const row of file.shots) {
      expect(row).toHaveLength(6);
      for (const c of row) expect([0, 1]).toContain(c);
    }
  });
  it("order is a permutation of 0 to 99", () => {
    expect([...file.order].sort((a, b) => a - b)).toEqual(Array.from({ length: 100 }, (_, i) => i));
  });
  it("freq equals the column means of the shots, to the two decimals of the file", () => {
    for (let k = 0; k < 6; k++) {
      const mean = file.shots.reduce((s, r) => s + r[k], 0) / file.shots.length;
      expect(file.freq[k]).toBeCloseTo(mean, 2);
      expect(Math.abs(file.freq[k] - mean)).toBeLessThanOrEqual(0.005 + 1e-9);
    }
  });
  it("has six ring lines, one between each atom and its next neighbour", () => {
    const l = lines(file);
    expect(l).toHaveLength(6);
    for (let k = 0; k < 6; k++) {
      const [a, b] = [Math.min(k, (k + 1) % 6), Math.max(k, (k + 1) % 6)];
      expect(l.some(([i, j]) => i === a && j === b)).toBe(true);
    }
  });
});

describe("Property 11: following an atom replays exactly its shots", () => {
  /**
   * **Validates: Requirements 29.6, 30.2, 30.4, 30.5, 38.1**
   */
  const arbFile = fc
    .integer({ min: 1, max: 40 })
    .chain((total) =>
      fc.record({
        shots: fc.array(fc.array(fc.constantFrom<0 | 1>(0, 1), { minLength: 6, maxLength: 6 }), { minLength: total, maxLength: total }),
        order: fc.shuffledSubarray(Array.from({ length: total }, (_, i) => i), { minLength: total, maxLength: total }),
      }),
    )
    .map(({ shots, order }): HeroShots => {
      const freq = Array.from({ length: 6 }, (_, k) => Math.round((shots.reduce((s, r) => s + r[k], 0) / shots.length) * 100) / 100);
      return { ...file, shots, order, freq, program: { ...file.program, shots: shots.length } };
    });

  it("the followed sequence is the subsequence of order, every frame lights the atom, the neighbour count is direct, the full replay ends at freq", () => {
    fc.assert(
      fc.property(arbFile, fc.integer({ min: 0, max: 5 }), (f, k) => {
        const seq = followSequence(f, k);
        expect(seq).toEqual(f.order.filter((s) => f.shots[s][k] === 1));
        for (let i = 1; i <= seq.length; i++) expect(frame(f, seq, i).lit[k]).toBe(true);

        const [a, c] = neighbours(k, 6);
        const direct = f.shots.filter((r) => r[k] === 1 && (r[a] === 1 || r[c] === 1)).length;
        expect(followStats(f, k).withNeighbour).toBe(direct);

        const s = createFollowState(f, false);
        s.select(k);
        const seen: number[] = [];
        if (seq.length > 0) seen.push(seq[s.view()!.shown - 1]);
        while (s.step()) seen.push(seq[s.view()!.shown - 1]);
        expect(seen).toEqual(seq);

        const last = frame(f, f.order, f.order.length);
        last.counts.forEach((n, j) => expect(Math.abs(n / f.order.length - f.freq[j])).toBeLessThanOrEqual(0.005 + 1e-9));
      }),
      { numRuns: 200 },
    );
  });
});
