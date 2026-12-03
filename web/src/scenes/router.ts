// Hash routes of the scenes (experience spec, Requirement 1). Pure: strings in, routes out.
//
//   #/                         Home_Page (pages spec)
//   #/how                      How_Page
//   #/maps                     Maps_Page (the Choose_Scene)
//   #/map/<map>                Map_Scene
//   #/map/<map>/run            Run_Scene
//   #/map/<map>/results        Results_Scene
//   #/map/<map>/lab            the lab (experience task 14)
//   #/lab                      the page "Choose a map for the lab" (a Content_Page)
//   #/results                  the "What we measured" page (ui spec), unchanged
//   #/code, #/code/<id>        the code area (code spec), on unless the build has VITE_CODE_AREA=0
//
// Anything else is the Home_Page, so every string gives a valid route.

import { CODE_AREA } from "../settings";
export type MapSlug = "hall" | "kadikoy" | "sf-bus" | "nyc-bike" | "park-trees" | "billboards" | "your-map" | "today";

export const MAP_SLUGS: readonly MapSlug[] = ["hall", "kadikoy", "sf-bus", "nyc-bike", "park-trees", "billboards", "your-map", "today"];

export type MapScene = "map" | "run" | "results" | "lab";

export type Route =
  | { scene: "home" }
  | { scene: "how" }
  | { scene: "choose" } // the Maps_Page, #/maps
  | { scene: "labpick" } // the page "Choose a map for the lab", #/lab
  | { scene: "measured" }
  | { scene: "code"; item: string | null }
  | { scene: MapScene; map: MapSlug };

/** The Content_Pages (pages spec). */
export type PageId = "home" | "how" | "maps" | "labpick" | "measured";

/** The Content_Page of a route, or null for the map Scenes and the code area. */
export function pageOf(r: Route): PageId | null {
  switch (r.scene) {
    case "home": return "home";
    case "how": return "how";
    case "choose": return "maps";
    case "labpick": return "labpick";
    case "measured": return "measured";
    default: return null;
  }
}

/** The address of the page "Choose a map for the lab": every way into the lab from outside a map goes here. */
export const LAB_PICK_HASH = "#/lab";
export function isMapSlug(s: string): s is MapSlug {
  return (MAP_SLUGS as readonly string[]).includes(s);
}

const MAP_ROUTE = /^\/map\/([a-z-]+)(?:\/(run|results|lab))?\/?$/;

/** `#/code` and `#/code/<id>`. The id is only a name looked up in the Item list, never code. */
const CODE_ROUTE = /^\/code(?:\/([a-z0-9-]{1,40}))?\/?$/;
/**
 * The route of a location hash ("#/map/hall/run"). Unknown input gives the Home_Page.
 * `codeArea` is the build switch (settings CODE_AREA): while it is off, `#/code` is unknown.
 */
export function parseRoute(hash: string, codeArea: boolean = CODE_AREA): Route {
  const h = hash.startsWith("#") ? hash.slice(1) : hash;
  if (h === "/results") return { scene: "measured" };
  if (h === "/how" || h === "/how/") return { scene: "how" };
  if (h === "/maps" || h === "/maps/") return { scene: "choose" };
  if (h === "/lab" || h === "/lab/") return { scene: "labpick" };
  const c = codeArea ? CODE_ROUTE.exec(h) : null;
  if (c) return { scene: "code", item: c[1] ?? null };
  const m = MAP_ROUTE.exec(h);
  if (m && isMapSlug(m[1])) return { scene: (m[2] as MapScene | undefined) ?? "map", map: m[1] };
  return { scene: "home" };
}

/** The hash of a route. `parseRoute(formatRoute(r))` equals `r`. */
export function formatRoute(r: Route): string {
  if (r.scene === "home") return "#/";
  if (r.scene === "how") return "#/how";
  if (r.scene === "choose") return "#/maps";
  if (r.scene === "labpick") return "#/lab";
  if (r.scene === "measured") return "#/results";
  if (r.scene === "code") return r.item ? `#/code/${r.item}` : "#/code";
  return r.scene === "map" ? `#/map/${r.map}` : `#/map/${r.map}/${r.scene}`;
}

export function sameRoute(a: Route, b: Route): boolean {
  return formatRoute(a) === formatRoute(b);
}

/**
 * What main.ts does with an address: the route to show and, when the address should be replaced,
 * the address to put there. A hash that names no route gives the Home_Page (`#/`); a known map slug
 * that is not a Released_Map gives the Maps_Page (`#/maps`).
 */
export function resolveRoute(
  hash: string,
  isListed: (slug: MapSlug) => boolean,
  codeArea: boolean = CODE_AREA,
): { route: Route; canonical: string | null } {
  const r = parseRoute(hash, codeArea);
  if (r.scene === "home") {
    const plain = hash === "" || hash === "#" || hash === "#/";
    return { route: r, canonical: plain ? null : "#/" };
  }
  if ((r.scene === "map" || r.scene === "run" || r.scene === "results" || r.scene === "lab") && !isListed(r.map)) {
    return { route: { scene: "choose" }, canonical: "#/maps" };
  }
  return { route: r, canonical: null };
}
