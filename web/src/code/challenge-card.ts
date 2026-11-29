// The Challenge cards (code spec, Requirement 6.6): the goal in one sentence, what counts as
// solved, and two hints shown one at a time on request. The texts are in challenges.json, the file
// the engine's Check and pytest use, so the card and the Check cannot drift apart.
import data from "../../../engine/src/atommap/code/challenges.json";

export interface ChallengeCard {
  id: string;
  title: string;
  goal: string;
  solved_when: string;
  hints: readonly [string, string];
}

export const CARDS: readonly ChallengeCard[] = (data.challenges as unknown as ChallengeCard[]).map((c) => ({
  id: c.id,
  title: c.title,
  goal: c.goal,
  solved_when: c.solved_when,
  hints: [c.hints[0], c.hints[1]] as const,
}));

export function cardById(id: string | null | undefined): ChallengeCard | undefined {
  return CARDS.find((c) => c.id === id);
}

/** The label of the hint button after `shown` hints are open; null when both are open. */
export function hintButtonText(shown: number): string | null {
  return shown === 0 ? "Show hint 1" : shown === 1 ? "Show hint 2" : null;
}

export interface CardView {
  el: HTMLElement;
  /** Show the card of this Item, or hide the card when it is an Example. */
  show(id: string, solved: boolean): void;
  hide(): void;
}

function make<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

export function createChallengeCard(): CardView {
  const el = make("section", "code-card");
  el.setAttribute("aria-label", "Challenge");
  el.hidden = true;
  const goal = make("p", "code-card-goal");
  const solvedWhen = make("p", "code-card-when");
  const badge = make("p", "code-card-solved", "Solved in this browser.");
  const hints = make("ol", "code-card-hints");
  hints.tabIndex = -1;
  const btn = make("button", "code-btn quiet");
  btn.type = "button";
  el.append(goal, solvedWhen, badge, hints, btn);

  /** How many hints are open, per Challenge, for this visit. */
  const shown = new Map<string, number>();
  let card: ChallengeCard | undefined;

  function paint(): void {
    if (!card) return;
    const n = shown.get(card.id) ?? 0;
    hints.replaceChildren(...card.hints.slice(0, n).map((h) => make("li", undefined, h)));
    hints.hidden = n === 0;
    const label = hintButtonText(n);
    btn.hidden = label === null;
    if (label) btn.textContent = label;
  }

  btn.addEventListener("click", () => {
    if (!card) return;
    const n = shown.get(card.id) ?? 0;
    if (n >= 2) return;
    shown.set(card.id, n + 1);
    paint();
    // Keep the focus on the button while it is there; the new hint is in the list just above it.
    (btn.hidden ? hints : btn).focus({ preventScroll: true });
  });

  return {
    el,
    show(id, solved) {
      card = cardById(id);
      el.hidden = !card;
      if (!card) return;
      goal.textContent = `Goal: ${card.goal}`;
      solvedWhen.textContent = `Solved when: ${card.solved_when}`;
      badge.hidden = !solved;
      paint();
    },
    hide() {
      card = undefined;
      el.hidden = true;
    },
  };
}
