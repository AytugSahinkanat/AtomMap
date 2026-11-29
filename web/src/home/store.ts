// The Home_Store (experience spec, design "Path_Strip and Home_Store"): what this visitor has done
// on this device, in localStorage only. Task 21 needs `lastMap` (the Lab link); the path counts and
// the run hook come with task 23, which extends this file.
//
// Every access is in a try/catch with a shape check: no storage, a throwing storage or data of the
// wrong shape means an empty store, never an error on screen.

import { isMapSlug } from "../scenes/router";

export const HOME_KEY = "atommap.home.v1";

export type HomeTab = "places" | "rules" | "own";

export interface HomeStore {
  v: 1;
  ran: string[];
  experiments: string[];
  lastMap: string | null;
  tab: HomeTab | null;
}

export type StoreLike = Pick<Storage, "getItem" | "setItem">;

export function emptyHome(): HomeStore {
  return { v: 1, ran: [], experiments: [], lastMap: null, tab: null };
}

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const isStrings = (x: unknown): x is string[] => Array.isArray(x) && x.every((v) => typeof v === "string");

/** Only a well-formed store is accepted. Unknown map slugs are dropped, not an error. */
export function isHomeStore(x: unknown): x is HomeStore {
  if (!isObj(x) || x.v !== 1) return false;
  if (!isStrings(x.ran) || !isStrings(x.experiments)) return false;
  if (!(x.lastMap === null || typeof x.lastMap === "string")) return false;
  if (!(x.tab === null || x.tab === "places" || x.tab === "rules" || x.tab === "own")) return false;
  return true;
}

export function browserHome(): StoreLike | null {
  try {
    return typeof window === "undefined" ? null : (window.localStorage ?? null);
  } catch {
    return null;
  }
}

export function loadHome(storage: StoreLike | null): HomeStore {
  if (storage === null) return emptyHome();
  try {
    const raw = storage.getItem(HOME_KEY);
    if (typeof raw !== "string") return emptyHome();
    const parsed: unknown = JSON.parse(raw);
    if (!isHomeStore(parsed)) return emptyHome();
    const ran = [...new Set(parsed.ran.filter(isMapSlug))];
    return {
      v: 1,
      ran,
      experiments: [...new Set(parsed.experiments)],
      lastMap: parsed.lastMap !== null && isMapSlug(parsed.lastMap) ? parsed.lastMap : null,
      tab: parsed.tab,
    };
  } catch {
    return emptyHome();
  }
}

/** Never throws: a full or blocked storage just keeps nothing. */
export function saveHome(storage: StoreLike | null, h: HomeStore): void {
  if (storage === null) return;
  try {
    storage.setItem(HOME_KEY, JSON.stringify(h));
  } catch {
    // Full, blocked or gone: the app works as without the store.
  }
}

/** A run finished on this map: it counts as run and becomes the last map. */
export function recordRun(h: HomeStore, slug: string): HomeStore {
  return { ...h, ran: h.ran.includes(slug) ? h.ran : [...h.ran, slug], lastMap: slug };
}
