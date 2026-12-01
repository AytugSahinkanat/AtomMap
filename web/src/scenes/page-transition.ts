// The Page_Transition state machine (pages spec, Requirement 13). Pure: the Page_Host plays the effects.
import type { PageId } from "./router";

/** Fade out of the old page. */
export const PAGE_LEAVE_MS = 100;
/** Fade in of the new page. */
export const PAGE_ENTER_MS = 180;
/** The new page rises this far while it fades in. */
export const PAGE_RISE_PX = 8;

export type Phase = "idle" | "leaving" | "entering";
export interface PT { phase: Phase; shown: PageId | null; target: PageId | null }
export type Ev =
  | { t: "request"; page: PageId; reduced: boolean }
  | { t: "leaveDone" } | { t: "enterDone" };
export type Effect =
  | { e: "startLeave" } | { e: "cancelLeave" } | { e: "cancelEnter" }
  | { e: "swap"; page: PageId } // unmount the old page, mount the new one, focus its h1
  | { e: "startEnter" };

export const PT_START: PT = { phase: "idle", shown: null, target: null };

export function step(s: PT, ev: Ev): { state: PT; effects: Effect[] } {
  if (ev.t === "leaveDone") {
    // Only a leaving machine has a target to swap to; anything else is a stale event.
    if (s.phase !== "leaving" || s.target === null) return { state: s, effects: [] };
    return {
      state: { phase: "entering", shown: s.target, target: s.target },
      effects: [{ e: "swap", page: s.target }, { e: "startEnter" }],
    };
  }
  if (ev.t === "enterDone") {
    if (s.phase !== "entering") return { state: s, effects: [] };
    return { state: { ...s, phase: "idle" }, effects: [] };
  }

  const page = ev.page;
  const settled = (effects: Effect[]) => ({
    state: { phase: "idle" as const, shown: page, target: page },
    effects,
  });

  if (ev.reduced || s.shown === null) {
    // No animation (reduced motion), or nothing mounted yet: show the page at once.
    const effects: Effect[] = [];
    if (s.phase === "leaving") effects.push({ e: "cancelLeave" });
    if (s.phase === "entering") effects.push({ e: "cancelEnter" });
    if (page !== s.shown) effects.push({ e: "swap", page });
    return settled(effects);
  }

  switch (s.phase) {
    case "idle":
      if (page === s.shown) return { state: s, effects: [] };
      return { state: { phase: "leaving", shown: s.shown, target: page }, effects: [{ e: "startLeave" }] };
    case "leaving":
      if (page === s.shown) {
        return { state: { phase: "idle", shown: s.shown, target: s.shown }, effects: [{ e: "cancelLeave" }] };
      }
      return { state: { ...s, target: page }, effects: [] };
    case "entering":
      if (page === s.shown) return { state: s, effects: [] };
      return {
        state: { phase: "leaving", shown: s.shown, target: page },
        effects: [{ e: "cancelEnter" }, { e: "startLeave" }],
      };
  }
}
