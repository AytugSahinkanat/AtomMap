// "Looking at the map": a small picture shown while a map gets ready. A tiny map (a few dots and
// lines in the site's colours) with a magnifying glass gliding over it. Decoration only: it shows no
// data, it is aria-hidden, and the progress text stays the accessible text. SVG and CSS, no image file.
const NS = "http://www.w3.org/2000/svg";
export const LOOKING_WIDTH = 120;
export const LOOKING_HEIGHT = 72;
/** Shown while the simulator or the map data is getting ready, and not when both are ready at once. */
export function lookingVisible(s: { simulatorReady: boolean; mapDataLoading: boolean }): boolean {
  return !s.simulatorReady || s.mapDataLoading;
}
function el<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>): SVGElementTagNameMap[K] {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  return e;
}
export function createLookingPicture(): SVGSVGElement {
  const svg = el("svg", { class: "looking", viewBox: `0 0 ${LOOKING_WIDTH} ${LOOKING_HEIGHT}`, width: LOOKING_WIDTH, height: LOOKING_HEIGHT });
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  const dots: readonly [number, number][] = [[18, 20], [46, 14], [78, 24], [100, 16], [30, 50], [62, 54], [92, 48]];
  const lines: readonly [number, number][] = [[0, 1], [1, 2], [2, 3], [0, 4], [4, 5], [2, 5], [5, 6], [3, 6]];
  const map = el("g", { class: "looking-map" });
  for (const [a, b] of lines) map.append(el("line", { x1: dots[a][0], y1: dots[a][1], x2: dots[b][0], y2: dots[b][1], class: "looking-line" }));
  // The channel shapes of the map palette: purple circle, amber triangle, teal square, hollow grey circle.
  dots.forEach(([x, y], i) => {
    const k = i % 4;
    if (k === 0) map.append(el("circle", { cx: x, cy: y, r: 4, class: "looking-dot looking-purple" }));
    else if (k === 1) map.append(el("path", { d: `M${x} ${y - 4.5} L${x + 4.5} ${y + 3.5} L${x - 4.5} ${y + 3.5} Z`, class: "looking-dot looking-amber" }));
    else if (k === 2) map.append(el("rect", { x: x - 3.5, y: y - 3.5, width: 7, height: 7, class: "looking-dot looking-teal" }));
    else map.append(el("circle", { cx: x, cy: y, r: 3.5, class: "looking-hollow" }));
  });
  const glass = el("g", { class: "looking-glass" });
  glass.append(el("circle", { cx: 30, cy: 30, r: 13, class: "looking-lens" }), el("line", { x1: 39.5, y1: 39.5, x2: 50, y2: 50, class: "looking-handle" }));
  svg.append(map, glass);
  return svg;
}
