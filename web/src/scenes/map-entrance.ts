// The map entrance: the way into a map from outside the map flow, made like the lab entrance
// (lab/entrance.ts). The screen fades to the map scene's dark ground, a folded paper map draws itself
// (the outline and the fold lines draw on in violet, land shapes fill in in teal like the flask's liquid,
// a magnifying glass glides over it and an amber map pin drops in where it stops) and "OPENING " + the
// map's name settles in under it. Then the layer fades out while the map comes in. About 1 s, calm, no
// bounce. Web Animations API only; nothing stays animated after. It shows no data: it is a picture.
// With reduced motion there is no entrance (the caller does not play it).
import { EASE_OUT } from "./transitions";
const SVG = "http://www.w3.org/2000/svg";
export const MAP_ENTRANCE_BG = "#0b0d17";
const ACCENT = "#7f77dd"; // the flask's outline violet
const TEAL = "#5dcaa5";
const AMBER = "#ef9f27";
const PAPER = "#141836"; // the panels: a touch lighter than the ground
/** The timeline, in ms. The cover and the leave are the lab entrance's own numbers. */
export const MAP_ENTRANCE = {
  cover: 200, // fade to the map ground
  outlineAt: 120,
  outline: 320,
  foldsAt: 300,
  fold: 180,
  foldGap: 40,
  panelsAt: 200,
  panels: 250,
  landAt: 400,
  land: 220,
  landGap: 60,
  glassAt: 520,
  glass: 380,
  pinAt: 800,
  pin: 200,
  textAt: 550,
  text: 300,
  leaveAt: 1000, // the layer starts to fade out, the map comes in
  leave: 240,
} as const;
/** The number of land shapes and fold lines (the timeline tests use them). */
export const LAND_COUNT = 4;
export const FOLD_COUNT = 3;
// A folded map in a 120 x 72 box: four panels in a zig-zag, the outer edges slightly tilted.
const TOP: readonly (readonly [number, number])[] = [[6, 10], [33, 5], [60, 10], [87, 5], [114, 10]];
const BOTTOM: readonly (readonly [number, number])[] = [[9, 62], [33, 67], [60, 62], [87, 67], [111, 62]];
const pt = ([x, y]: readonly [number, number]) => `${x} ${y}`;
const OUTLINE = `M${TOP.map(pt).join("L")}L${[...BOTTOM].reverse().map(pt).join("L")}Z`;
const PANELS = [0, 1, 2, 3].map((i) => `M${pt(TOP[i])}L${pt(TOP[i + 1])}L${pt(BOTTOM[i + 1])}L${pt(BOTTOM[i])}Z`);
const FOLDS = [1, 2, 3].map((i) => `M${pt(TOP[i])}L${pt(BOTTOM[i])}`);
// Simple land shapes, one or two per panel, clear of the folds.
const LAND = [
  "M12 52C14 42 22 40 28 46C31 50 29 56 24 57C18 58 13 57 12 52Z",
  "M38 24C44 18 54 20 56 28C57 34 50 36 44 34C39 33 36 29 38 24Z",
  "M64 50C70 46 80 48 83 54C84 59 76 62 70 61C65 60 62 55 64 50Z",
  "M92 22C98 16 106 18 108 25C109 31 102 34 96 33C91 31 90 26 92 22Z",
];
// Where the glass stops and the pin drops (the pin's tip), in the 120 x 72 box.
const STOP: readonly [number, number] = [67, 36];
// A classic teardrop pin with its tip at (0, 0) and a round hole.
const PIN = "M0 0C-5.5 -7.5 -7.5 -11 -7.5 -14.5A7.5 7.5 0 0 1 7.5 -14.5C7.5 -11 5.5 -7.5 0 0ZM2.6 -14.5A2.6 2.6 0 1 0 -2.6 -14.5A2.6 2.6 0 1 0 2.6 -14.5Z";
/** What the layer says: "OPENING " + the map's name in upper case. */
export function openingText(title: string): string {
  return `OPENING ${title.toUpperCase()}`;
}
function el<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>): SVGElementTagNameMap[K] {
  const e = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  return e;
}
const done = (a: Animation): Promise<void> => a.finished.then(() => undefined, () => undefined);
const wait = (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms));
/** The picture: a folded paper map in the flask's line-art language, with a lens and a pin. */
function picture() {
  const svg = el("svg", { viewBox: "0 0 120 72", width: 168, height: 101, fill: "none" });
  const panels = el("g", {});
  for (const d of PANELS) panels.append(el("path", { d, fill: PAPER }));
  const land = LAND.map((d) => {
    const p = el("path", { d, fill: TEAL, opacity: 0.85 });
    p.style.transformBox = "fill-box";
    p.style.transformOrigin = "50% 100%";
    return p;
  });
  const stroke = { stroke: ACCENT, "stroke-width": 1.5, "stroke-linecap": "round", "stroke-linejoin": "round", pathLength: 1, "stroke-dasharray": 1 } as const;
  const outline = el("path", { d: OUTLINE, ...stroke });
  const folds = FOLDS.map((d) => el("path", { d, ...stroke, "stroke-width": 1.1 }));
  const glass = el("g", {});
  glass.append(
    el("circle", { cx: 0, cy: 0, r: 11, fill: "rgba(241,239,251,0.06)", stroke: "#f1effb", "stroke-width": 1.8 }),
    el("line", { x1: 7.8, y1: 7.8, x2: 15, y2: 15, stroke: "#f1effb", "stroke-width": 3.2, "stroke-linecap": "round" }),
  );
  const pinPlace = el("g", { transform: `translate(${STOP[0]} ${STOP[1]})` });
  const pin = el("path", { d: PIN, fill: AMBER, "fill-rule": "evenodd" });
  pinPlace.append(pin);
  svg.append(panels, ...land, outline, ...folds, glass, pinPlace);
  return { svg, panels, land, outline, folds, glass, pin };
}
/**
 * Play the entrance over the page. `onCovered` is called once the screen is the map ground: it puts the
 * map scene in place underneath. The promise resolves when the layer starts to fade out, so the caller can
 * bring the map in; the layer removes itself. The caller does not call this with reduced motion.
 */
