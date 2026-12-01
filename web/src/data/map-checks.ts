// The gate of the US maps (experience spec, Requirements 13.4 to 13.6). Pure: it reads the committed
// Map_Check (map-checks.json, written by `npm run check-maps`) and, once loaded, the fixture.
//
// A US map is listed only when its Map_Check exists, has an ok run of 60 s or less for each of
// seeds 1, 2 and 3, and was made on the same fixture (data timestamp, point and edge counts, r).
// The "rules made every pick" note is shown only when the Hybrid's quantum share is 0 in all three.
// These rules were fixed before measuring.

import checksFile from "./map-checks.json";

export const CHECK_SEEDS = [1, 2, 3] as const;
export const CHECK_LIMIT_SECONDS = 60;

export interface CheckRun {
  seed: number;
  seconds: number;
  ok: boolean;
  over_limit?: boolean;
  totals?: Record<string, number>;
  quantum_share?: Record<string, number>;
  error?: string;
}
export interface MapCheck {
  /**
   * What the check was made on. The US maps record `walking_edges`; a Rule_Map records `edges`, the
   * number of edges of the map as shown (rule-maps spec, "Hidden until green").
   */
  fixture: { osm_data_timestamp: string; points: number; walking_edges?: number; edges?: number; r: number };
  runs: CheckRun[];
}
export interface ChecksFile {
  maps?: Record<string, MapCheck>;
}
/** The parts of a loaded fixture the gate compares. */
export interface FixtureId {
  r: number;
  points: readonly unknown[];
  walking_edges?: readonly unknown[];
  /** Rule_Maps: the edges of the map as shown. */
  edges?: readonly unknown[];
  source: { osm_data_timestamp: string };
}

/** Why a map is not listed, or null when its runs pass. Ignores the fixture (see `fixtureMatches`). */
export function runsProblem(check: MapCheck | undefined): string | null {
  if (!check || !Array.isArray(check.runs)) return "no Map_Check";
  for (const seed of CHECK_SEEDS) {
    const runs = check.runs.filter((r) => r.seed === seed);
    if (runs.length !== 1) return `seed ${seed}: ${runs.length} runs`;
    const r = runs[0];
    if (!r.ok) return `seed ${seed} did not finish`;
    if (!(typeof r.seconds === "number" && r.seconds <= CHECK_LIMIT_SECONDS)) return `seed ${seed} took ${r.seconds} s`;
    if (!r.totals || !r.quantum_share) return `seed ${seed} has no numbers`;
  }
  return null;
}

/** True when the Map_Check was made on this fixture (Requirement 13.5: not "another version"). */
export function fixtureMatches(check: MapCheck | undefined, f: FixtureId): boolean {
  if (!check?.fixture) return false;
  // A check with `edges` is a Rule_Map's: compare with the edges of the map as shown. Any other
  // check (the US maps) compares `walking_edges`, as before.
  const edgesMatch =
    check.fixture.edges !== undefined
      ? f.edges !== undefined && check.fixture.edges === f.edges.length
      : f.walking_edges !== undefined && check.fixture.walking_edges === f.walking_edges.length;
  return (
    check.fixture.osm_data_timestamp === f.source.osm_data_timestamp &&
    check.fixture.points === f.points.length &&
    edgesMatch &&
    check.fixture.r === f.r
  );
}

/** True when the Hybrid's quantum share is 0 in all three seeds (and the runs pass). */
export function atomsNotNeeded(check: MapCheck | undefined): boolean {
  if (runsProblem(check) !== null) return false;
  return CHECK_SEEDS.every((seed) => check!.runs.find((r) => r.seed === seed)?.quantum_share?.Hybrid === 0);
}

/**
 * Why the rules made every pick on a map, for `atomsNotNeededNote`: the two US maps (their points
 * line up along streets), Billboards (the sites line up along each carriageway) and Park_Trees,
 * for which the design knows no reason.
 */
export type NotNeededReason = "stops" | "stations" | "billboards" | "park";

/** The note of a map where the rules made every pick (pages spec, Texts): what happened, then an invitation. */
export function atomsNotNeededNote(reason: NotNeededReason): string {
  const first = "In our runs the safe rules made every pick here before the atoms got a turn.";
  const invite = "To watch the atoms work, open the wifi hall.";
  if (reason === "park") return `${first} ${invite}`;
  if (reason === "billboards") return `${first} The sites line up along each carriageway, and the rules solve such chains on their own. ${invite}`;
  return `${first} The ${reason} line up along the streets, and the rules solve such chains on their own. ${invite}`;
}

const committed = checksFile as ChecksFile;

/**
 * The note for the Answer_Box of a Rule_Map (rule-maps spec, 8.4): its text when the Rule_Map_Check
 * gives the Hybrid a 0 share in all three seeds, else null. Null for every other map, so the US
 * maps' Answer_Box does not change.
 */
export function ruleAnswerNote(name: string, file: ChecksFile = committed): string | null {
  const reason: NotNeededReason | null = name === "billboards" ? "billboards" : name === "park_trees" ? "park" : null;
  if (reason === null || !atomsNotNeeded(file.maps?.[name])) return null;
  return atomsNotNeededNote(reason);
}

/** The committed Map_Check of a US map (by fixture name), or undefined. `file` is for tests. */
export function mapCheck(name: string, file: ChecksFile = committed): MapCheck | undefined {
  return file.maps?.[name];
}
