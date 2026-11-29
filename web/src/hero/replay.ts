// The Hero_Ring's pure part (experience spec, Requirements 29.5 to 29.9 and 30; design "The hero").
// Everything here is a count over the recorded shots in `web/public/hero-shots.json`, or a sentence
// with fixed words and those counts. No DOM, no clock, no random draw.

export interface HeroShots {
  v: 1;
  seed: 1;
  source: string;
  versions: { braket_sdk: string; simulator: string; numpy: string; python: string };
  program: { atoms: number; side_m: number; omega: number; t_s: number; steps: number; shots: number; c6: number; cut_m: number };
  positions_um: [number, number][];
  /** shots x atoms, 1 = lit, in Braket's own order. */
  shots: (0 | 1)[][];
  /** The replay order, a permutation of 0 to shots - 1. */
  order: number[];
  order_note: string;
  freq: number[];
}

export const ORDER_NOTE =
  "Braket's local simulator returns the shots grouped by outcome. The replay order is a fixed shuffle of them (numpy default_rng(1)). The order of the shots carries no meaning; only the set of shots does.";

const isNum = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const isStr = (x: unknown): x is string => typeof x === "string";

/** Check the shape of the parsed file. Returns the file, or null when anything is off. */
export function parseHeroShots(raw: unknown): HeroShots | null {
  if (typeof raw !== "object" || raw === null) return null;
  const f = raw as Record<string, unknown>;
  if (f.v !== 1 || f.seed !== 1 || !isStr(f.source) || !isStr(f.order_note)) return null;
  const ver = f.versions as Record<string, unknown> | null;
  if (!ver || !isStr(ver.braket_sdk) || !isStr(ver.simulator) || !isStr(ver.numpy) || !isStr(ver.python)) return null;
  const p = f.program as Record<string, unknown> | null;
  if (!p) return null;
  for (const key of ["atoms", "side_m", "omega", "t_s", "steps", "shots", "c6", "cut_m"]) if (!isNum(p[key])) return null;
  const n = p.atoms as number;
  const total = p.shots as number;
  if (!Number.isInteger(n) || n < 1 || !Number.isInteger(total) || total < 1 || (p.cut_m as number) <= 0) return null;
  const pos = f.positions_um;
  if (!Array.isArray(pos) || pos.length !== n) return null;
  for (const q of pos) if (!Array.isArray(q) || q.length !== 2 || !isNum(q[0]) || !isNum(q[1])) return null;
  const shots = f.shots;
  if (!Array.isArray(shots) || shots.length !== total) return null;
  for (const row of shots) {
    if (!Array.isArray(row) || row.length !== n) return null;
    for (const c of row) if (c !== 0 && c !== 1) return null;
  }
  const order = f.order;
  if (!Array.isArray(order) || order.length !== total) return null;
  const seen = new Set<number>();
  for (const o of order) {
    if (!Number.isInteger(o) || o < 0 || o >= total || seen.has(o)) return null;
    seen.add(o);
  }
  const freq = f.freq;
  if (!Array.isArray(freq) || freq.length !== n) return null;
  for (let k = 0; k < n; k++) {
    if (!isNum(freq[k])) return null;
    let c = 0;
    for (const row of shots as number[][]) c += row[k];
    // The file stores the frequencies rounded to two decimals.
    if (Math.abs(c / total - (freq[k] as number)) > 0.005 + 1e-9) return null;
  }
  return f as unknown as HeroShots;
}

/** Fetch the file with the given fetcher and check its shape. Null when it cannot be loaded or is wrong. */
export async function loadHeroShots(fetcher: (url: string) => Promise<Response> = (u) => fetch(u)): Promise<HeroShots | null> {
  try {
    const res = await fetcher("./hero-shots.json");
    if (!res.ok) return null;
    return parseHeroShots(await res.json());
  } catch {
    return null;
  }
}

/** The two neighbours of atom k around the ring of n atoms: (k - 1) mod n and (k + 1) mod n. */
export function neighbours(k: number, n: number): [number, number] {
  return [(((k - 1) % n) + n) % n, (k + 1) % n];
}

/** Every pair (i < j) closer than the program's cut, from the positions. */
export function lines(file: HeroShots): [number, number][] {
  const out: [number, number][] = [];
  const p = file.positions_um;
  for (let i = 0; i < p.length; i++) {
    for (let j = i + 1; j < p.length; j++) {
      if (Math.hypot(p[i][0] - p[j][0], p[i][1] - p[j][1]) * 1e-6 < file.program.cut_m) out.push([i, j]);
    }
  }
  return out;
}

