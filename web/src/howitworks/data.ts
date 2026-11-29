// How_It_Works data (experience spec, Requirement 32, design "How_It_Works"). Pure: the How_File type,
// its shape check, the cross-checks against results.json and the Kadıköy fixture, the step table, the
// caption builders and the tab key rule. Numbers come only from the fixture, the How_File and
// results.json. A failed check gives a plain reason and no numbers; nothing is invented or repaired.

import { CARD_ORDER, type EngineName } from "../scoreboard-model";
import { FIXTURES_DIR } from "../settings";
import { validateResults, type ResultsFile } from "../data/results";

export type PlanName = EngineName;

export interface HowPlan {
  total: number;
  share: number;
  picks: string[];
}

export interface HowFile {
  v: 1;
  made: { date: string; commit: string; chromium: string; pyodide: string };
  map: "kadikoy";
  mode: "walking";
  run_number: 1;
  settings: "measured defaults";
  group: { competitor: "Hybrid"; round: number; step: number; ids: string[]; freq: Record<string, number> };
  plans: Record<PlanName, HowPlan>;
}

/** What the checks and captions need from the Kadıköy fixture. */
export interface FixtureFacts {
  r: number;
  points: readonly { id: string }[];
  walking_edges: readonly unknown[];
}

/** The measured run the page shows: seed 1 on Kadıköy, fixed in advance (honesty rule 8). */
export const HOW_MAP_NAME = "Kadıköy, Istanbul";
export const HOW_SEED = 1;
export const RUN_LABEL = "A REAL RUN \u00b7 #1";
export const SIM_LABEL = "simulation";

export type HowResult = { ok: true; value: HowFile } | { ok: false; reason: string };

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}
const isCount = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0;
const isText = (v: unknown): v is string => typeof v === "string";

/** The Kadıköy seed-1 row of results.json, or null when there is none (or it did not finish "ok"). */
export function kadikoySeed1(results: ResultsFile): ResultsFile["runs"][number] | null {
  const rows = results.runs.filter((r) => r.map === HOW_MAP_NAME && r.seed === HOW_SEED);
  return rows.length === 1 && rows[0].status === "ok" ? rows[0] : null;
}

/**
 * Check the How_File. It is refused when its shape is wrong, when an id is not a café of the fixture,
 * when a plan's picks do not add up to its total, or when a total or a share differs from the
 * Kadıköy seed-1 row of results.json.
 */
export function checkHowFile(json: unknown, results: ResultsFile, fixture: FixtureFacts): HowResult {
  const bad = (reason: string): HowResult => ({ ok: false, reason });
  if (!isRecord(json)) return bad("The How it works file must be an object.");
  if (json.v !== 1) return bad("The How it works file has an unknown version.");
  const made = json.made;
  if (!isRecord(made) || !(["date", "commit", "chromium", "pyodide"] as const).every((k) => isText(made[k]))) {
    return bad("The How it works file does not say how it was made.");
  }
  if (json.map !== "kadikoy" || json.mode !== "walking") return bad("The How it works file is not for Kadıköy with walking distance.");
  if (json.run_number !== 1) return bad("The How it works file is not run number 1.");
  if (json.settings !== "measured defaults") return bad("The How it works file was not made with the measured settings.");

  const ids = new Set(fixture.points.map((p) => p.id));
  const g = json.group;
  if (!isRecord(g) || g.competitor !== "Hybrid" || !isCount(g.round) || !isCount(g.step)) return bad("The group in the How it works file is malformed.");
  if (!Array.isArray(g.ids) || g.ids.length === 0 || !g.ids.every(isText)) return bad("The group in the How it works file has no list of cafés.");
  const groupIds = g.ids as string[];
  if (new Set(groupIds).size !== groupIds.length || !groupIds.every((id) => ids.has(id))) return bad("The group has a café that is not on the Kadıköy map.");
  const freq = g.freq;
  if (!isRecord(freq)) return bad("The group has no frequencies.");
  const freqKeys = Object.keys(freq);
  if (freqKeys.length !== groupIds.length || !groupIds.every((id) => typeof freq[id] === "number" && (freq[id] as number) >= 0 && (freq[id] as number) <= 1)) {
    return bad("The group's frequencies do not match its cafés.");
  }

  const row = kadikoySeed1(results);
  if (row === null) return bad("results.json has no finished Kadıköy run with seed 1 to compare with.");
  const plansIn = json.plans;
  if (!isRecord(plansIn)) return bad("The How it works file has no plans.");
  const plans = {} as Record<PlanName, HowPlan>;
  for (const name of CARD_ORDER) {
    const p = plansIn[name];
    if (!isRecord(p) || !isCount(p.total) || typeof p.share !== "number" || !Array.isArray(p.picks) || !p.picks.every(isText)) {
      return bad(`The plan ${name} in the How it works file is malformed.`);
    }
    const picks = p.picks as string[];
    if (picks.length !== p.total || new Set(picks).size !== picks.length || !picks.every((id) => ids.has(id))) {
      return bad(`The picks of ${name} do not match its total or the Kadıköy map.`);
    }
    if (p.total !== row.picks[name] || p.share !== row.quantum_share[name]) {
      return bad(`The totals or shares of ${name} differ from results.json.`);
    }
    plans[name] = { total: p.total, share: p.share, picks };
  }
  return { ok: true, value: json as unknown as HowFile & { plans: typeof plans } };
}

