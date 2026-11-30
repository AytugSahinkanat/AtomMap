// The maps of the Choose_Scene: names, descriptions, chips and the data of their previews
// (experience spec, Requirement 2). The map screen itself still builds the requests.
//
// The wifi hall, Kadikoy cafés, the two US maps, Your map and Today's map. A US map is listed only
// with a passing, matching Map_Check (Requirement 13.6); without one it is not shown at all.

import { loadHero, loadPlace, loadWalls, type PlaceFixture } from "../data/fixtures";
import { buildStraightEdges } from "../edges/straight";
import { buildWallEdges } from "../edges/walls";
import { PLACE_R_M, POINT_LIMIT, RULE_MAPS, YOUR_MAP_AREA_M, YOUR_R_DEFAULT, placeOf } from "../settings";
import { atomsNotNeeded, atomsNotNeededNote, fixtureMatches, mapCheck, runsProblem, type ChecksFile } from "../data/map-checks";
import type { PreviewData } from "./card-preview";
import type { MapSlug } from "./router";
import { todayMap, todayProgressLine, todayText } from "../daily/today";

export type ChipKind = "walls" | "distance" | "r" | "none";

/** The setting of each map's Card_Chips. Shared by the card and the map scene, kept for the visit. */
export interface ChipState {
  walls: boolean;
  walking: boolean;
  r: number;
}

const chips: Record<MapSlug, ChipState> = {
  hall: { walls: false, walking: true, r: 20 },
  kadikoy: { walking: true, walls: false, r: PLACE_R_M },
  "sf-bus": { walking: true, walls: false, r: 244 },
  "nyc-bike": { walking: true, walls: false, r: 305 },
  // The Rule_Maps have no Card_Chips. Park_Trees is straight line; Billboards uses its fixture's own edges.
  "park-trees": { walking: false, walls: false, r: 10 },
  billboards: { walking: true, walls: false, r: 152.4 },
  "your-map": { walls: false, walking: false, r: YOUR_R_DEFAULT },
  today: { walls: false, walking: false, r: 10 },
};

type Listener = (slug: MapSlug, state: ChipState) => void;
const listeners = new Set<Listener>();

export function getChips(slug: MapSlug): ChipState {
  return { ...chips[slug] };
}

/** Change a map's chips. Every listener hears it (the card preview and the map scene). */
export function setChips(slug: MapSlug, patch: Partial<ChipState>): void {
  const next = { ...chips[slug], ...patch };
  const cur = chips[slug];
  if (next.walls === cur.walls && next.walking === cur.walking && next.r === cur.r) return;
  chips[slug] = next;
  for (const fn of listeners) fn(slug, { ...next });
}

export function onChips(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Your map's points live in the map screen's editor; it hands them over here. */
let yourPoints: () => readonly { id: string; x: number; y: number }[] = () => [];
export function setYourPointsSource(fn: () => readonly { id: string; x: number; y: number }[]): void {
  yourPoints = fn;
}

export interface CardData extends PreviewData {
  /** Number of Points, for the card's label. */
  count: number;
  /** The one-line description, with the numbers of the data. */
  description: string;
  /** A short count shown under the description when the map has one ("241 spots" on Park_Trees). */
  countLabel?: string;
}

export type MapGroup = "places" | "rules" | "own";

export interface MapEntry {
  slug: MapSlug;
  /** The Map_Group of the tab bar (Requirement 33.1). */
  group: MapGroup;
  /** Short name for the Map_Switcher. */
  shortName: string;
  /** Marked new: its card gets the NEW Map_Tag. False for every map today. */
  isNew: boolean;
  /** Name on the card. */
  name: string;
  /** Heading of the Map_Scene. */
  title: string;
  chip: ChipKind;
  /** A short credit line on the card, when the map shows data that needs one. */
  credit?: string;
  /** A line under the card that can change between visits (the Daily_Map's Local_Progress). */
  note?(): string | null;
  load(state: ChipState): Promise<CardData>;
}

/** A map whose committed Map_Check does not match its fixture: the card goes, the map is not offered. */
export class MapGateError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MapGateError";
  }
}

