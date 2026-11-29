// The Code_Store (code spec, Requirement 4.4; design "The Code_Store"): the visitor's code per
// Item, the Guide step, the solved Challenges and the visit flag, in this browser's localStorage.
// Every access is in a try/catch with a shape check: without storage the code area works and
// forgets on reload.

export const CODE_STORE_KEY = "atommap.code.v1";

export interface CodeStore {
  v: 1;
  code: Record<string, string>;
  step: Record<string, number>;
  solved: string[];
  visited: boolean;
  last: string | null;
}

export type StoreLike = Pick<Storage, "getItem" | "setItem">;

export function emptyStore(): CodeStore {
  return { v: 1, code: {}, step: {}, solved: [], visited: false, last: null };
}

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);

/** Only a well-formed store is accepted; anything else is treated as empty. */
export function isCodeStore(x: unknown): x is CodeStore {
  if (!isObj(x) || x.v !== 1) return false;
  if (!isObj(x.code) || !Object.values(x.code).every((v) => typeof v === "string")) return false;
  if (!isObj(x.step) || !Object.values(x.step).every((v) => Number.isInteger(v) && (v as number) >= 0)) return false;
  if (!Array.isArray(x.solved) || !x.solved.every((v) => typeof v === "string")) return false;
  if (typeof x.visited !== "boolean") return false;
  if (!(x.last === null || typeof x.last === "string")) return false;
  return true;
}

export function browserStore(): StoreLike | null {
  try {
    return typeof window === "undefined" ? null : (window.localStorage ?? null);
  } catch {
    return null;
  }
}

export function loadStore(storage: StoreLike | null): CodeStore {
  if (storage === null) return emptyStore();
  try {
    const raw = storage.getItem(CODE_STORE_KEY);
    if (typeof raw !== "string") return emptyStore();
    const parsed: unknown = JSON.parse(raw);
    return isCodeStore(parsed) ? parsed : emptyStore();
  } catch {
    return emptyStore();
  }
}

/** Never throws: a full or blocked storage just keeps nothing. */
export function saveStore(storage: StoreLike | null, s: CodeStore): void {
  if (storage === null) return;
  try {
    storage.setItem(CODE_STORE_KEY, JSON.stringify(s));
  } catch {
    // Full, blocked or gone: the code area works as without the store.
  }
}

/** Remember a solved Challenge (Requirement 7.5). Returns true when it was new. */
export function markSolved(s: CodeStore, id: string): boolean {
  if (s.solved.includes(id)) return false;
  s.solved.push(id);
  return true;
}
