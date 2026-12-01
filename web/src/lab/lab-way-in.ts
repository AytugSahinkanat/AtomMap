// The covered step of the lab entrance when the lab is reached from outside the flow. It runs while
// the entrance layer is fully opaque: it puts the old screen away, selects the map, mounts the flow
// and switches it to the lab. No DOM and no state here; main.ts passes its own functions in, so a
// test can record the order with fakes.

import type { MapSlug } from "../scenes/router";

export interface LabWayInDeps {
  leaveCode: () => void;
  selectMap: (slug: MapSlug) => void;
  clearHost: () => void;
  mount: () => void;
  setTop: (top: "flow") => void;
  setChrome: (on: boolean) => void;
  /** Called once to clear a pending Map_Switcher note. The result is dropped: no opening is played. */
  takeOpenSource: (slug: MapSlug, fromCard: boolean) => unknown;
  enterLab: () => void;
  setStep: (step: null) => void;
}

/** The `onCovered` body for `slug`. */
export function labWayIn(deps: LabWayInDeps, slug: MapSlug): () => void {
  return () => {
    deps.leaveCode();
    deps.selectMap(slug);
    deps.clearHost();
    deps.mount();
    deps.setTop("flow");
    deps.setChrome(false);
    deps.takeOpenSource(slug, false);
    deps.enterLab();
    deps.setStep(null);
  };
}
