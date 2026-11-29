// Following an atom in the Hero_Ring (experience spec, Requirement 30). The state and the choices
// are here without a DOM, so they can be tested; `scenes/hero.ts` only draws them and listens.
// Every number comes from the Hero_Shots (`replay.ts`).

import { followAnnouncement, followCaption, followSequence, followStats, frame, neighbours, type HeroShots } from "./replay";

/** A mouse selects the nearest atom within this many CSS pixels. */
export const SELECT_RADIUS_PX = 18;
/** A touch that moves less than this many CSS pixels is a tap. */
export const TAP_SLOP_PX = 5;

/** The index of the atom nearest to (x, y) within `radius`, or null. */
export function nearestAtom(points: readonly { x: number; y: number }[], x: number, y: number, radius = SELECT_RADIUS_PX): number | null {
  let best: number | null = null;
  let bestD = Infinity;
  for (let i = 0; i < points.length; i++) {
    const d = Math.hypot(points[i].x - x, points[i].y - y);
    if (d <= radius && d < bestD) {
      best = i;
      bestD = d;
    }
  }
  return best;
}

/** A tap on an atom follows it, a second tap on the same atom stops; a tap on an empty spot changes nothing. */
export function tapTarget(current: number | null, hit: number | null): number | null {
  if (hit === null) return current;
  return hit === current ? null : hit;
}

/**
 * Whether a new selection plays its shots. It does once the replay has started or ended, unless the
 * visitor paused it with the button. Reaching the end is not a pause. Reduced motion never plays.
 */
export function playsOnSelect(s: { started: boolean; ended: boolean; pausedByVisitor: boolean; reduced: boolean }): boolean {
  if (s.reduced || s.pausedByVisitor) return false;
  return s.started || s.ended;
}

export type KeyResult = { kind: "select"; atom: number } | { kind: "stop" } | null;

/** Left and Up go to the previous atom, Right and Down to the next, around the ring. The first arrow selects atom 1. */
export function keyTarget(current: number | null, key: string, n: number): KeyResult {
  if (key === "Escape") return { kind: "stop" };
  const back = key === "ArrowLeft" || key === "ArrowUp";
  const forward = key === "ArrowRight" || key === "ArrowDown";
  if (!back && !forward) return null;
  if (current === null) return { kind: "select", atom: 0 };
  return { kind: "select", atom: (((current + (back ? -1 : 1)) % n) + n) % n };
}

export interface FollowView {
  /** The followed atom, counted from 0. */
  atom: number;
  title: string;
  caption: string;
  /** Followed shots shown so far. */
  shown: number;
  /** All followed shots. */
  count: number;
  /** Per atom: the share of the shown followed shots in which it was lit (0 before the first shot). */
  shares: number[];
  /** Per atom: lit in the shot just shown. */
  lit: boolean[];
  /** The two neighbours, counted from 0. */
  neighbours: [number, number];
}

export interface FollowState {
  readonly atom: number | null;
  /** Select atom k. Returns the announcement, or null when k was already followed. */
  select(k: number): string | null;
  stop(): void;
  /** Show the next followed shot. False when there is none left. */
  step(): boolean;
  /** True when every followed shot has been shown (also when there are none). */
  done(): boolean;
  /** Start the followed replay again from its first shot. */
  restart(): void;
  view(): FollowView | null;
}

export function createFollowState(file: HeroShots, reduced: boolean): FollowState {
  const n = file.positions_um.length;
  const total = file.shots.length;
  let atom: number | null = null;
  let seq: number[] = [];
  let shown = 0;

  const first = (): number => (reduced ? seq.length : Math.min(1, seq.length));

  return {
    get atom() {
      return atom;
    },
    select(k) {
      if (!Number.isInteger(k) || k < 0 || k >= n || k === atom) return null;
      atom = k;
      seq = followSequence(file, k);
      shown = first();
      return followAnnouncement(file, k);
    },
    stop() {
      atom = null;
      seq = [];
      shown = 0;
    },
    step() {
      if (atom === null || shown >= seq.length) return false;
      shown++;
      return true;
    },
    done() {
      return atom === null || shown >= seq.length;
    },
    restart() {
      shown = first();
    },
    view() {
      if (atom === null) return null;
      const f = frame(file, seq, shown);
      const { lit, withNeighbour } = followStats(file, atom);
      const [a, c] = neighbours(atom, n);
      return {
        atom,
        title: `when atom ${atom + 1} lit up`,
        caption: followCaption({ atom: atom + 1, lit, total, replayed: shown, neighbours: [a + 1, c + 1], withNeighbour, reduced }),
        shown,
        count: seq.length,
        shares: f.counts.map((x) => (shown === 0 ? 0 : x / shown)),
        lit: f.lit,
        neighbours: [a, c],
      };
    },
  };
}

/** Apply a key to the state. `handled` says whether the page should stop the key's default action. */
export function applyKey(state: FollowState, key: string, n: number): { handled: boolean; announcement: string | null } {
  const r = keyTarget(state.atom, key, n);
  if (!r) return { handled: false, announcement: null };
  if (r.kind === "stop") {
    const was = state.atom !== null;
    state.stop();
    return { handled: was, announcement: null };
  }
  return { handled: true, announcement: state.select(r.atom) };
}
