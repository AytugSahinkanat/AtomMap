// The Top_Bar (experience spec, Requirement 28; design "Top_Bar, Brand_Mark and Nav"): the
// Brand_Mark, the Wordmark, the Tag_Line, the Scene_Steps (handed in by the stage) and the Nav.
// The pure parts (labTarget, navItems, currentPart) are tested natively; the DOM is built with
// textContent only.

import { CODE_AREA } from "../settings";
import { browserHome, loadHome, type HomeStore } from "../home/store";
import { isMapSlug, parseRoute, type MapSlug, type Route } from "./router";

export const TAG_LINE = "SIMULATED ATOMS · REAL MAPS";
export const WORDMARK = "AtomMap";

export type NavPart = "maps" | "lab" | "code" | "measured";

export interface NavItem {
  part: NavPart;
  label: string;
  href: string;
}

/** The map the Lab opens on: the last map with a finished run if it is still listed, else the hall. */
export function labTarget(home: Pick<HomeStore, "lastMap">, isListed: (slug: string) => boolean): MapSlug {
  const last = home.lastMap;
  return last !== null && isListed(last) ? (last as MapSlug) : "hall";
}

/** The Nav links, in order. "Code" is only there while the build has the code area on. */
export function navItems(home: Pick<HomeStore, "lastMap">, isListed: (slug: string) => boolean, codeArea: boolean): NavItem[] {
  const items: NavItem[] = [
    { part: "maps", label: "Maps", href: "#/" },
    { part: "lab", label: "Lab", href: `#/map/${labTarget(home, isListed)}/lab` },
  ];
  if (codeArea) items.push({ part: "code", label: "Code", href: "#/code" });
  items.push({ part: "measured", label: "What we measured", href: "#/results" });
  return items;
}

/** The part of the Nav that holds the current route (the map Scenes belong to Maps). */
export function currentPart(r: Route): NavPart {
  if (r.scene === "measured") return "measured";
  if (r.scene === "code") return "code";
  if (r.scene === "lab") return "lab";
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

/** Scroll to the maps section of the Choose_Scene (instant with reduced motion). */
export function scrollToMaps(): void {
  const target = document.getElementById("maps");
  if (!target) return;
  const calm = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  target.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "start" });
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

  el.append(brandBox);
  if (opts.steps) el.append(opts.steps);
  el.append(nav);

  function build(): void {
    const home = loadHome(browserHome());
    const current = currentPart(parseRoute(location.hash, codeArea));
    nav.replaceChildren();
    for (const item of navItems(home, (s) => isMapSlug(s) && opts.isListed(s), codeArea)) {
      const a = document.createElement("a");
      a.className = "nav-link";
      a.href = item.href;
      a.textContent = item.label;
      a.dataset.part = item.part;
      if (item.part === current) a.setAttribute("aria-current", "page");
      if (item.part === "maps") {
        a.addEventListener("click", () => {
          const onChoose = parseRoute(location.hash, codeArea).scene === "choose";
          if (onChoose) scrollToMaps();
          else setTimeout(scrollToMaps, 700); // after the scene change has brought the cards in
        });
      }
      nav.append(a);
    }
  }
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