/** The US maps (Requirement 13): listed only with a passing Map_Check (see data/map-checks.ts). */
function usMap(slug: "sf-bus" | "nyc-bike", name: "sf_bus_stops" | "nyc_bike_share", label: string, noun: "stops" | "stations", shortName: string): MapEntry {
  return {
    slug,
    group: "places",
    shortName,
    isNew: false,
    name: label,
    title: label,
    chip: "distance",
    credit: "© OpenStreetMap contributors",
    note: () => (atomsNotNeeded(mapCheck(name)) ? atomsNotNeededNote(noun) : null),
    async load(s) {
      const f = await loadPlace(name);
      // The Map_Check must be for this version of the fixture (Requirement 13.5).
      if (!fixtureMatches(mapCheck(name), f)) throw new MapGateError(`The check of ${label} is for another version of its data.`);
      const edges = s.walking ? f.walking_edges : buildStraightEdges(f.points, f.r);
      const n = f.points.length;
      const what = placeOf(name)?.noun ?? "points";
      const rule = s.walking ? `within a ${f.r} m walk` : `within ${f.r} m in a straight line`;
      return { points: f.points, edges, count: n, description: `${n} real ${what}. Two ${rule} can't both be kept.` };
    },
  };
}

/** True when the US map's committed Map_Check passes (three ok seeds, 60 s or less each). */
export function usListed(name: "sf_bus_stops" | "nyc_bike_share"): boolean {
  return runsProblem(mapCheck(name)) === null;
}

const US_MAPS: readonly { entry: MapEntry; name: "sf_bus_stops" | "nyc_bike_share" }[] = [
  { entry: usMap("sf-bus", "sf_bus_stops", "San Francisco bus stops (Mission)", "stops", "San Francisco"), name: "sf_bus_stops" },
  { entry: usMap("nyc-bike", "nyc_bike_share", "New York bike-share stations (Greenwich Village)", "stations", "New York"), name: "nyc_bike_share" },
];

// ---- the Rule_Maps (rule-maps spec) ----

export type RuleMapName = "park_trees" | "billboards";

/**
 * True when a Rule_Map is listed: RULE_MAPS is on in this build and its committed Rule_Map_Check
 * passes (Requirement 9.1). `on` and `file` are for tests. Whether the check was made on this
 * version of the fixture is checked when the map loads, as for the US maps.
 */
export function ruleListed(name: RuleMapName, on: boolean = RULE_MAPS, file?: ChecksFile): boolean {
  return on && runsProblem(mapCheck(name, file)) === null;
}

/** The order the freeways are named on the card (the design's order). Refs not in it follow, in file order. */
const FREEWAY_ORDER = ["I 94", "I 35W", "MN 55", "MN 65"];

/** "I-94, I-35W, MN 55 and MN 65": the refs of the fixture's carriageways, once each. */
export function freewayNames(allRefs: readonly string[]): string {
  const refs = [...new Set(allRefs)];
  const rank = (r: string): number => (FREEWAY_ORDER.includes(r) ? FREEWAY_ORDER.indexOf(r) : FREEWAY_ORDER.length);
  const named = refs
    .map((r, i) => ({ r, i }))
    .sort((a, b) => rank(a.r) - rank(b.r) || a.i - b.i)
    .map(({ r }) => r.replace(/^I (\d)/, "I-$1"));
  return named.length <= 1 ? (named[0] ?? "") : `${named.slice(0, -1).join(", ")} and ${named[named.length - 1]}`;
}

/** The text of the Park_Trees card (Requirement 4.3), with the park's name and r from the fixture. */
export function parkCardText(park: string, r: number): string {
  return (
    `Candidate planting spots in ${park}, Minneapolis, away from paths, buildings, water, playgrounds and pitches. ` +
    `Two trees closer than ${r} m can't both be planted. Existing trees count as planted: no spot is within ${r} m of one. ` +
    "The spots are placed by a script, the park is real."
  );
}

