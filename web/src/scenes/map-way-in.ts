// The covered step of the map entrance, and the rule for when it plays (experience spec, the way into a
// map). No DOM and no state here; main.ts passes its own functions in, so a test can record the order.
import type { MapSlug } from "./router";
export type Top = "none" | "page" | "flow" | "code";
export interface MapWayFacts {
  /** What is on screen now. */
  top: Top;
  /** The map was opened by a click on a Map_Card (it has its own Container_Transform). */
  card: boolean;
  /** The address is a lab address (it plays the lab entrance only). */
  lab: boolean;
  reducedMotion: boolean;
}
/**
 * The entrance plays for a way into a map from outside the map flow that has no card under the click:
 * home's buttons and path strip, the nav, an address or a fresh load. Not for a card, not inside the flow
 * (map, run, results, the Map_Switcher), not for a lab address, not with reduced motion.
 */
export function playsMapEntrance(f: MapWayFacts): boolean {
  return !f.reducedMotion && !f.card && !f.lab && f.top !== "flow";
}
export interface MapWayInDeps {
  leaveCode: () => void;
  selectMap: (slug: MapSlug) => void;
  clearHost: () => void;
  mount: () => void;
  setTop: (top: "flow") => void;
  setStep: (step: "map") => void;
  setChrome: (on: boolean) => void;
  /** A new scene starts at the top of the page, not where the page before it was scrolled to. */
  toTop: () => void;
  /** Lay the map out now that it is mounted. */
  relayout: () => void;
}
/** The `onCovered` body for `slug`: the map scene is put in place here, and nowhere else. */
export function mapWayIn(deps: MapWayInDeps, slug: MapSlug): () => void {
  return () => {
    deps.leaveCode();
    deps.selectMap(slug);
    deps.clearHost();
    deps.mount();
    deps.setTop("flow");
    deps.setStep("map");
    deps.setChrome(false);
    deps.toTop();
    deps.relayout();
  };
}