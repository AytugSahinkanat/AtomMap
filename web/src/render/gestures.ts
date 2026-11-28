// Pointer gestures on the map (experience spec, Requirement 25.2, 25.7). Pure, no DOM: map.ts feeds
// it pointer events in canvas CSS px and acts on what it returns.
//
// One pointer: a press that moves less than TAP_PX in all is a tap, reported on release (so a
// pan never picks or edits anything). A longer move pans, but only while the map is zoomed in;
// at 1x the page scrolls instead (the canvas lets the browser have one-finger drags there).
// Two pointers: a pinch, reported as a zoom factor around their midpoint, and never a tap.

export const TAP_PX = 5;

export type GestureAction =
  | { kind: "none" }
  | { kind: "tap"; x: number; y: number }
  | { kind: "pan"; dx: number; dy: number }
  | { kind: "pinch"; factor: number; x: number; y: number; dx: number; dy: number };

const NONE: GestureAction = { kind: "none" };

interface Down {
  x: number;
  y: number;
  /** Where the pointer was at the last move (for the pan step). */
  lx: number;
  ly: number;
}

export interface Gestures {
  /** A pointer went down. `zoomed`: the map is zoomed in now (a one-finger drag may pan). */
  down(id: number, x: number, y: number, zoomed: boolean): GestureAction;
  move(id: number, x: number, y: number): GestureAction;
  /** Released: a tap when the pointer moved less than TAP_PX and no second pointer came. */
  up(id: number, x: number, y: number): GestureAction;
  /** The browser took the pointer (it scrolls the page) or it left: no tap. */
  cancel(id: number): void;
  /** True while a drag or a pinch moves the map. */
  readonly active: boolean;
}

export function createGestures(): Gestures {
  const pointers = new Map<number, Down>();
  let tapAllowed = false;
  let panning = false;
  let canPan = false;
  let pinchDist = 0;
  let pinchMid = { x: 0, y: 0 };

  const pair = (): [Down, Down] | null => {
    if (pointers.size !== 2) return null;
    const [a, b] = [...pointers.values()];
    return [a, b];
  };
  const dist = (a: Down, b: Down) => Math.hypot(a.lx - b.lx, a.ly - b.ly);
  const mid = (a: Down, b: Down) => ({ x: (a.lx + b.lx) / 2, y: (a.ly + b.ly) / 2 });

  return {
    down(id, x, y, zoomed) {
      pointers.set(id, { x, y, lx: x, ly: y });
      if (pointers.size === 1) {
        tapAllowed = true;
        panning = false;
        canPan = zoomed;
      } else {
        // A second finger: a pinch, never a tap.
        tapAllowed = false;
        panning = false;
        const p = pair();
        if (p) {
          pinchDist = dist(p[0], p[1]);
          pinchMid = mid(p[0], p[1]);
        }
      }
      return NONE;
    },
    move(id, x, y) {
      const d = pointers.get(id);
      if (!d) return NONE;
      const dx = x - d.lx;
      const dy = y - d.ly;
      d.lx = x;
      d.ly = y;
      const p = pair();
      if (p) {
        const nd = dist(p[0], p[1]);
        const nm = mid(p[0], p[1]);
        const factor = pinchDist > 0 && nd > 0 ? nd / pinchDist : 1;
        const out: GestureAction = { kind: "pinch", factor, x: nm.x, y: nm.y, dx: nm.x - pinchMid.x, dy: nm.y - pinchMid.y };
        pinchDist = nd;
        pinchMid = nm;
        return out;
      }
      if (pointers.size !== 1) return NONE;
      if (tapAllowed && Math.hypot(x - d.x, y - d.y) >= TAP_PX) tapAllowed = false;
      if (tapAllowed) return NONE;
      if (!canPan) return NONE;
      // The first step of a pan includes the moves made while it could still have been a tap.
      if (!panning) {
        panning = true;
        return { kind: "pan", dx: x - d.x, dy: y - d.y };
      }
      return { kind: "pan", dx, dy };
    },
    up(id, x, y) {
      const d = pointers.get(id);
      pointers.delete(id);
      if (!d) return NONE;
      const was = tapAllowed && pointers.size === 0 && Math.hypot(x - d.x, y - d.y) < TAP_PX;
      if (pointers.size === 0) {
        tapAllowed = false;
        panning = false;
      } else {
        // One finger of a pinch left: the other may pan on, but it is no tap any more.
        const rest = [...pointers.values()][0];
        rest.x = rest.lx;
        rest.y = rest.ly;
        tapAllowed = false;
        panning = true;
        canPan = true; // a pinch zoomed in; at 1x the pan clamp keeps the map still anyway
      }
      return was ? { kind: "tap", x: d.x, y: d.y } : NONE;
    },
    cancel(id) {
      pointers.delete(id);
      if (pointers.size === 0) {
        tapAllowed = false;
        panning = false;
      }
    },
    get active() {
      return panning || pointers.size === 2;
    },
  };
}
