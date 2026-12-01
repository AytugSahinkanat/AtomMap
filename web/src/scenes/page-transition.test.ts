import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  PAGE_ENTER_MS, PAGE_LEAVE_MS, PAGE_RISE_PX, PT_START, step,
  type Effect, type Ev, type PT,
} from "./page-transition";
import type { PageId } from "./router";

const idle = (shown: PageId): PT => ({ phase: "idle", shown, target: shown });
const req = (page: PageId, reduced = false): Ev => ({ t: "request", page, reduced });

describe("Page_Transition arrows", () => {
  it("idle, other page: leaving with the target", () => {
    expect(step(idle("home"), req("how"))).toEqual({
      state: { phase: "leaving", shown: "home", target: "how" },
      effects: [{ e: "startLeave" }],
    });
  });
  it("idle, same page: nothing", () => {
    expect(step(idle("home"), req("home"))).toEqual({ state: idle("home"), effects: [] });
  });
  it("idle, reduced: swap at once, stays idle", () => {
    expect(step(idle("home"), req("maps", true))).toEqual({
      state: idle("maps"),
      effects: [{ e: "swap", page: "maps" }],
    });
  });
  it("first show with nothing mounted is a swap", () => {
    expect(step(PT_START, req("home"))).toEqual({ state: idle("home"), effects: [{ e: "swap", page: "home" }] });
  });
  it("leaving, other page: only the target changes", () => {
    const s: PT = { phase: "leaving", shown: "home", target: "how" };
    expect(step(s, req("maps"))).toEqual({ state: { ...s, target: "maps" }, effects: [] });
  });
  it("leaving, the page being left: cancelLeave and idle", () => {
    const s: PT = { phase: "leaving", shown: "home", target: "how" };
    expect(step(s, req("home"))).toEqual({ state: idle("home"), effects: [{ e: "cancelLeave" }] });
  });
  it("leaveDone: swap to the target and startEnter", () => {
    const s: PT = { phase: "leaving", shown: "home", target: "how" };
    expect(step(s, { t: "leaveDone" })).toEqual({
      state: { phase: "entering", shown: "how", target: "how" },
      effects: [{ e: "swap", page: "how" }, { e: "startEnter" }],
    });
  });
  it("entering, other page: cancelEnter, startLeave", () => {
    const s: PT = { phase: "entering", shown: "how", target: "how" };
    expect(step(s, req("maps"))).toEqual({
      state: { phase: "leaving", shown: "how", target: "maps" },
      effects: [{ e: "cancelEnter" }, { e: "startLeave" }],
    });
  });
  it("entering, same page: nothing", () => {
    const s: PT = { phase: "entering", shown: "how", target: "how" };
    expect(step(s, req("how"))).toEqual({ state: s, effects: [] });
  });
  it("enterDone: idle", () => {
    const s: PT = { phase: "entering", shown: "how", target: "how" };
    expect(step(s, { t: "enterDone" })).toEqual({ state: idle("how"), effects: [] });
  });
  it("stale events change nothing", () => {
    expect(step(idle("home"), { t: "leaveDone" })).toEqual({ state: idle("home"), effects: [] });
    expect(step(idle("home"), { t: "enterDone" })).toEqual({ state: idle("home"), effects: [] });
    const l: PT = { phase: "leaving", shown: "home", target: "how" };
    expect(step(l, { t: "enterDone" })).toEqual({ state: l, effects: [] });
  });
  it("reduced while an animation runs cancels it and shows the page at once", () => {
    const l: PT = { phase: "leaving", shown: "home", target: "how" };
    expect(step(l, req("maps", true))).toEqual({
      state: idle("maps"),
      effects: [{ e: "cancelLeave" }, { e: "swap", page: "maps" }],
    });
    const e: PT = { phase: "entering", shown: "how", target: "how" };
    expect(step(e, req("how", true))).toEqual({ state: idle("how"), effects: [{ e: "cancelEnter" }] });
  });
  it("the durations add up to 300 ms or less", () => {
    expect(PAGE_LEAVE_MS).toBe(100);
    expect(PAGE_ENTER_MS).toBe(180);
    expect(PAGE_RISE_PX).toBe(8);
    expect(PAGE_LEAVE_MS + PAGE_ENTER_MS).toBeLessThanOrEqual(300);
  });
});

// Feature: pages, Property 6: Latest request wins and one page at a time
// **Validates: Requirements 13.4, 13.5, 13.6**
describe("Property 6: Latest request wins and one page at a time", () => {
  const pageArb = fc.constantFrom<PageId>("home", "how", "maps", "measured");
  const evArb: fc.Arbitrary<Ev> = fc.oneof(
    fc.record({ t: fc.constant("request" as const), page: pageArb, reduced: fc.boolean() }),
    fc.constant<Ev>({ t: "leaveDone" }),
    fc.constant<Ev>({ t: "enterDone" }),
  );

  it("mounts at most one page, and settles on the last request", () => {
    fc.assert(
      fc.property(fc.array(evArb, { maxLength: 40 }), (events) => {
        let s = PT_START;
        let mounted: PageId | null = null; // the host's slot: swap is the only thing that changes it
        let lastRequest: PageId | null = null;
        for (const ev of events) {
          if (ev.t === "request") lastRequest = ev.page;
          const r = step(s, ev);
          const swaps = r.effects.filter((x): x is Extract<Effect, { e: "swap" }> => x.e === "swap");
          expect(swaps.length).toBeLessThanOrEqual(1);
          for (const w of swaps) mounted = w.page;
          s = r.state;
          expect(s.shown).toBe(mounted); // shown is the one mounted page
        }
        // Settle: play the animations that are still running to their end.
        for (let i = 0; i < 3 && s.phase !== "idle"; i++) {
          const r = step(s, { t: s.phase === "leaving" ? "leaveDone" : "enterDone" });
          for (const x of r.effects) if (x.e === "swap") mounted = x.page;
          s = r.state;
        }
        expect(s.phase).toBe("idle");
        expect(s.shown).toBe(mounted);
        if (lastRequest !== null) expect(s.shown).toBe(lastRequest);
      }),
      { numRuns: 300 },
    );
  });
});
