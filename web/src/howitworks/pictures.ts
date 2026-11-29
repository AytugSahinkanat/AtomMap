// How_It_Works pictures, the inputs (experience spec, Requirement 32.3 and 32.4, task 24.2).
// Pure: which cafés each step draws, which of them are lit, the glow values, the scoreboard rows and
// the share bars. Every value is copied from the fixture or the checked How_File; none is typed in.

import { CARD_LABELS, CARD_ORDER, type EngineName } from "../scoreboard-model";
import { fitView, toScreenX, toScreenY, type StaticScene, type View } from "../render/static-layer";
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

/** Step 02: metres of street kept around the group's box, so the atoms are far apart and the streets give context. */
export const ZOOM_PAD_M = 24;
export const LABEL_FONT_PX = 11;
/** The drawn radius of a lit atom and of a dim café, in CSS pixels (draw.ts uses these too). */
export const LIT_R = 5;
export const DIM_R = 1.8;
const LABEL_GAP = 2;

/** The view of step 02: the box of the zoomed atoms plus ZOOM_PAD_M on each side. Same data, only the view. */
export function zoomBounds(fx: Drawable, ids: readonly string[]): { minX: number; minY: number; maxX: number; maxY: number } | null {
  const byId = new Map(fx.points.map((p) => [p.id, p]));
  const zs = ids.map((id) => byId.get(id)).filter((p): p is DrawPoint => p !== undefined);
  if (zs.length === 0) return null;
  const xs = zs.map((p) => p.x);
  const ys = zs.map((p) => p.y);
  return { minX: Math.min(...xs) - ZOOM_PAD_M, minY: Math.min(...ys) - ZOOM_PAD_M, maxX: Math.max(...xs) + ZOOM_PAD_M, maxY: Math.max(...ys) + ZOOM_PAD_M };
}

export interface LabelBox extends Rect {
  id: string;
  text: string;
}

export interface Step2Geometry {
  map: Rect;
  view: View;
  /** Lit atoms, in map-rect pixels. */
  atoms: { id: string; x: number; y: number }[];
  /** The frequency labels, in map-rect pixels. */
  labels: LabelBox[];
}

const hit = (a: Rect, b: Rect): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const around = (x: number, y: number, r: number): Rect => ({ x: x - r, y: y - r, w: 2 * r, h: 2 * r });

/**
 * Where the step 02 atoms and their frequency labels fall, in the pixels of the map rectangle. Each
 * label (in the group's order) tries a fixed list of offsets and takes the first with no overlap with an
 * earlier label, a lit atom, a dim café or the rectangle's edge; when none is free of dim cafés it takes the
 * first free of everything else. `measure(text)` is the text width in px of the font the draw uses.
 */
export function step2Geometry(inp: PictureInputs, fx: Drawable, w: number, h: number, measure: (text: string) => number): Step2Geometry {
  const { map } = layoutFor(2, w, h);
  const bounds = zoomBounds(fx, inp.zoomIds);
  const scene: StaticScene = { points: fx.points, edges: [], streets: fx.streets, ...(bounds ? { bounds } : {}) };
  const view = fitView(scene, map.w, map.h);
  const byId = new Map(fx.points.map((p) => [p.id, p]));
  const atoms: Step2Geometry["atoms"] = [];
  for (const id of inp.lit) {
    const p = byId.get(id);
    if (p) atoms.push({ id, x: toScreenX(view, p.x), y: toScreenY(view, p.y) });
  }
  const litSet = new Set(inp.lit);
  const dims: Rect[] = [];
  for (const id of inp.drawn) {
    const p = byId.get(id);
    if (!p || litSet.has(id)) continue;
    const x = toScreenX(view, p.x);
    const y = toScreenY(view, p.y);
    if (x > -DIM_R && y > -DIM_R && x < map.w + DIM_R && y < map.h + DIM_R) dims.push(around(x, y, DIM_R));
  }
  const hard: Rect[] = atoms.map((a) => around(a.x, a.y, LIT_R + LABEL_GAP));
  const inside = (b: Rect): boolean => b.x >= LABEL_GAP && b.y >= LABEL_GAP && b.x + b.w <= map.w - LABEL_GAP && b.y + b.h <= map.h - LABEL_GAP;
  // [dx, dy]: -1 left or up, 1 right or down, 0 centred. Up-right is first (the original place).
  const dirs: [number, number][] = [[1, -1], [-1, -1], [1, 1], [-1, 1], [0, -1], [0, 1], [1, 0], [-1, 0]];
  const labels: LabelBox[] = [];
  for (const a of atoms) {
    const text = (inp.glow[a.id] ?? 0).toFixed(2);
    const tw = measure(text);
    const th = LABEL_FONT_PX + 2;
    let best: Rect | null = null;
    let fallback: Rect | null = null;
    for (const d of [8, 14, 22, 30]) {
      for (const [dx, dy] of dirs) {
        const b: Rect = { x: dx > 0 ? a.x + d : dx < 0 ? a.x - d - tw : a.x - tw / 2, y: dy > 0 ? a.y + d : dy < 0 ? a.y - d - th : a.y - th / 2, w: tw, h: th };
        const padded: Rect = { x: b.x - LABEL_GAP, y: b.y - LABEL_GAP, w: b.w + 2 * LABEL_GAP, h: b.h + 2 * LABEL_GAP };
        if (!inside(b) || hard.some((r) => hit(padded, r)) || labels.some((l) => hit(padded, l))) continue;
        fallback ??= b;
        if (!dims.some((r) => hit(padded, r))) {
          best = b;
          break;
        }
      }
      if (best) break;
    }
    const b = best ?? fallback ?? { x: Math.max(LABEL_GAP, Math.min(a.x + 8, map.w - tw - LABEL_GAP)), y: Math.max(LABEL_GAP, a.y - 8 - th), w: tw, h: th };
    labels.push({ id: a.id, text, ...b });
  }
  return { map, view, atoms, labels };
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