/** The text of the Billboards card (Requirement 8.3), with the freeways and r from the fixture. */
export function billboardsCardText(freeways: string, r: number): string {
  return (
    `Possible billboard sites along ${freeways} in Minneapolis. ` +
    `Two signs facing the same traffic closer than 500 feet (${r} m) along the freeway can't both stand. ` +
    "The sites are placed by a script, the freeways are real."
  );
}

/** The source line of the Billboards card (Requirement 8.3), word for word. */
export const BILLBOARDS_SOURCE =
  "Rule: Minnesota Statutes 173.16, subd. 4(b)(1). Every site is treated as commercial or industrial land; zoning and city sign rules are not modelled. Map data © OpenStreetMap contributors (ODbL).";

/** A Rule_Map's fixture must be the one its Map_Check was made on (Requirement 9.1). */
function ruleFixture(name: RuleMapName, label: string): (f: PlaceFixture) => void {
  return (f) => {
    if (!fixtureMatches(mapCheck(name), f)) throw new MapGateError(`The check of ${label} is for another version of its data.`);
  };
}

const parkCheck = ruleFixture("park_trees", "Park trees");
const billboardsCheck = ruleFixture("billboards", "Billboards");

const PARK_TREES: MapEntry = {
  slug: "park-trees",
  group: "rules",
  shortName: "Loring Park",
  isNew: true,
  name: "Park trees",
  title: "Park trees, Loring Park",
  chip: "none",
  credit: "© OpenStreetMap contributors",
  note: () => (atomsNotNeeded(mapCheck("park_trees")) ? atomsNotNeededNote("park") : null),
  async load() {
    const f = await loadPlace("park_trees");
    parkCheck(f);
    const edges = f.edges ?? [];
    const n = f.points.length;
    const park = f.rule?.parkName ?? "the park";
    return { points: f.points, edges, count: n, description: parkCardText(park, f.r), countLabel: `${n} spots` };
  },
};

const BILLBOARDS: MapEntry = {
  slug: "billboards",
  group: "rules",
  shortName: "Minneapolis freeways",
  isNew: true,
  name: "Billboards",
  title: "Billboards, Minneapolis freeways",
  chip: "none",
  credit: BILLBOARDS_SOURCE,
  note: () => (atomsNotNeeded(mapCheck("billboards")) ? atomsNotNeededNote("billboards") : null),
  async load() {
    const f = await loadPlace("billboards");
    billboardsCheck(f);
    const edges = f.edges ?? [];
    const n = f.points.length;
    return { points: f.points, edges, count: n, description: billboardsCardText(freewayNames(f.rule?.refs ?? []), f.r) };
  },
};

const RULE_ENTRIES: readonly { entry: MapEntry; name: RuleMapName }[] = [
  { entry: PARK_TREES, name: "park_trees" },
  { entry: BILLBOARDS, name: "billboards" },
];

