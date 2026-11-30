// Hash routes of the scenes (experience spec, Requirement 1). Pure: strings in, routes out.
//
//   #/                         Choose_Scene
//   #/map/<map>                Map_Scene
//   #/map/<map>/run            Run_Scene
//   #/map/<map>/results        Results_Scene
//   #/map/<map>/lab            the lab (experience task 14)
//   #/results                  the "What we measured" page (ui spec), unchanged
//   #/code, #/code/<id>        the code area (code spec), on unless the build has VITE_CODE_AREA=0
//
// Anything else is the Choose_Scene, so every string gives a valid route.

import { CODE_AREA } from "../settings";
export type MapSlug = "hall" | "kadikoy" | "sf-bus" | "nyc-bike" | "park-trees" | "billboards" | "your-map" | "today";

export const MAP_SLUGS: readonly MapSlug[] = ["hall", "kadikoy", "sf-bus", "nyc-bike", "park-trees", "billboards", "your-map", "today"];

export type MapScene = "map" | "run" | "results" | "lab";

export type Route =
  | { scene: "choose" }
  | { scene: "measured" }
  | { scene: "code"; item: string | null }
  | { scene: MapScene; map: MapSlug };

export function isMapSlug(s: string): s is MapSlug {
  return (MAP_SLUGS as readonly string[]).includes(s);
}

const MAP_ROUTE = /^\/map\/([a-z-]+)(?:\/(run|results|lab))?\/?$/;

/** `#/code` and `#/code/<id>`. The id is only a name looked up in the Item list, never code. */
const CODE_ROUTE = /^\/code(?:\/([a-z0-9-]{1,40}))?\/?$/;
/**
 * The route of a location hash ("#/map/hall/run"). Unknown input gives the Choose_Scene.
 * `codeArea` is the build switch (settings CODE_AREA): while it is off, `#/code` is unknown.
 */
export function parseRoute(hash: string, codeArea: boolean = CODE_AREA): Route {
  const h = hash.startsWith("#") ? hash.slice(1) : hash;
  if (h === "/results") return { scene: "measured" };
  const c = codeArea ? CODE_ROUTE.exec(h) : null;
  if (c) return { scene: "code", item: c[1] ?? null };
  const m = MAP_ROUTE.exec(h);
  if (m && isMapSlug(m[1])) return { scene: (m[2] as MapScene | undefined) ?? "map", map: m[1] };
  return { scene: "choose" };
}

/** The hash of a route. `parseRoute(formatRoute(r))` equals `r`. */
export function formatRoute(r: Route): string {
  if (r.scene === "choose") return "#/";
  if (r.scene === "measured") return "#/results";
  if (r.scene === "code") return r.item ? `#/code/${r.item}` : "#/code";
  return r.scene === "map" ? `#/map/${r.map}` : `#/map/${r.map}/${r.scene}`;
}

export function sameRoute(a: Route, b: Route): boolean {
  return formatRoute(a) === formatRoute(b);
}
