// Keeps the lab's map details (the r note, read-only r, r value) in step with the loaded map.
// When the lab is reached from outside the flow, enterLab runs while the map data (the place
// fixture, the hall) may still be loading. The lab then shows the details of a map that is not
// there yet. The fix: the lab view updates itself once, when the data arrives (lab-entrance-fix-2
// spec). No DOM here; map.ts passes its own functions in, so a test can record the order.
export interface LabMapDetails {
  title: string;
  r: number;
  readOnly: boolean;
  /** Replaces the walking note on a read-only r (Billboards). */
  note?: string;
}
export interface LabMapSyncDeps {
  /** The loaded map data, or null while it loads. A new object means new data. */
  data: () => object | null;
  /** The details of the map as it is now (read at call time, never cached). */
  details: () => LabMapDetails;
  setMap: (d: LabMapDetails) => void;
  /** Put the map's r into the r field. Called only on arrival, and only while no Lab_Run owns the field. */
  setR: (r: number) => void;
  inLab: () => boolean;
  /** False when a run on screen already set the r field. */
  mayChangeR: () => boolean;
}
export interface LabMapSync {
  /** The lab opened: show what is known now. */
  enter(): void;
  /** Call on every state change; it acts once per new map data, and only inside the lab. */
  changed(): void;
}
export function createLabMapSync(deps: LabMapSyncDeps): LabMapSync {
  let shownFor: object | null = null;
  return {
    enter() {
      shownFor = deps.data();
      deps.setMap(deps.details());
    },
    changed() {
      if (!deps.inLab()) return;
      const d = deps.data();
      if (d === null || d === shownFor) return;
      shownFor = d;
      const now = deps.details();
      deps.setMap(now);
      if (deps.mayChangeR()) deps.setR(now.r);
    },
  };
}