export async function playMapEntrance(title: string, onCovered: () => void): Promise<void> {
  const layer = document.createElement("div");
  layer.className = "map-entrance";
  layer.setAttribute("aria-hidden", "true");
  const { svg, panels, land, outline, folds, glass, pin } = picture();
  const text = document.createElement("p");
  text.className = "map-entrance-text";
  text.textContent = openingText(title);
  layer.append(svg, text);
  document.body.append(layer);
  const T = MAP_ENTRANCE;
  const both = { easing: EASE_OUT, fill: "both" as FillMode };
  const draw = [{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }];
  const cover = layer.animate([{ opacity: 0 }, { opacity: 1 }], { duration: T.cover, easing: "linear", fill: "forwards" });
  outline.animate(draw, { ...both, duration: T.outline, delay: T.outlineAt });
  folds.forEach((f, i) => f.animate(draw, { ...both, duration: T.fold, delay: T.foldsAt + i * T.foldGap }));
  panels.animate([{ opacity: 0 }, { opacity: 1 }], { ...both, duration: T.panels, delay: T.panelsAt });
  land.forEach((l, i) =>
    l.animate([{ opacity: 0, transform: "scaleY(0.2)" }, { opacity: 0.85, transform: "scaleY(1)" }], { ...both, duration: T.land, delay: T.landAt + i * T.landGap }),
  );
  // The glass glides in from the lower left and stops over the spot where the pin drops.
  glass.animate(
    [
      { opacity: 0, transform: `translate(${STOP[0] - 40}px, ${STOP[1] + 10}px)` },
      { opacity: 1, transform: `translate(${STOP[0] - 28}px, ${STOP[1] + 6}px)`, offset: 0.25 },
      { opacity: 1, transform: `translate(${STOP[0]}px, ${STOP[1] - 8}px)` },
    ],
    { duration: T.glass, delay: T.glassAt, easing: "ease-in-out", fill: "both" },
  );
  // The pin drops straight down into place: ease-out, no bounce.
  pin.animate([{ opacity: 0, transform: "translateY(-12px)" }, { opacity: 1, transform: "translateY(0)" }], { ...both, duration: T.pin, delay: T.pinAt });
  text.animate([{ opacity: 0, transform: "translateY(6px)" }, { opacity: 1, transform: "translateY(0)" }], { ...both, duration: T.text, delay: T.textAt });
  // A hidden tab may hold animations back: the timers make sure the map still opens.
  await Promise.race([done(cover), wait(T.cover + 150)]);
  onCovered();
  await wait(T.leaveAt - T.cover);
  void done(layer.animate([{ opacity: 1 }, { opacity: 0 }], { duration: T.leave, easing: "ease-in", fill: "forwards" })).then(() => layer.remove());
  setTimeout(() => layer.remove(), T.leave + 400);
}