import { describe, expect, it } from "vitest";
import * as fc from "fast-check";
import raw from "../../public/hero-shots.json";
import { applyKey, createFollowState, keyTarget, nearestAtom, playsOnSelect, SELECT_RADIUS_PX, tapTarget } from "./follow";
import { followAnnouncement, followSequence, neighbours, parseHeroShots } from "./replay";

const file = parseHeroShots(raw)!;
const N = file.positions_um.length;

/** Run a followed replay to its end and collect the shot shown at each step. */
function walk(k: number): number[] {
  const s = createFollowState(file, false);
  s.select(k);
  const seen: number[] = [];
  const seq = followSequence(file, k);
  if (seq.length > 0) seen.push(seq[s.view()!.shown - 1]);
  while (s.step()) seen.push(seq[s.view()!.shown - 1]);
  return seen;
}

describe("followed replay (Requirement 30.2, 30.5)", () => {
  it("shows exactly the shots where the atom lit up, in replay order, starting at the first", () => {
    for (let k = 0; k < N; k++) {
      const expected = file.order.filter((s) => file.shots[s][k] === 1);
      const seen = walk(k);
      expect(seen).toEqual(expected);
      for (const s of seen) expect(file.shots[s][k]).toBe(1);
    }
  });
  it("lights the followed atom in every shot shown and nothing in a shot where it did not", () => {
    const s = createFollowState(file, false);
    s.select(2);
    do {
      const v = s.view()!;
      expect(v.shown).toBeGreaterThan(0);
      expect(v.lit[2]).toBe(true);
    } while (s.step());
    const none = createFollowState(file, false);
    none.stop();
    expect(none.view()).toBeNull();
  });
  it("neighbours and the lit-with count match a direct count", () => {
    for (let k = 0; k < N; k++) {
      const s = createFollowState(file, false);
      s.select(k);
      const v = s.view()!;
      expect(v.neighbours).toEqual([(k + N - 1) % N, (k + 1) % N]);
      expect(v.neighbours).toEqual(neighbours(k, N));
      let direct = 0;
      let lit = 0;
      for (const row of file.shots) {
        if (row[k] !== 1) continue;
        lit++;
        if (row[v.neighbours[0]] === 1 || row[v.neighbours[1]] === 1) direct++;
      }
      expect(v.caption).toContain(`lit up in ${lit} of the ${file.shots.length} recorded shots`);
      expect(v.caption).toContain(`Its neighbours ${v.neighbours[0] + 1} and ${v.neighbours[1] + 1} lit up with it ${direct === 0 ? "in 0: the blockade." : `in ${direct}.`}`);
    }
  });
});

describe("bars (Requirement 30.3)", () => {
  it("title names the atom and each bar is the share of the followed shots in which that atom was lit", () => {
    const s = createFollowState(file, true);
    s.select(0);
    const v = s.view()!;
    expect(v.title).toBe("when atom 1 lit up");
    const seq = followSequence(file, 0);
    expect(v.shown).toBe(seq.length);
    expect(v.shares[0]).toBe(1);
    for (let a = 0; a < N; a++) {
      const direct = seq.filter((x) => file.shots[x][a] === 1).length / seq.length;
      expect(v.shares[a]).toBeCloseTo(direct, 12);
    }
  });
  it("shares are computed over the shots shown so far", () => {
    const s = createFollowState(file, false);
    s.select(3);
    const seq = followSequence(file, 3);
    s.step();
    const v = s.view()!;
    expect(v.shown).toBe(2);
    for (let a = 0; a < N; a++) {
      const direct = seq.slice(0, 2).filter((x) => file.shots[x][a] === 1).length / 2;
      expect(v.shares[a]).toBeCloseTo(direct, 12);
    }
  });
});

