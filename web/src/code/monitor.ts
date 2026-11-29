// The two monitor animations of the Code_Area (code spec, Requirements 10.3 and 10.8):
// "the line on" (a thin teal line grows across the middle, then opens into the terminal) and
// "the TV off" (the code area squeezes to a line, then to a dot). Classes only: the look is in
// style.css. Each function takes `alive`, which says whether the screen that started it is still
// the current one (the session guard), so a late timer never changes a screen that has moved on.
// With reduced motion nothing is added and the final state shows at once.

export interface ClassTarget {
  classList: { add(...tokens: string[]): void; remove(...tokens: string[]): void };
}

/** The line grows across the middle. */
export const LINE_MS = 300;
/** The line opens into the terminal. */
export const OPEN_MS = 400;
/** The code area squeezes to a line, then the line to a dot. */
export const SQUEEZE_MS = 200;
export const DOT_MS = 200;

export const MONITOR_CLASSES = ["is-line", "is-opening"] as const;
export const TV_CLASSES = ["is-tv-squeeze", "is-tv-dot"] as const;

type Wait = (ms: number) => Promise<void>;
const realWait: Wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** Resolves true when the terminal is fully open, false when `alive` turned false on the way. */
export async function monitorOn(term: ClassTarget, reduced: boolean, alive: () => boolean, wait: Wait = realWait): Promise<boolean> {
  if (reduced) return true;
  term.classList.add("is-line");
  await wait(LINE_MS);
  if (!alive()) return false;
  term.classList.remove("is-line");
  term.classList.add("is-opening");
  await wait(OPEN_MS);
  if (!alive()) return false;
  term.classList.remove("is-opening");
  return true;
}

/** Resolves true when the dot is reached, false when `alive` turned false on the way. */
export async function tvOff(area: ClassTarget, reduced: boolean, alive: () => boolean, wait: Wait = realWait): Promise<boolean> {
  if (reduced) return true;
  area.classList.add("is-tv-squeeze");
  await wait(SQUEEZE_MS);
  if (!alive()) return false;
  area.classList.add("is-tv-dot");
  await wait(DOT_MS);
  return alive();
}

export function clearMonitor(el: ClassTarget): void {
  el.classList.remove(...MONITOR_CLASSES);
}

export function clearTv(el: ClassTarget): void {
  el.classList.remove(...TV_CLASSES);
}
