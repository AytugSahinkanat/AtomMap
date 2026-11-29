// The Items of the code area (code spec, Requirement 8). The starting code of each Item is a plain
// .py file of the engine package (engine/src/atommap/code/items/), shipped with the engine bundle;
// the page reads it from the same origin. A Challenge's card (goal, what counts as solved, hints)
// is in challenge-card.ts, from the same challenges.json that pytest checks.

export type ItemKind = "example" | "challenge";

export interface Item {
  id: string;
  kind: ItemKind;
  title: string;
  /** One line under the title in the list. */
  blurb: string;
  /** The file name in engine/atommap/code/items/. */
  file: string;
}

export const ITEMS: readonly Item[] = [
  { id: "ring", kind: "example", title: "Six atoms in a ring", blurb: "Your first simulation: the blockade on a ring.", file: "ring.py" },
  { id: "two-atoms", kind: "example", title: "Move two atoms apart", blurb: "Where does the blockade stop?", file: "two_atoms.py" },
  { id: "your-graph", kind: "example", title: "Your own graph", blurb: "The AtomMap engine on points you choose.", file: "your_graph.py" },
  { id: "ring-of-seven", kind: "challenge", title: "Ring of seven", blurb: "Pick 7 atoms in a ring, no two neighbours.", file: "ring_of_seven.py" },
  { id: "tangled-eight", kind: "challenge", title: "The tangled eight", blurb: "Eight points with lines between some.", file: "tangled_eight.py" },
  { id: "no-safe-first-pick", kind: "challenge", title: "No safe first pick", blurb: "Ten points where the safe rule can't start.", file: "no_safe_first_pick.py" },
];

export const FIRST_ITEM = "ring";

export function itemById(id: string | null | undefined): Item | undefined {
  return ITEMS.find((i) => i.id === id);
}

/** Where the starting code of an Item is on the site (same origin, relative to the page). */
export function itemUrl(item: Item): string {
  return `engine/atommap/code/items/${item.file}`;
}

const cache = new Map<string, string>();

/** The starting code of an Item. Fetched once from the same origin, never from a link or the hash. */
export async function loadItemCode(item: Item, fetcher: (url: string) => Promise<Response> = (u) => fetch(u)): Promise<string> {
  const hit = cache.get(item.id);
  if (hit !== undefined) return hit;
  const res = await fetcher(itemUrl(item));
  if (!res.ok) throw new Error(`The example ${item.title} could not be loaded (HTTP ${res.status}).`);
  const text = (await res.text()).replace(/\r\n/g, "\n");
  cache.set(item.id, text);
  return text;
}
export const CHALLENGE_IDS: readonly string[] = ITEMS.filter((i) => i.kind === "challenge").map((i) => i.id);
