// How_It_Works pictures, the inputs (experience spec, Requirement 32.3 and 32.4, task 24.2).
// Pure: which cafés each step draws, which of them are lit, the glow values, the scoreboard rows and
// the share bars. Every value is copied from the fixture or the checked How_File; none is typed in.

import { CARD_LABELS, CARD_ORDER, type EngineName } from "../scoreboard-model";
import type { FixtureFacts, HowFile } from "./data";

export interface DrawPoint {
  id: string;
  x: number;
  y: number;
}

/** The parts of the Kadıköy fixture the pictures draw. */
export interface Drawable {
  r: number;
  points: DrawPoint[];
  edges: [string, string][];
  streets: [number, number][][];
}

const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** Read the drawable parts of the checked fixture, or null when its shape is not as expected. */
export function toDrawable(fixture: FixtureFacts): Drawable | null {
  const f = fixture as unknown as { r: number; points: unknown[]; walking_edges: unknown[]; streets?: unknown };
  if (!Array.isArray(f.points) || !Array.isArray(f.walking_edges) || !Array.isArray(f.streets)) return null;
  const points: DrawPoint[] = [];
  for (const p of f.points as { id?: unknown; x?: unknown; y?: unknown }[]) {
    if (typeof p?.id !== "string" || !num(p.x) || !num(p.y)) return null;
    points.push({ id: p.id, x: p.x, y: p.y });
  }
  const edges: [string, string][] = [];
  for (const e of f.walking_edges) {
    if (!Array.isArray(e) || typeof e[0] !== "string" || typeof e[1] !== "string") return null;
    edges.push([e[0], e[1]]);
  }
  const streets: [number, number][][] = [];
  for (const line of f.streets) {
    if (!Array.isArray(line)) return null;
    const out: [number, number][] = [];
    for (const c of line) {
      if (!Array.isArray(c) || !num(c[0]) || !num(c[1])) return null;
      out.push([c[0], c[1]]);
    }
    streets.push(out);
  }
  return { r: f.r, points, edges, streets };
}

export interface ScoreRow {
  key: EngineName;
  label: string;
  total: number;
}

export interface ShareBar {
  key: EngineName;
  label: string;
  /** Percent as the How_File holds it (equal to results.json), 0 to 100. */
  share: number;
  /** "100%", "0%". Always present. */
  text: string;
}

export interface PictureInputs {
  step: 1 | 2 | 3 | 4;
  /** Ids drawn as points, in fixture order. */
  drawn: string[];
  /** Ids drawn lit: the group's atoms (step 02) or the picks of atoms + rules (steps 03 and 04). */
  lit: string[];
  /** Step 02 only: the real frequency of each atom, 0 to 1. The glow equals it. */
  glow: Record<string, number>;
  /** Step 02 only: the ids whose box the picture is zoomed to. */
  zoomIds: string[];
  streets: boolean;
  edges: boolean;
  /** Step 03: the four plans in the Scoreboard's order with their totals. */
  rows: ScoreRow[];
  /** Step 04: the four Quantum_Shares in the Scoreboard's order, zeros included. */
  bars: ShareBar[];
}

/** What a step draws. The step 02 glow values are copied from the group's `freq`. */
export function pictureInputs(step: 1 | 2 | 3 | 4, how: HowFile, fx: Drawable): PictureInputs {
  const drawn = fx.points.map((p) => p.id);
  const base: PictureInputs = { step, drawn, lit: [], glow: {}, zoomIds: [], streets: true, edges: true, rows: [], bars: [] };
  switch (step) {
    case 1:
      return base;
    case 2: {
      const glow: Record<string, number> = {};
      for (const id of how.group.ids) glow[id] = how.group.freq[id];
      return { ...base, lit: [...how.group.ids], glow, zoomIds: [...how.group.ids], edges: false };
    }
    case 3:
      return {
        ...base,
        lit: [...how.plans.Hybrid.picks],
        rows: CARD_ORDER.map((key) => ({ key, label: CARD_LABELS[key], total: how.plans[key].total })),
      };
    case 4:
      return {
        ...base,
        lit: [...how.plans.Hybrid.picks],
        bars: CARD_ORDER.map((key) => ({ key, label: CARD_LABELS[key], share: how.plans[key].share, text: `${how.plans[key].share}%` })),
      };
  }
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Room kept at the top for the "A REAL RUN" label on steps 02 to 04. */
export const TOP_INSET = 44;
export const BOARD_W = 232;
export const BOARD_H = 132;
export const BARS_H = 128;

/** Where the map goes in the stage, and where the bars go on step 04. */
export function layoutFor(step: 1 | 2 | 3 | 4, w: number, h: number): { map: Rect; bars: Rect | null } {
  const top = step === 1 ? 0 : TOP_INSET;
  if (step === 3) {
    return w >= 560
      ? { map: { x: 0, y: top, w: Math.max(1, w - BOARD_W), h: Math.max(1, h - top) }, bars: null }
      : { map: { x: 0, y: top, w, h: Math.max(1, h - top - BOARD_H) }, bars: null };
  }
  if (step === 4) {
    const mapH = Math.max(1, h - top - BARS_H);
    return { map: { x: 0, y: top, w, h: mapH }, bars: { x: 0, y: top + mapH, w, h: BARS_H } };
  }
  return { map: { x: 0, y: top, w, h: Math.max(1, h - top) }, bars: null };
}
