// How_It_Works pictures, the drawing (task 24.2). Each step is drawn once into its own transparent
// canvas (the .plate shows through) and kept. Streets and lines use the app's own static-layer drawing.
// Canvas text is JetBrains Mono. Only real frequencies glow.

import { drawStaticScene, fitView, toScreenX, toScreenY, type StaticScene } from "../render/static-layer";
import { GLOW_COLOUR, GREY_COLOUR, TEXT_COLOUR } from "../render/sprites";
import { layoutFor, type Drawable, type PictureInputs } from "./pictures";

export const MONO = '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
const TRACK = "rgba(143, 140, 184, 0.22)";

function rgba(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

/** Draw one step into a 2D context already scaled to CSS pixels. */
export function drawPicture(ctx: CanvasRenderingContext2D, inp: PictureInputs, fx: Drawable, w: number, h: number): void {
  ctx.clearRect(0, 0, w, h);
  const { map, bars } = layoutFor(inp.step, w, h);
  const byId = new Map(fx.points.map((p) => [p.id, p]));
  const scene: StaticScene = {
    points: fx.points,
    edges: inp.edges ? fx.edges : [],
    streets: inp.streets ? fx.streets : undefined,
  };
  if (inp.zoomIds.length > 0) {
    const zs = inp.zoomIds.map((id) => byId.get(id)).filter((p): p is NonNullable<typeof p> => p !== undefined);
    const xs = zs.map((p) => p.x);
    const ys = zs.map((p) => p.y);
    const pad = fx.r;
    scene.bounds = { minX: Math.min(...xs) - pad, minY: Math.min(...ys) - pad, maxX: Math.max(...xs) + pad, maxY: Math.max(...ys) + pad };
  }

  ctx.save();
  ctx.translate(map.x, map.y);
  ctx.beginPath();
  ctx.rect(0, 0, map.w, map.h);
  ctx.clip();
  const view = fitView(scene, map.w, map.h);
  drawStaticScene(ctx, scene, view, map.w, map.h);

  const lit = new Set(inp.lit);
  // The others, dim.
  ctx.fillStyle = "rgba(143, 140, 184, 0.7)";
  ctx.beginPath();
  const dim = inp.step === 1 ? 2.2 : 1.8;
  for (const id of inp.drawn) {
    if (lit.has(id)) continue;
    const p = byId.get(id);
    if (!p) continue;
    const x = toScreenX(view, p.x);
    const y = toScreenY(view, p.y);
    ctx.moveTo(x + dim, y);
    ctx.arc(x, y, dim, 0, Math.PI * 2);
  }
  ctx.fill();

  if (inp.step === 2) {
    // The glow is the real frequency. A frequency of 0 has no glow.
    for (const id of inp.lit) {
      const p = byId.get(id);
      if (!p) continue;
      const f = inp.glow[id] ?? 0;
      const x = toScreenX(view, p.x);
      const y = toScreenY(view, p.y);
      if (f > 0) {
        const r = 30;
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, rgba(GLOW_COLOUR, 0.55 * f));
        g.addColorStop(0.5, rgba(GLOW_COLOUR, 0.22 * f));
        g.addColorStop(1, rgba(GLOW_COLOUR, 0));
        ctx.fillStyle = g;
        ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
      }
      ctx.fillStyle = GLOW_COLOUR;
      ctx.beginPath();
      ctx.arc(x, y, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = TEXT_COLOUR;
      ctx.font = `400 11px ${MONO}`;
      ctx.textBaseline = "middle";
      ctx.fillText(f.toFixed(2), x + 9, y - 10);
    }
  } else {
    // Picks: solid teal, no glow (nothing here is a frequency).
    ctx.fillStyle = GLOW_COLOUR;
    ctx.beginPath();
    for (const id of inp.lit) {
      const p = byId.get(id);
      if (!p) continue;
      const x = toScreenX(view, p.x);
      const y = toScreenY(view, p.y);
      ctx.moveTo(x + 3.4, y);
      ctx.arc(x, y, 3.4, 0, Math.PI * 2);
    }
    ctx.fill();
  }
  ctx.restore();

  if (bars) {
    ctx.save();
    ctx.translate(bars.x, bars.y);
    const left = 16;
    ctx.textBaseline = "middle";
    ctx.font = `500 11px ${MONO}`;
    ctx.fillStyle = GREY_COLOUR;
    ctx.fillText("QUANTUM SHARE \u00b7 simulation", left, 10);
    const labelW = 180;
    const valueW = 52;
    const trackX = left + labelW;
    const trackW = Math.max(20, bars.w - trackX - valueW - 16);
    inp.bars.forEach((b, i) => {
      const y = 30 + i * 24;
      ctx.font = `400 12px ${MONO}`;
      ctx.fillStyle = TEXT_COLOUR;
      ctx.textAlign = "left";
      ctx.fillText(b.label, left, y);
      ctx.fillStyle = TRACK;
      ctx.fillRect(trackX, y - 4, trackW, 8);
      ctx.fillStyle = GLOW_COLOUR;
      ctx.fillRect(trackX, y - 4, (trackW * Math.max(0, Math.min(100, b.share))) / 100, 8);
      ctx.fillStyle = TEXT_COLOUR;
      ctx.textAlign = "right";
      ctx.fillText(b.text, trackX + trackW + valueW, y);
    });
    ctx.restore();
  }
}
