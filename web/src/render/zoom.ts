// Map zoom (experience spec, Requirement 25; design "Map zoom"). Pure, no DOM.
//
// A zoom is {k, tx, ty} on top of the fit view, in screen space: screen' = k * screen + t.
// Written out it is again a View, so toScreenX, toWorldX, the static drawing and the halo radius
// (r / 2 * view.scale) all work unchanged. FIT is the fit view itself.

import type { View } from "./static-layer";

export interface Zoom {
  k: number;
  tx: number;
  ty: number;
}

export const FIT: Zoom = Object.freeze({ k: 1, tx: 0, ty: 0 });
export const MIN_K = 1;
export const MAX_K = 8;
/** "+" and "−" zoom by this factor around the centre of the map. */
export const BUTTON_FACTOR = 2;

/** The fit view seen through a zoom. With FIT it is the fit view, exactly. */
export function zoomedView(fit: View, z: Zoom): View {
  if (z.k === 1 && z.tx === 0 && z.ty === 0) return fit;
  return {
    scale: fit.scale * z.k,
    offsetX: fit.offsetX * z.k + z.tx,
    // screen y = h - (offsetY + y * scale); after the zoom k * that + ty, written in the same form.
    offsetY: fit.height - z.k * fit.height + z.k * fit.offsetY - z.ty,
    height: fit.height,
  };
}

/** k within 1x to 8x, and the pan so that the zoomed map (the whole box, k times) covers the box. */
export function clampZoom(z: Zoom, w: number, h: number): Zoom {
  const k = Math.min(MAX_K, Math.max(MIN_K, Number.isFinite(z.k) ? z.k : 1));
  const clamp = (t: number, size: number) => Math.min(0, Math.max(size - k * size, Number.isFinite(t) ? t : 0));
  const tx = clamp(z.tx, w);
  const ty = clamp(z.ty, h);
  // At 1x the only place is the fit view (no -0 either).
  return k === 1 ? FIT : { k, tx: tx === 0 ? 0 : tx, ty: ty === 0 ? 0 : ty };
}

/** Zoom by `factor` around the screen point (x, y): the map under it stays under it (as far as the clamp allows). */
export function zoomAt(z: Zoom, factor: number, x: number, y: number, w: number, h: number): Zoom {
  const k = Math.min(MAX_K, Math.max(MIN_K, z.k * factor));
  const f = k / z.k;
  return clampZoom({ k, tx: x - f * (x - z.tx), ty: y - f * (y - z.ty) }, w, h);
}

/** Move the zoomed map by (dx, dy) screen px. */
export function panBy(z: Zoom, dx: number, dy: number, w: number, h: number): Zoom {
  return clampZoom({ k: z.k, tx: z.tx + dx, ty: z.ty + dy }, w, h);
}

/** A step of an animated change from `a` to `b`, t in 0..1 (ease-out, no overshoot). */
export function zoomBetween(a: Zoom, b: Zoom, t: number, w: number, h: number): Zoom {
  const e = 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);
  // k is eased in log space, so a 2x step feels even; the pan follows.
  const k = Math.exp(Math.log(a.k) + (Math.log(b.k) - Math.log(a.k)) * e);
  return clampZoom({ k, tx: a.tx + (b.tx - a.tx) * e, ty: a.ty + (b.ty - a.ty) * e }, w, h);
}

export function sameZoom(a: Zoom, b: Zoom): boolean {
  return a.k === b.k && a.tx === b.tx && a.ty === b.ty;
}
