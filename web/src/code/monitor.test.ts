// The line on and the TV off (code spec 10.3, 10.8): the class steps, reduced motion, the session guard.
import { describe, expect, it } from "vitest";
import { clearMonitor, clearTv, DOT_MS, LINE_MS, monitorOn, OPEN_MS, SQUEEZE_MS, tvOff, type ClassTarget } from "./monitor";

function fakeEl(): ClassTarget & { set: Set<string> } {
  const set = new Set<string>();
  return {
    set,
    classList: {
      add: (...t: string[]) => t.forEach((x) => set.add(x)),
      remove: (...t: string[]) => t.forEach((x) => set.delete(x)),
    },
  };
}
/** A wait that records its lengths and the classes seen when it started. */
function recorder(el: { set: Set<string> }) {
  const waits: number[] = [];
  const seen: string[][] = [];
  return {
    waits,
    seen,
    wait: async (ms: number) => {
      waits.push(ms);
      seen.push([...el.set]);
    },
  };
}

describe("monitorOn (the line on)", () => {
  it("reduced motion: nothing animates, no class, no wait", async () => {
    const el = fakeEl();
    const r = recorder(el);
    expect(await monitorOn(el, true, () => true, r.wait)).toBe(true);
    expect(r.waits).toEqual([]);
    expect(el.set.size).toBe(0);
  });

  it("runs the line, then the opening, and ends clean with the short timings", async () => {
    const el = fakeEl();
    const r = recorder(el);
    expect(await monitorOn(el, false, () => true, r.wait)).toBe(true);
    expect(r.waits).toEqual([LINE_MS, OPEN_MS]);
    expect(r.seen).toEqual([["is-line"], ["is-opening"]]);
    expect(el.set.size).toBe(0);
    expect(LINE_MS + OPEN_MS).toBeLessThanOrEqual(700);
  });

  it("a late timer after the screen moved on changes nothing", async () => {
    const el = fakeEl();
    let alive = true;
    const wait = async () => {
      alive = false; // a skip or a Python off happens during the wait
      clearMonitor(el);
    };
    expect(await monitorOn(el, false, () => alive, wait)).toBe(false);
    expect(el.set.size).toBe(0);
  });
});

describe("tvOff (the squeeze)", () => {
  it("reduced motion: no squeeze, done at once", async () => {
    const el = fakeEl();
    const r = recorder(el);
    expect(await tvOff(el, true, () => true, r.wait)).toBe(true);
    expect(r.waits).toEqual([]);
    expect(el.set.size).toBe(0);
  });

  it("squeezes to a line, then to a dot, in about 0.4 s", async () => {
    const el = fakeEl();
    const r = recorder(el);
    expect(await tvOff(el, false, () => true, r.wait)).toBe(true);
    expect(r.waits).toEqual([SQUEEZE_MS, DOT_MS]);
    expect(r.seen[0]).toEqual(["is-tv-squeeze"]);
    expect(r.seen[1]).toEqual(["is-tv-squeeze", "is-tv-dot"]);
    clearTv(el);
    expect(el.set.size).toBe(0);
  });

  it("says not done when the session changed, so the caller does not show the power screen late", async () => {
    const el = fakeEl();
    let alive = true;
    const wait = async () => {
      alive = false;
    };
    expect(await tvOff(el, false, () => alive, wait)).toBe(false);
    expect(el.set.has("is-tv-dot")).toBe(false);
  });
});
