// The Map_Opening (experience spec, Requirement 35): the plan, pure. No canvas, no DOM.
//
// Screen space at the fit view. c is the centre of the map box, dmax the largest distance of a
// Point or of a street or wall midpoint from c. Times are in seconds from the start.
//   background: a circle around c grows from 0 to dmax over 0 to 0.7 s (ease-out);
//   Point p:    starts at 0.6 + 0.5 d(p, c) / dmax; the dot fades in over 0.2 s; a teal ring grows
//               from 4 to 14 px and fades from 0.6 to 0 over 0.6 s, so the last ring ends at 1.7 s;
//   edges:      all at once, alpha 0 to 1 over 1.25 to 1.65 s.

import type { OpenSource } from "../scenes/map-switcher";
import type { MapSlug } from "../scenes/router";

export const BG_END_S = 0.7;
export const POINT_START_S = 0.6;
export const POINT_SPREAD_S = 0.5;
export const DOT_FADE_S = 0.2;
export const RING_S = 0.6;
export const RING_R0 = 4;
export const RING_R1 = 14;
export const RING_ALPHA0 = 0.6;
export const EDGE_START_S = 1.25;
export const EDGE_END_S = 1.65;
/** The whole Map_Opening. */
export const OPENING_END_S = 1.7;

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const easeOut = (u: number): number => 1 - Math.pow(1 - clamp01(u), 3);

export interface OpeningPlan {
  cx: number;
  cy: number;
  /** The largest distance of a Point or a background midpoint from the centre (0 when there is none). */
  dmax: number;
  /** When each Point starts, in seconds. */
  starts: Float64Array;
}

/** What the dynamic layer draws at one moment: per Point, the dot alpha and the ring (radius, alpha). */
export interface OpeningFrame {
  alpha: Float32Array;
  ringR: Float32Array;
  ringA: Float32Array;
}

/**
 * `xy`: the Points as x,y pairs. `bgXy`: the midpoints of the street segments or walls as x,y pairs
 * (empty when the map has none).
 */
export function makePlan(xy: ArrayLike<number>, bgXy: ArrayLike<number>, cx: number, cy: number): OpeningPlan {
  const n = Math.floor(xy.length / 2);
  const dist = (arr: ArrayLike<number>, i: number): number => Math.hypot(arr[2 * i] - cx, arr[2 * i + 1] - cy);
  let dmax = 0;
  for (let i = 0; i < n; i++) dmax = Math.max(dmax, dist(xy, i));
  for (let i = 0; i < Math.floor(bgXy.length / 2); i++) dmax = Math.max(dmax, dist(bgXy, i));
  const starts = new Float64Array(n);
  for (let i = 0; i < n; i++) starts[i] = POINT_START_S + (dmax > 0 ? (POINT_SPREAD_S * dist(xy, i)) / dmax : 0);
  return { cx, cy, dmax, starts };
}

/** The radius of the background circle at time t. */
export function backgroundRadius(plan: OpeningPlan, t: number): number {
  return plan.dmax * easeOut(t / BG_END_S);
}

/** From 0.7 s on the whole background is drawn, with no circle (nothing of it is cut off). */
export const backgroundFull = (t: number): boolean => t >= BG_END_S;

export const edgeAlpha = (t: number): number => clamp01((t - EDGE_START_S) / (EDGE_END_S - EDGE_START_S));

export const dotAlpha = (plan: OpeningPlan, i: number, t: number): number => clamp01((t - plan.starts[i]) / DOT_FADE_S);

/** The ring of Point i at time t, or null before it starts and after it ends. */
export function ringAt(plan: OpeningPlan, i: number, t: number): { r: number; a: number } | null {
  const u = (t - plan.starts[i]) / RING_S;
  // 1e-9: the sum 0.6 + 0.5 + 0.6 is 1.7000000000000002 in floating point, and the last ring ends at 1.7 s.
  if (u < 0 || u >= 1 - 1e-9) return null;
  return { r: RING_R0 + (RING_R1 - RING_R0) * easeOut(u), a: RING_ALPHA0 * (1 - u) };
}

export const openingDone = (t: number): boolean => t >= OPENING_END_S;