export const MAPS: readonly MapEntry[] = [
  {
    slug: "hall",
    group: "rules",
    shortName: "Wifi hall",
    isNew: false,
    name: "Wifi hall",
    title: "Wifi hall",
    chip: "walls",
    async load(s) {
      const [hero, wf] = await Promise.all([loadHero(), loadWalls()]);
      const r = hero.graph.r;
      const edges = buildWallEdges(hero.points, wf.walls, s.walls, r);
      const n = hero.points.length;
      return {
        points: hero.points,
        edges,
        count: n,
        description: s.walls
          ? `${n} access points in one hall. Two that still hear each other through the walls can't share a channel.`
          : `${n} access points in one hall. Two closer than ${r} m can't share a channel.`,
      };
    },
  },
  {
    slug: "kadikoy",
    group: "places",
    shortName: "Kadıköy",
    isNew: false,
    name: "Kadıköy cafés",
    title: "Kadıköy, Istanbul",
    chip: "distance",
    credit: "© OpenStreetMap contributors",
    async load(s) {
      const f = await loadPlace("kadikoy");
      const edges = s.walking ? f.walking_edges : buildStraightEdges(f.points, f.r);
      const n = f.points.length;
      const rule = s.walking ? `within a ${f.r} m walk` : `within ${f.r} m in a straight line`;
      return { points: f.points, edges, count: n, description: `${n} real cafés. Two ${rule} can't both be on the list.` };
    },
  },
  ...US_MAPS.filter((m) => usListed(m.name)).map((m) => m.entry),
  // The Rule_Maps: only with RULE_MAPS on and a passing Rule_Map_Check (Requirement 9.1).
  ...RULE_ENTRIES.filter((m) => ruleListed(m.name)).map((m) => m.entry),
  {
    slug: "your-map",
    group: "own",
    shortName: "Your map",
    isNew: false,
    name: "Your map",
    title: "Your map",
    chip: "r",
    async load(s) {
      const points = yourPoints();
      const n = points.length;
      return {
        points,
        edges: buildStraightEdges(points, s.r),
        bounds: { minX: 0, minY: 0, maxX: YOUR_MAP_AREA_M.width, maxY: YOUR_MAP_AREA_M.height },
        count: n,
        description: `Draw, paste or upload up to ${POINT_LIMIT} points. It starts as a ring of 8.`,
      };
    },
  },
  {
    // The Daily_Map (Requirement 11): the same map for everyone on one UTC date. No chips: one
    // Round, straight line, r = 10 m, and the Run_Number is the Daily_Seed.
    slug: "today",
    group: "own",
    shortName: "Today's map",
    isNew: false,
    name: "Today's map",
    title: "Today's map",
    chip: "none",
    note: () => todayProgressLine(),
    async load() {
      const m = todayMap();
      const n = m.points.length;
      return {
        points: m.points,
        edges: m.edges,
        bounds: { minX: 0, minY: 0, maxX: m.area.width, maxY: m.area.height },
        count: n,
        description: `${todayText()}. A new small map every day, the same for everyone: ${n} points, two closer than ${m.r} m can't both be picked.`,
      };
    },
  },
];

export function mapEntry(slug: MapSlug): MapEntry | undefined {
  return MAPS.find((m) => m.slug === slug);
}

/** True when the slug has a card now. Other slugs send the route to the Choose_Scene. */
export function isListed(slug: MapSlug): boolean {
  return mapEntry(slug) !== undefined;
}

/** The map names of results.json that have a card. The sparse control has none. */
const RESULT_MAPS: Readonly<Record<string, MapSlug>> = { "Wifi hall": "hall", "Kadıköy, Istanbul": "kadikoy" };

/** The maps of the Results_Page, read from the map names of results.json (never set by hand). */
export function measuredMaps(results: { runs: readonly { map: string }[] }): Set<MapSlug> {
  const out = new Set<MapSlug>();
  for (const r of results.runs) {
    const slug = Object.hasOwn(RESULT_MAPS, r.map) ? RESULT_MAPS[r.map] : undefined;
    if (slug !== undefined) out.add(slug);
  }
  return out;
}

export interface MapTag {
  text: "MEASURED" | "NEW" | "YOURS" | "DAILY";
  kind: "measured" | "new" | "yours" | "daily";
}

/** The Map_Tags of a card, in this order. */
export function mapTags(entry: Pick<MapEntry, "slug" | "isNew">, measured: ReadonlySet<string>): MapTag[] {
  const tags: MapTag[] = [];
  if (measured.has(entry.slug)) tags.push({ text: "MEASURED", kind: "measured" });
  if (entry.isNew) tags.push({ text: "NEW", kind: "new" });
  if (entry.slug === "your-map") tags.push({ text: "YOURS", kind: "yours" });
  if (entry.slug === "today") tags.push({ text: "DAILY", kind: "daily" });
  return tags;
}