export interface Frame {
  /** Which atoms are lit in the shot just shown (all false before the first shot). */
  lit: boolean[];
  /** How many of the shown shots each atom was lit in. */
  counts: number[];
  /** How many shots are shown. */
  shown: number;
  /** In how many shown shots two neighbouring atoms were both lit. */
  neighboursBoth: number;
}

/** The state after `i` shots of the sequence `seq` (i is clamped to 0 .. seq.length). */
export function frame(file: HeroShots, seq: readonly number[], i: number): Frame {
  const n = file.positions_um.length;
  const shown = Math.max(0, Math.min(seq.length, Math.floor(i)));
  const counts = new Array<number>(n).fill(0);
  let both = 0;
  for (let t = 0; t < shown; t++) {
    const row = file.shots[seq[t]];
    for (let k = 0; k < n; k++) counts[k] += row[k];
    for (let k = 0; k < n; k++) {
      if (row[k] === 1 && row[neighbours(k, n)[1]] === 1) {
        both++;
        break;
      }
    }
  }
  const lit = new Array<boolean>(n).fill(false);
  if (shown > 0) {
    const row = file.shots[seq[shown - 1]];
    for (let k = 0; k < n; k++) lit[k] = row[k] === 1;
  }
  return { lit, counts, shown, neighboursBoth: both };
}

/** The replay order filtered to the shots in which atom k lit up. */
export function followSequence(file: HeroShots, k: number): number[] {
  return file.order.filter((s) => file.shots[s][k] === 1);
}

/** Over all recorded shots: in how many atom k lit up, and in how many it lit up together with a neighbour. */
export function followStats(file: HeroShots, k: number): { lit: number; withNeighbour: number } {
  const n = file.positions_um.length;
  const [a, c] = neighbours(k, n);
  let lit = 0;
  let withNeighbour = 0;
  for (const row of file.shots) {
    if (row[k] !== 1) continue;
    lit++;
    if (row[a] === 1 || row[c] === 1) withNeighbour++;
  }
  return { lit, withNeighbour };
}

export interface HeroCaptionState {
  shown: number;
  total: number;
  /** Shots so far in which two neighbours were both lit. */
  both: number;
  touch: boolean;
  reduced: boolean;
}

export function heroCaption(s: HeroCaptionState): string {
  const count = s.reduced ? "All 100 shots." : `Shot ${s.shown} of ${s.total}.`;
  const together =
    s.both === 0
      ? "Neighbours lit up together in 0 shots: the blockade."
      : `Neighbours lit up together in ${s.both} ${s.both === 1 ? "shot" : "shots"} so far.`;
  const last = s.touch ? "Tap an atom to follow it." : "Point at an atom to follow it.";
  return `Six atoms, ${s.total} real shots recorded from Braket's local simulator. ${count} ${together} ${last}`;
}

export interface FollowCaptionState {
  /** The followed atom, counted from 1. */
  atom: number;
  /** In how many of the recorded shots it lit up. */
  lit: number;
  total: number;
  /** Followed shots replayed so far. */
  replayed: number;
  /** The two neighbours, counted from 1. */
  neighbours: [number, number];
  /** In how many shots it lit up together with a neighbour. */
  withNeighbour: number;
  reduced: boolean;
}

export function followCaption(s: FollowCaptionState): string {
  if (s.lit === 0) return `Atom ${s.atom} lit up in 0 of the ${s.total} recorded shots, so there is nothing to replay.`;
  const replay = s.reduced ? "" : ` Replaying those: ${s.replayed} of ${s.lit}.`;
  const end = s.withNeighbour === 0 ? `in 0: the blockade.` : `in ${s.withNeighbour}.`;
  return `Atom ${s.atom} lit up in ${s.lit} of the ${s.total} recorded shots.${replay} Its neighbours ${s.neighbours[0]} and ${s.neighbours[1]} lit up with it ${end}`;
}

/** The live region text, said once per selection. */
export function followAnnouncement(file: HeroShots, k: number): string {
  const n = file.positions_um.length;
  const { lit, withNeighbour } = followStats(file, k);
  const [a, c] = neighbours(k, n);
  return `Following atom ${k + 1}: it lit up in ${lit} of ${file.shots.length} shots, and its neighbours ${a + 1} and ${c + 1} lit up with it in ${withNeighbour}.`;
}
