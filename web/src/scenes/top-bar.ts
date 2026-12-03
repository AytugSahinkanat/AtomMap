// The Top_Bar (experience spec, Requirement 28; design "Top_Bar, Brand_Mark and Nav"): the
// Brand_Mark, the Wordmark, the Tag_Line, the Scene_Steps (handed in by the stage) and the Nav.
// The pure parts (labMapOf, navItems, currentPart) are tested natively; the DOM is built with
// textContent only.

import { CODE_AREA } from "../settings";
import { scrollLeftFor } from "./map-tabs";
import { isMapSlug, parseRoute, type MapSlug, type Route } from "./router";
import { prefersReducedMotion } from "./transitions";
import { outsideAnchor, outsideLink, TOP_SOURCE_LABEL } from "./links";

const PILL_MARGIN = 6;

/** Scroll the current link whole into the pill. Only the pill moves, never the page. */
function scrollCurrentIntoPill(nav: HTMLElement, smooth: boolean): void {
  const cur = nav.querySelector<HTMLElement>('[aria-current="page"]');
  if (!cur || nav.clientWidth === 0) return;
  const n = nav.getBoundingClientRect();
  const r = cur.getBoundingClientRect();
  const left = r.left - n.left + nav.scrollLeft;
  const to = scrollLeftFor(nav.clientWidth, nav.scrollLeft, left, r.width, PILL_MARGIN);
  if (Math.abs(to - nav.scrollLeft) < 0.5) return;
  if (smooth && !prefersReducedMotion()) nav.scrollTo({ left: to, behavior: "smooth" });
  else nav.scrollLeft = to;
}

export const TAG_LINE = "SIMULATED ATOMS · REAL MAPS";
export const WORDMARK = "AtomMap";

export type NavPart = "maps" | "how" | "lab" | "code" | "measured";

export interface NavItem {
  part: NavPart;
  label: string;
  href: string;
}

/** The map the Lab opens on from this route: the map of a map Scene, else none (the Lab then asks for a map). */
export function labMapOf(r: Route, isListed: (slug: string) => boolean): MapSlug | null {
  if (r.scene !== "map" && r.scene !== "run" && r.scene !== "results" && r.scene !== "lab") return null;
  return isListed(r.map) ? r.map : null;
}
/**
 * The Nav links, in order. "Code" is only there while the build has the code area on. The Lab link opens the
 * lab of `labMap` (the map being looked at); with no map it goes to the page "Choose a map for the lab".
 */
export function navItems(labMap: MapSlug | null, codeArea: boolean): NavItem[] {
  const items: NavItem[] = [
    { part: "maps", label: "Maps", href: "#/maps" },
    { part: "how", label: "How it works", href: "#/how" },
    { part: "lab", label: "Lab", href: labMap === null ? "#/lab" : `#/map/${labMap}/lab` },
  ];
  if (codeArea) items.push({ part: "code", label: "Code", href: "#/code" });
  items.push({ part: "measured", label: "What we measured", href: "#/results" });
  return items;
}

/** The part of the Nav that holds the current route (the map Scenes belong to Maps). The Home_Page holds none: its Wordmark link is current. */
export function currentPart(r: Route): NavPart | null {
  if (r.scene === "home") return null;
  if (r.scene === "how") return "how";
  if (r.scene === "measured") return "measured";
  if (r.scene === "code") return "code";
  if (r.scene === "lab" || r.scene === "labpick") return "lab";
  return "maps";
}

export interface TopBarOptions {
  /** The Scene_Steps element of the stage, shown on the map Scenes. Null on the Results_Page. */
  steps: HTMLElement | null;
  isListed: (slug: MapSlug) => boolean;
  codeArea?: boolean;
}

export interface TopBar {
  el: HTMLElement;
  /** Wordmark 21 px with the Tag_Line (Choose_Scene, Results_Page) or 17 px without (map Scenes). */
  setCompact(compact: boolean): void;
  /** Read the address and the Home_Store again: aria-current and the Lab link. */
  refresh(): void;
  destroy(): void;
}

const SVG_NS = "http://www.w3.org/2000/svg";

/** The Brand_Mark, 28 px: one atom's blockade (design: viewBox 0 0 32 32, flat fills, no glow). */
export function brandMark(size = 28): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 32 32");
  svg.setAttribute("width", String(size));
  svg.setAttribute("height", String(size));
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  svg.classList.add("brand-mark");
  const add = (tag: string, attrs: Record<string, string>): void => {
    const e = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    svg.append(e);
  };
  add("circle", { cx: "12", cy: "16", r: "9.5", fill: "none", stroke: "#7f77dd", "stroke-opacity": ".55", "stroke-width": "1.4", "stroke-dasharray": "2.2 2.2" });
  add("circle", { cx: "12", cy: "16", r: "3.2", fill: "#5dcaa5" });
  add("circle", { cx: "17.5", cy: "12", r: "2.6", fill: "#0b0d17", stroke: "#8f8cb8", "stroke-width": "1.2" });
  add("circle", { cx: "25", cy: "20", r: "3.2", fill: "#5dcaa5" });
  return svg;
}

export function createTopBar(opts: TopBarOptions): TopBar {
  const codeArea = opts.codeArea ?? CODE_AREA;
  const el = document.createElement("header");
  el.className = "app-bar";

  const brandBox = document.createElement("div");
  brandBox.className = "app-brandbox";
  const brand = document.createElement("a");
  brand.className = "app-brand";
  brand.href = "#/";
  const word = document.createElement("span");
  word.className = "app-wordmark";
  word.textContent = WORDMARK;
  brand.append(brandMark(), word);
  const tag = document.createElement("span");
  tag.className = "app-tagline";
  tag.textContent = TAG_LINE;
  brandBox.append(brand, tag);

  const nav = document.createElement("nav");
  nav.className = "main-nav glass";
  nav.setAttribute("aria-label", "Main");

  const source = outsideAnchor(outsideLink("source"), TOP_SOURCE_LABEL);
  source.className = "app-source";
  el.append(brandBox);
  if (opts.steps) el.append(opts.steps);
  el.append(nav, source);

  function build(): void {
    const route = parseRoute(location.hash, codeArea);
    const current = currentPart(route);
    if (route.scene === "home") brand.setAttribute("aria-current", "page");
    else brand.removeAttribute("aria-current");
    nav.replaceChildren();
    for (const item of navItems(labMapOf(route, (s) => isMapSlug(s) && opts.isListed(s)), codeArea)) {
      const a = document.createElement("a");
      a.className = "nav-link";
      a.href = item.href;
      a.textContent = item.label;
      a.dataset.part = item.part;
      if (item.part === current) a.setAttribute("aria-current", "page");
      nav.append(a);
    }
    scrollCurrentIntoPill(nav, built);
    built = true;
  }
  let built = false;
  const onAddress = (): void => build();
  window.addEventListener("hashchange", onAddress);
  window.addEventListener("popstate", onAddress);
  build();

  return {
    el,
    setCompact(compact) {
      el.classList.toggle("is-compact", compact);
    },
    refresh: build,
    destroy() {
      window.removeEventListener("hashchange", onAddress);
      window.removeEventListener("popstate", onAddress);
    },
  };
}
