// The Atom_Picture (code spec, Requirement 5.2; design.md "Code area"): what show_atoms draws.
// Teal atoms in µm, the glow is how often each one lit up (0 to 1, like the map), the atom
// numbers next to the dots, and thin lines between atoms closer than the distance the code gives.
// No blockade circles: at our pulse they would claim a blockade that is not there.
// DOM and SVG only, every text through textContent. `layoutAtoms` is pure and tested.

export const PICTURE_W = 320;
export const PICTURE_H = 220;
const PAD = 26;
const DOT_R = 4.5;
const GLOW_R = 16;
const TEAL = "#5dcaa5";
const MUTED = "#8f8cb8";
const TEXT = "#e8e6f5";
const SVG_NS = "http://www.w3.org/2000/svg";

export interface PlacedAtom {
  /** The atom number shown next to the dot (counts from 0, as in the code's list). */
  index: number;
  x: number;
  y: number;
  /** How often it lit up, 0 to 1, or null when the code gave no frequencies. */
  glow: number | null;
}

export interface AtomLayout {
  atoms: PlacedAtom[];
  /** Pairs [i, j] with i < j whose distance in µm is strictly less than the blockade. */
  pairs: [number, number][];
  /** Pixels per µm (0 when there is nothing to scale). */
  scale: number;
}

/** Every pair (i < j) closer than `blockadeUm` (strictly). Null, zero or a bad number gives none. */
export function closePairs(positions: readonly (readonly [number, number])[], blockadeUm: number | null): [number, number][] {
  const out: [number, number][] = [];
  if (blockadeUm === null || !Number.isFinite(blockadeUm) || blockadeUm <= 0) return out;
  for (let i = 0; i < positions.length; i++) {
    for (let j = i + 1; j < positions.length; j++) {
      const d = Math.hypot(positions[i][0] - positions[j][0], positions[i][1] - positions[j][1]);
      if (d < blockadeUm) out.push([i, j]);
    }
  }
  return out;
}

/** Scale the atoms (µm) to fit the box with the same scale on both axes; y points up as in the plane. */
export function layoutAtoms(
  positions: readonly (readonly [number, number])[],
  freq: readonly number[] | null,
  blockadeUm: number | null,
  width = PICTURE_W,
  height = PICTURE_H,
  pad = PAD,
): AtomLayout {
  const n = positions.length;
  if (n === 0) return { atoms: [], pairs: [], scale: 0 };
  const xs = positions.map((p) => p[0]);
  const ys = positions.map((p) => p[1]);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const spanX = maxX - minX;
  const spanY = maxY - minY;
  const availW = Math.max(1, width - 2 * pad);
  const availH = Math.max(1, height - 2 * pad);
  const scale = spanX === 0 && spanY === 0 ? 0 : Math.min(spanX === 0 ? Infinity : availW / spanX, spanY === 0 ? Infinity : availH / spanY);
  const cx = width / 2 - ((minX + maxX) / 2) * scale;
  const cy = height / 2 + ((minY + maxY) / 2) * scale;
  const atoms = positions.map((p, i): PlacedAtom => {
    const f = freq?.[i];
    return {
      index: i,
      x: p[0] * scale + cx,
      y: cy - p[1] * scale,
      glow: f === undefined || !Number.isFinite(f) ? null : Math.min(1, Math.max(0, f)),
    };
  });
  return { atoms, pairs: closePairs(positions, blockadeUm), scale };
}

/** The label under the picture, or null when the code gave no distance. */
export function linesLabel(blockadeUm: number | null): string | null {
  return blockadeUm === null ? null : `lines: closer than ${blockadeUm.toFixed(1)} µm`;
}

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** The accessible description: the number of atoms, the lines, the glow. */
export function pictureDescription(atoms: number, lines: number, hasGlow: boolean, blockadeUm: number | null): string {
  if (atoms === 0) return "No atoms to draw.";
  const parts = [`${plural(atoms, "atom", "atoms")} drawn in µm`];
  parts.push(blockadeUm === null ? "no lines, because the code gave no distance" : `${plural(lines, "line", "lines")} between atoms closer than ${blockadeUm.toFixed(1)} µm`);
  parts.push(hasGlow ? "the glow is how often each atom lit up in the simulation" : "no glow, because the code gave no frequencies");
  return `${parts.join("; ")}.`;
}

function svg<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}): SVGElementTagNameMap[K] {
  const e = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  return e;
}

let counter = 0;

export function createAtomPicture(
  positions: readonly (readonly [number, number])[],
  freq: readonly number[] | null,
  blockadeUm: number | null,
): HTMLElement {
  const layout = layoutAtoms(positions, freq, blockadeUm);
  const id = `atom-picture-${++counter}`;
  const hasGlow = freq !== null && layout.atoms.some((a) => a.glow !== null);

  const fig = document.createElement("figure");
  fig.className = "atom-picture";
  const root = svg("svg", { viewBox: `0 0 ${PICTURE_W} ${PICTURE_H}`, role: "img", class: "atom-picture-svg" });
  root.setAttribute("aria-labelledby", `${id}-t ${id}-d`);
  const title = svg("title", { id: `${id}-t` });
  title.textContent = "Atom picture (simulation)";
  const desc = svg("desc", { id: `${id}-d` });
  const description = pictureDescription(layout.atoms.length, layout.pairs.length, hasGlow, blockadeUm);
  desc.textContent = description;

  const defs = svg("defs");
  const grad = svg("radialGradient", { id: `${id}-g` });
  grad.append(
    svg("stop", { offset: "0", "stop-color": TEAL, "stop-opacity": 0.6 }),
    svg("stop", { offset: "0.5", "stop-color": TEAL, "stop-opacity": 0.22 }),
    svg("stop", { offset: "1", "stop-color": TEAL, "stop-opacity": 0 }),
  );
  defs.append(grad);
  root.append(title, desc, defs);

  const lines = svg("g", { stroke: MUTED, "stroke-width": 0.8, "stroke-opacity": 0.7 });
  for (const [i, j] of layout.pairs) {
    const a = layout.atoms[i];
    const b = layout.atoms[j];
    lines.append(svg("line", { x1: a.x.toFixed(2), y1: a.y.toFixed(2), x2: b.x.toFixed(2), y2: b.y.toFixed(2) }));
  }
  root.append(lines);

  for (const a of layout.atoms) {
    const g = svg("g");
    if (a.glow !== null && a.glow > 0) {
      g.append(svg("circle", { cx: a.x.toFixed(2), cy: a.y.toFixed(2), r: GLOW_R, fill: `url(#${id}-g)`, opacity: a.glow.toFixed(3) }));
    }
    g.append(svg("circle", { cx: a.x.toFixed(2), cy: a.y.toFixed(2), r: DOT_R, fill: TEAL }));
    const label = svg("text", {
      x: (a.x + DOT_R + 3).toFixed(2),
      y: (a.y - DOT_R - 1).toFixed(2),
      fill: TEXT,
      "font-size": 10,
      "font-family": "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
    });
    label.textContent = String(a.index);
    g.append(label);
    root.append(g);
  }

  const cap = document.createElement("figcaption");
  cap.className = "atom-picture-cap";
  const label = linesLabel(blockadeUm);
  const bits = [`${plural(layout.atoms.length, "atom", "atoms")}, simulation`];
  if (hasGlow) bits.push("glow: how often each lit up");
  if (label) bits.push(label);
  cap.textContent = bits.join(" · ");
  fig.append(root, cap);
  return fig;
}