export function makeFrame(n: number): OpeningFrame {
  return { alpha: new Float32Array(n), ringR: new Float32Array(n), ringA: new Float32Array(n) };
}

/** Fill `out` for time t. A Point that has not started has alpha 0 and no ring. */
export function fillFrame(plan: OpeningPlan, t: number, out: OpeningFrame): void {
  for (let i = 0; i < plan.starts.length; i++) {
    out.alpha[i] = dotAlpha(plan, i, t);
    const ring = ringAt(plan, i, t);
    out.ringR[i] = ring ? ring.r : 0;
    out.ringA[i] = ring ? ring.a : 0;
  }
}

// ---- when it plays (Requirement 35.4, 35.8) ----

/**
 * True when the Map_Opening plays for this map now. It plays the first time a map opens in a visit
 * from a card or from the Map_Switcher, and never from an address or with reduced motion. Every
 * opening of the map is noted, so a later one never plays. `opened` is the visit's memory.
 */
export function shouldPlayOpening(opened: Set<MapSlug>, slug: MapSlug, source: OpenSource, reducedMotion: boolean): boolean {
  const first = !opened.has(slug);
  opened.add(slug);
  return first && source !== "address" && !reducedMotion;
}

// ---- skip (Requirement 35.5) ----

/** How long after a skipping press the click that belongs to it is still swallowed. */
export const CLICK_WINDOW_MS = 600;

export type SkipVerdict = "skip" | "swallow" | "pass";

/**
 * The skip as a state machine, with no DOM. While the Map_Opening plays, a press or a key (not Tab
 * or Shift) skips it. The press's own pointerup and click are swallowed afterwards, so the gesture
 * machine never sees it and no Point is picked. A key does nothing else.
 */
export interface SkipMachine {
  start(): void;
  /** The Map_Opening ended by itself or was ended by the app. */
  stop(): void;
  readonly playing: boolean;
  pointerDown(pointerId: number, now: number): SkipVerdict;
  pointerUp(pointerId: number, now: number): SkipVerdict;
  click(now: number): SkipVerdict;
  key(key: string): SkipVerdict;
  /** A wheel or pinch at the fit view skips; it is not swallowed. */
  gesture(): SkipVerdict;
}

export function createSkipMachine(): SkipMachine {
  let playing = false;
  const down = new Set<number>();
  let clickUntil = -Infinity;
  return {
    start() {
      playing = true;
      down.clear();
      clickUntil = -Infinity;
    },
    stop() {
      playing = false;
    },
    get playing() {
      return playing;
    },
    pointerDown(id, _now) {
      if (playing) {
        playing = false;
        down.add(id);
        clickUntil = Infinity; // until the pointerup says when
        return "skip";
      }
      // A new press ends any older swallowing.
      down.clear();
      clickUntil = -Infinity;
      return "pass";
    },
    pointerUp(id, now) {
      if (!down.has(id)) return "pass";
      down.delete(id);
      clickUntil = now + CLICK_WINDOW_MS;
      return "swallow";
    },
    click(now) {
      if (clickUntil === Infinity || now <= clickUntil) {
        // Only one click belongs to a press.
        clickUntil = -Infinity;
        return "swallow";
      }
      return "pass";
    },
    key(key) {
      if (!playing || key === "Tab" || key === "Shift") return "pass";
      playing = false;
      return "skip";
    },
    gesture() {
      if (!playing) return "pass";
      playing = false;
      return "skip";
    },
  };
}

// ---- frame times for the layout check (task 28.2) ----

/** True when the page asks for the frame times: `?openingFrames` in the address, or the global set. */
export function recordsFrames(search: string, flag: unknown): boolean {
  return flag === true || /(^|[?&])openingFrames(=|&|$)/.test(search);
}

/** The 95th percentile (nearest rank) of the frame times; 0 for none. */
export function p95(deltas: readonly number[]): number {
  if (deltas.length === 0) return 0;
  const s = [...deltas].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.ceil(0.95 * s.length) - 1)];
}

/** The rule fixed in the design: the p95 frame time of the Kadıköy Map_Opening at 1366 x 768. */
export const FRAME_P95_MAX_MS = 25;