describe("keys (Requirement 30.1)", () => {
  it("the first arrow selects atom 1, whichever way it points", () => {
    for (const key of ["ArrowLeft", "ArrowUp", "ArrowRight", "ArrowDown"]) {
      expect(keyTarget(null, key, N)).toEqual({ kind: "select", atom: 0 });
    }
  });
  it("Left and Up go back, Right and Down forward, around the ring", () => {
    expect(keyTarget(0, "ArrowLeft", N)).toEqual({ kind: "select", atom: N - 1 });
    expect(keyTarget(0, "ArrowUp", N)).toEqual({ kind: "select", atom: N - 1 });
    expect(keyTarget(N - 1, "ArrowRight", N)).toEqual({ kind: "select", atom: 0 });
    expect(keyTarget(N - 1, "ArrowDown", N)).toEqual({ kind: "select", atom: 0 });
    expect(keyTarget(2, "ArrowRight", N)).toEqual({ kind: "select", atom: 3 });
    expect(keyTarget(2, "Enter", N)).toBeNull();
  });
  it("going forward n times comes back to the same atom", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: N - 1 }), (start) => {
        const s = createFollowState(file, false);
        s.select(start);
        for (let i = 0; i < N; i++) applyKey(s, "ArrowRight", N);
        return s.atom === start;
      }),
    );
  });
  it("Escape and blur stop following", () => {
    const s = createFollowState(file, false);
    applyKey(s, "ArrowRight", N);
    expect(s.atom).toBe(0);
    expect(applyKey(s, "Escape", N).handled).toBe(true);
    expect(s.atom).toBeNull();
    expect(s.view()).toBeNull();
    s.select(4);
    s.stop(); // what blur does
    expect(s.atom).toBeNull();
    expect(applyKey(s, "Escape", N).handled).toBe(false);
  });
});

describe("pointer choices (Requirement 30.1)", () => {
  const pts = [
    { x: 10, y: 10 },
    { x: 100, y: 10 },
  ];
  it("picks the nearest atom within 18 px, else none", () => {
    expect(SELECT_RADIUS_PX).toBe(18);
    expect(nearestAtom(pts, 20, 10)).toBe(0);
    expect(nearestAtom(pts, 10 + 18, 10)).toBe(0);
    expect(nearestAtom(pts, 10 + 18.5, 10)).toBeNull();
    expect(nearestAtom(pts, 95, 12)).toBe(1);
  });
  it("a tap toggles: first follows, second on the same atom stops, empty spot changes nothing", () => {
    expect(tapTarget(null, 2)).toBe(2);
    expect(tapTarget(2, 2)).toBeNull();
    expect(tapTarget(2, 3)).toBe(3);
    expect(tapTarget(2, null)).toBe(2);
  });
});

describe("announcement (Requirement 30.6)", () => {
  it("is given once per selection, not per shot", () => {
    const s = createFollowState(file, false);
    expect(s.select(2)).toBe(followAnnouncement(file, 2));
    expect(s.select(2)).toBeNull();
    while (s.step()) expect(s.select(2)).toBeNull();
    expect(s.select(3)).toBe(followAnnouncement(file, 3));
    s.stop();
    expect(s.select(3)).toBe(followAnnouncement(file, 3));
  });
});

describe("reduced motion (Requirement 30.7)", () => {
  it("shows the last frame of the atom's shots at once, without the replay count", () => {
    const s = createFollowState(file, true);
    s.select(1);
    const v = s.view()!;
    expect(v.shown).toBe(v.count);
    expect(v.count).toBe(followSequence(file, 1).length);
    expect(v.caption).not.toContain("Replaying those");
    expect(s.done()).toBe(true);
    expect(s.step()).toBe(false);
  });
  it("normal motion has the replay count", () => {
    const s = createFollowState(file, false);
    s.select(1);
    expect(s.view()!.caption).toContain(`Replaying those: 1 of ${followSequence(file, 1).length}.`);
  });
});

describe("follow after the end (Requirement 30.2)", () => {
  const base = { started: true, ended: false, pausedByVisitor: false, reduced: false };
  it("follow after the end plays", () => {
    expect(playsOnSelect({ ...base, ended: true })).toBe(true);
  });
  it("a visitor pause stays paused when a new atom is selected", () => {
    expect(playsOnSelect({ ...base, pausedByVisitor: true })).toBe(false);
    expect(playsOnSelect({ ...base, ended: true, pausedByVisitor: true })).toBe(false);
  });
  it("reduced motion and a replay not yet started do not play on select", () => {
    expect(playsOnSelect({ ...base, ended: true, reduced: true })).toBe(false);
    expect(playsOnSelect({ ...base, started: false })).toBe(false);
  });
});
