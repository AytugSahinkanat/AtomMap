// The Items of the code area (code spec, Requirement 8). The starting code of each Item is a plain
// .py file of the engine package (engine/src/atommap/code/items/), shipped with the engine bundle;
// the page reads it from the same origin. The Challenges come in part 2.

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
