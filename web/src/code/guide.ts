// The Guide strip (code spec, Requirement 6; design "The Guide and the words"): one step at a
// time with Back, Next and "step N of M", like the Tutor strip, with its own polite live region.
// A word a step uses is explained under it the first time the visit meets it. Text by textContent.
import { GUIDES, type GuideStep } from "./guides";
import { wordById, type WordId } from "./words";

export interface Guide {
  el: HTMLElement;
  /** Show this Item's step (clamped to its Guide). */
  show(itemId: string, step: number): void;
}

export interface GuideDeps {
  /** A step is shown: highlight its anchors, keep the step in the Code_Store. */
  onStep(itemId: string, step: number, s: GuideStep): void;
}

export function stepsOf(itemId: string): readonly GuideStep[] {
  return GUIDES[itemId] ?? [];
}

export function clampStep(itemId: string, step: number): number {
  const n = stepsOf(itemId).length;
  if (n === 0) return 0;
  return Math.min(n - 1, Math.max(0, Math.trunc(step) || 0));
}

export function createGuide(deps: GuideDeps): Guide {
  const el = document.createElement("section");
  el.className = "code-guide";
  el.setAttribute("aria-label", "Guide");
  const text = document.createElement("p");
  text.className = "code-guide-text";
  const defs = document.createElement("dl");
  defs.className = "code-guide-words";
  const nav = document.createElement("div");
  nav.className = "code-guide-nav";
  const back = document.createElement("button");
  back.type = "button";
  back.className = "code-btn quiet";
  back.textContent = "Back";
  const count = document.createElement("span");
  count.className = "code-guide-count";
  const next = document.createElement("button");
  next.type = "button";
  next.className = "code-btn quiet";
  next.textContent = "Next";
  nav.append(back, count, next);
  const live = document.createElement("p");
  live.className = "visually-hidden";
  live.setAttribute("aria-live", "polite");
  el.append(text, defs, nav, live);

  /** The step where each word was first explained in this visit, so Back shows it there again. */
  const firstAt = new Map<WordId, string>();
  let item = "";
  let step = 0;

  function render(announce: boolean): void {
    const steps = stepsOf(item);
    const s = steps[step];
    if (!s) {
      el.hidden = true;
      return;
    }
    el.hidden = false;
    text.textContent = s.text;
    const key = `${item}:${step}`;
    const shown = (s.words ?? []).filter((w) => {
      if (!firstAt.has(w)) firstAt.set(w, key);
      return firstAt.get(w) === key;
    });
    defs.replaceChildren(
      ...shown.flatMap((w) => {
        const word = wordById(w);
        const dt = document.createElement("dt");
        dt.textContent = word.term;
        const dd = document.createElement("dd");
        dd.textContent = word.text;
        return [dt, dd];
      }),
    );
    defs.hidden = shown.length === 0;
    count.textContent = `step ${step + 1} of ${steps.length}`;
    back.disabled = step === 0;
    next.disabled = step === steps.length - 1;
    if (announce) live.textContent = `Step ${step + 1} of ${steps.length}. ${s.text}`;
    deps.onStep(item, step, s);
  }

  back.addEventListener("click", () => {
    if (step > 0) {
      step--;
      render(true);
    }
  });
  next.addEventListener("click", () => {
    if (step < stepsOf(item).length - 1) {
      step++;
      render(true);
    }
  });

  return {
    el,
    show(itemId, n) {
      item = itemId;
      step = clampStep(itemId, n);
      render(false);
    },
  };
}
