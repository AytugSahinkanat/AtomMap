// Test helper (rule-maps spec, task 3.3): the requests of the six maps that existed before the
// Rule_Maps, as JSON text, made with the `buildRequest` it is given. The snapshot in
// test-data/six-map-requests.json was taken from the committed code (git HEAD) with this list.
// Not imported by the app.

import { buildStraightEdges } from "../edges/straight";
import { buildDailyMap } from "../daily/daily-map";
import type { buildRequest as BuildRequest, MapChoice } from "./map-request";

const FIXTURES = import.meta.glob("../../../fixtures/*.json", { query: "?raw", import: "default", eager: true }) as Record<string, string>;
const fixture = (file: string): any => {
  const key = Object.keys(FIXTURES).find((k) => k.endsWith(`/${file}`));
  if (!key) throw new Error(`fixtures/${file} is missing`);
  return JSON.parse(FIXTURES[key]);
};

/** The fixed cases: name, then the JSON text of the request. */
export function sixMapRequests(build: typeof BuildRequest): Record<string, string> {
  const hero = fixture("wifi_hall_hero.json");
  const walls = fixture("wifi_hall_walls.json").walls;
  const out: Record<string, string> = {};
  const put = (name: string, choice: MapChoice, seed: number, settings?: { shots?: number; top_share?: number }) => {
    out[name] = JSON.stringify(build(choice, seed, settings));
  };
  put("hall walls off", { mode: "channel_plan", points: hero.points, walls, wallsOn: false, r: hero.graph.r }, 1);
  put("hall walls on", { mode: "channel_plan", points: hero.points, walls, wallsOn: true, r: hero.graph.r }, 7);
  for (const [name, file] of [
    ["kadikoy", "place_kadikoy.json"],
    ["sf-bus", "place_sf_bus_stops.json"],
    ["nyc-bike", "place_nyc_bike_share.json"],
  ] as const) {
    const f = fixture(file);
    put(`${name} walking`, { mode: "place", points: f.points, walkingEdges: f.walking_edges, walking: true, r: f.r }, 1);
    put(`${name} straight`, { mode: "place", points: f.points, walkingEdges: f.walking_edges, walking: false, r: f.r }, 7);
  }
  const k = fixture("place_kadikoy.json");
  put("kadikoy walking with lab settings", { mode: "place", points: k.points, walkingEdges: k.walking_edges, walking: true, r: k.r }, 3, { shots: 50, top_share: 0.3 });
  const ring = Array.from({ length: 8 }, (_, i) => ({ id: `p${i + 1}`, x: 50 + 30 * Math.cos((i * Math.PI) / 4), y: 50 + 30 * Math.sin((i * Math.PI) / 4) }));
  put("your-map", { mode: "your_map", points: ring, r: 20 }, 3);
  const daily = buildDailyMap(20261201);
  put("today", { mode: "your_map", points: daily.points, r: daily.r }, 20261201);
  // The edges of a plain proximity graph are built here once, so a change of buildStraightEdges is seen too.
  out["straight edges of the ring"] = JSON.stringify(buildStraightEdges(ring, 20));
  return out;
}
