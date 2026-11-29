import { describe, expect, it } from "vitest";
import * as fc from "fast-check";
import raw from "../../public/hero-shots.json";
import {
  followAnnouncement,
  followCaption,
  followSequence,
  followStats,
  frame,
  heroCaption,
  lines,
  loadHeroShots,
  neighbours,
  ORDER_NOTE,
  parseHeroShots,
} from "./replay";

const file = parseHeroShots(raw)!;
const N = 6;

describe("parseHeroShots", () => {
  it("accepts the committed file", () => {
    expect(file).not.toBeNull();
    expect(file.order_note).toBe(ORDER_NOTE);
  });
  it("rejects a wrong shape", () => {
    expect(parseHeroShots(null)).toBeNull();
    expect(parseHeroShots({ ...raw, v: 2 })).toBeNull();
    expect(parseHeroShots({ ...raw, order: raw.order.slice(1) })).toBeNull();
    expect(parseHeroShots({ ...raw, order: raw.order.map(() => 0) })).toBeNull();
    expect(parseHeroShots({ ...raw, freq: raw.freq.map((f) => f + 0.1) })).toBeNull();
    expect(parseHeroShots({ ...raw, shots: raw.shots.map((r) => r.slice(1)) })).toBeNull();
  });
  it("loads through a fetcher and returns null on failure", async () => {
    expect(await loadHeroShots(async () => new Response(JSON.stringify(raw)))).not.toBeNull();
    expect(await loadHeroShots(async () => new Response("no", { status: 404 }))).toBeNull();
    expect(await loadHeroShots(async () => { throw new Error("x"); })).toBeNull();
  });
});

describe("neighbours and lines", () => {
  it("goes around the ring", () => {
    expect(neighbours(0, 6)).toEqual([5, 1]);
    expect(neighbours(5, 6)).toEqual([4, 0]);
    expect(neighbours(2, 6)).toEqual([1, 3]);
  });
  it("gives the six ring lines from the positions and the cut", () => {
    const l = lines(file);
    expect(l).toHaveLength(6);
    const want = [0, 1, 2, 3, 4, 5].map((k) => [Math.min(k, (k + 1) % 6), Math.max(k, (k + 1) % 6)]);
    expect(l.slice().sort()).toEqual(want.slice().sort());
  });
  it("follows the cut: a tiny cut gives no line", () => {
    expect(lines({ ...file, program: { ...file.program, cut_m: 1e-9 } })).toEqual([]);
  });
});

describe("frame", () => {
  it("starts empty", () => {
    const f = frame(file, file.order, 0);
    expect(f.shown).toBe(0);
    expect(f.counts).toEqual(new Array(N).fill(0));
    expect(f.lit.some(Boolean)).toBe(false);
  });
  it("counts equal direct counts at every i", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 100 }), (i) => {
        const f = frame(file, file.order, i);
        for (let k = 0; k < N; k++) {
          let c = 0;
          for (let t = 0; t < i; t++) c += file.shots[file.order[t]][k];
          expect(f.counts[k]).toBe(c);
        }
        let both = 0;
        for (let t = 0; t < i; t++) {
          const r = file.shots[file.order[t]];
          if (r.some((x, k) => x === 1 && r[(k + 1) % N] === 1)) both++;
        }
        expect(f.neighboursBoth).toBe(both);
        expect(f.shown).toBe(i);
      }),
    );
  });
  it("lit is exactly the last shot shown", () => {
    const f = frame(file, file.order, 37);
    expect(f.lit).toEqual(file.shots[file.order[36]].map((x) => x === 1));
  });
  it("the final frame equals the file's frequencies", () => {
    const f = frame(file, file.order, 100);
    f.counts.forEach((c, k) => expect(c / f.shown).toBeCloseTo(file.freq[k], 2));
  });
  it("clamps i", () => {
    expect(frame(file, file.order, 500).shown).toBe(100);
    expect(frame(file, file.order, -3).shown).toBe(0);
  });
});

describe("follow", () => {
  it("the sequence has only shots where the atom lit, in replay order", () => {
    for (let k = 0; k < N; k++) {
      const seq = followSequence(file, k);
      expect(seq.every((s) => file.shots[s][k] === 1)).toBe(true);
      expect(seq).toHaveLength(followStats(file, k).lit);
      const pos = seq.map((s) => file.order.indexOf(s));
      expect(pos).toEqual([...pos].sort((a, b) => a - b));
      const f = frame(file, seq, seq.length);
      expect(f.counts[k]).toBe(seq.length);
    }
  });
  it("followStats counts shots with a lit neighbour", () => {
    for (let k = 0; k < N; k++) {
      const [a, c] = neighbours(k, N);
      const w = file.shots.filter((r) => r[k] === 1 && (r[a] === 1 || r[c] === 1)).length;
      expect(followStats(file, k).withNeighbour).toBe(w);
    }
  });
  it("announcement uses the file's numbers", () => {
    const s = followStats(file, 2);
    expect(followAnnouncement(file, 2)).toBe(
      `Following atom 3: it lit up in ${s.lit} of 100 shots, and its neighbours 2 and 4 lit up with it in ${s.withNeighbour}.`,
    );
  });
});

describe("captions", () => {
  const base = { shown: 37, total: 100, both: 0, touch: false, reduced: false };
  it("counts the replay with the blockade sentence at 0", () => {
    expect(heroCaption(base)).toBe(
      "Six atoms, 100 real shots recorded from Braket's local simulator. Shot 37 of 100. Neighbours lit up together in 0 shots: the blockade. Point at an atom to follow it.",
    );
  });
  it("drops the blockade sentence when the count is not 0", () => {
    expect(heroCaption({ ...base, both: 1 })).toContain("together in 1 shot so far. ");
    expect(heroCaption({ ...base, both: 4 })).toContain("together in 4 shots so far.");
    expect(heroCaption({ ...base, both: 4 })).not.toContain("blockade");
  });
  it("touch and reduced motion", () => {
    expect(heroCaption({ ...base, touch: true })).toMatch(/Tap an atom to follow it\.$/);
    const r = heroCaption({ ...base, shown: 100, reduced: true });
    expect(r).toContain("All 100 shots.");
    expect(r).not.toContain("Shot ");
  });
  const fol = { atom: 3, lit: 57, total: 100, replayed: 7, neighbours: [2, 4] as [number, number], withNeighbour: 0, reduced: false };
  it("follow caption", () => {
    expect(followCaption(fol)).toBe(
      "Atom 3 lit up in 57 of the 100 recorded shots. Replaying those: 7 of 57. Its neighbours 2 and 4 lit up with it in 0: the blockade.",
    );
    expect(followCaption({ ...fol, withNeighbour: 5 })).toMatch(/lit up with it in 5\.$/);
    expect(followCaption({ ...fol, reduced: true })).not.toContain("Replaying");
    expect(followCaption({ ...fol, lit: 0 })).toBe("Atom 3 lit up in 0 of the 100 recorded shots, so there is nothing to replay.");
  });
  it("uses no speed or winner words", () => {
    const all = [heroCaption(base), followCaption(fol), ORDER_NOTE].join(" ").toLowerCase();
    for (const w of ["faster", "speed", "win", "best", "quantum computer"]) expect(all).not.toContain(w);
  });
});