/** Checks the fixture against its own counts (the numbers of step 01 are read from it). */
export function checkFixture(fixture: FixtureFacts & { counts?: { points: number; walking_edges: number } }): string | null {
  if (fixture.counts && (fixture.counts.points !== fixture.points.length || fixture.counts.walking_edges !== fixture.walking_edges.length)) {
    return "The Kadıköy fixture's counts do not match its lists.";
  }
  return null;
}

export interface HowData {
  fixture: FixtureFacts;
  how: HowFile;
}

/** Check everything that was loaded. A failure is a plain reason; no numbers are kept. */
export function checkHowData(raw: { how: unknown; results: unknown; fixture: unknown }): { ok: true; value: HowData } | { ok: false; reason: string } {
  const r = validateResults(raw.results);
  if (!r.ok) return { ok: false, reason: `results.json: ${r.reason}` };
  const fx = raw.fixture as FixtureFacts & { counts?: { points: number; walking_edges: number } };
  if (!isRecord(fx) || !Array.isArray(fx.points) || !Array.isArray(fx.walking_edges) || typeof fx.r !== "number") {
    return { ok: false, reason: "The Kadıköy fixture could not be read." };
  }
  const fxProblem = checkFixture(fx);
  if (fxProblem) return { ok: false, reason: fxProblem };
  const h = checkHowFile(raw.how, r.value, fx);
  if (!h.ok) return h;
  return { ok: true, value: { fixture: fx, how: h.value } };
}

/** 2096 -> "2,096". */
export function fmt(n: number): string {
  return n.toLocaleString("en-US");
}

export interface HowStep {
  n: 1 | 2 | 3 | 4;
  number: string;
  title: string;
  description: string;
}

export const STEPS: readonly HowStep[] = [
  { n: 1, number: "01", title: "Read the map", description: "Each dot is a place. A line joins two places that are too close to both be picked." },
  { n: 2, number: "02", title: "Run the atoms", description: "A small group of points becomes atoms. The simulation shows how often each one lights up." },
  { n: 3, number: "03", title: "Compare four plans", description: "Four plans pick on the same map, side by side, each with the share of picks that came from the atoms." },
  { n: 4, number: "04", title: "Experiment in the lab", description: "Change the shots, the run number or the distance, and see what changes." },
];

/** The Plate says "A REAL RUN · #1" on steps 02 to 04 only. */
export function showsRunLabel(step: number): boolean {
  return step >= 2 && step <= 4;
}

const SHORT: Record<PlanName, string> = {
  Atoms_Alone: "atoms alone",
  Hybrid: "atoms + rules",
  Annealing_Rules: "annealing + rules",
  Coin_Flip_Rules: "coin flip + rules",
};

/** The Glass caption of a step. Numbers come only from the fixture and the checked How_File. */
export function captionFor(step: 1 | 2 | 3 | 4, d: HowData): string {
  switch (step) {
    case 1:
      return `Kadıköy \u00b7 ${fmt(d.fixture.points.length)} cafés \u00b7 ${fmt(d.fixture.walking_edges.length)} pairs within a ${fmt(d.fixture.r)} m walk.`;
    case 2:
      return `One group of ${fmt(d.how.group.ids.length)} cafés from run #${d.how.run_number}, as atoms. The glow is how often each lit up in the simulation's shots.`;
    case 3:
      return `Run #${d.how.run_number} on the map: the ${fmt(d.how.plans.Hybrid.total)} picks of atoms + rules. The four totals are in the box.`;
    case 4: {
      const parts = CARD_ORDER.map((k) => `${SHORT[k]} ${d.how.plans[k].share}%`);
      return `How many picks came from the atoms in run #${d.how.run_number}: ${parts.join(", ")}.`;
    }
  }
}

/** Shown on the Plate instead of the captions when a check failed. No number in it. */
export function noticeFor(reason: string): string {
  return `The numbers for this section could not be checked, so they are not shown. ${reason}`;
}

/** The tab key rule: the index to select after `key`, or null when the key is not for the tablist. */
export function tabTarget(key: string, index: number, count: number): number | null {
  switch (key) {
    case "ArrowRight":
    case "ArrowDown":
      return (index + 1) % count;
    case "ArrowLeft":
    case "ArrowUp":
      return (index - 1 + count) % count;
    case "Home":
      return 0;
    case "End":
      return count - 1;
    default:
      return null;
  }
}

/** Fetch the three files (same origin) and check them. */
export async function loadHowData(
  fetcher: (url: string) => Promise<Response> = (u) => fetch(u),
): Promise<{ ok: true; value: HowData } | { ok: false; reason: string }> {
  try {
    const get = async (url: string): Promise<unknown> => {
      const res = await fetcher(url);
      if (!res.ok) throw new Error(`${url} could not be loaded (status ${res.status}).`);
      return res.json();
    };
    const [how, results, fixture] = await Promise.all([get("./how-it-works.json"), get("./results.json"), get(`./${FIXTURES_DIR}place_kadikoy.json`)]);
    return checkHowData({ how, results, fixture });
  } catch (e) {
    return { ok: false, reason: e instanceof Error ? e.message : "A file could not be loaded." };
  }
}
