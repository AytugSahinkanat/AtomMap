// The Path_Strip (experience spec, Requirement 31): three Surface cards under the hero that count
// what this visitor did in this browser. The model is pure (tested natively); the DOM is built with
// textContent only. No streaks, badges, points or winner words: only "n of m" and one quiet link.
import { browserStore, loadStore } from "../code/store";
import { CHALLENGE_IDS } from "../code/items";
import { CODE_AREA } from "../settings";
import { browserHome, loadHome, pathCounts, type PathCounts } from "../home/store";
import { labTarget } from "./top-bar";

export interface StripCard {
  step: 1 | 2 | 3;
  label: string;
  title: string;
  text: string;
  complete: boolean;
  /** The quiet "continue" link: only on the first card that is not complete. */
  link: { label: "continue"; href: string | null } | null;
}

/** The cards, from the counts. The third is left out while the code area is off. */
export function stripCards(c: PathCounts, labHref: string): StripCard[] {
  const cards: StripCard[] = [
    {
      step: 1,
      label: "STEP 1",
      title: "Explore the maps",
      text: `${c.maps[0]} of ${c.maps[1]} maps run`,
      complete: c.maps[0] >= c.maps[1],
      link: null,
    },
    {
      step: 2,
      label: "STEP 2",
      title: "Experiment in the lab",
      text: `${c.experiments[0]} of ${c.experiments[1]} experiments`,
      complete: c.experiments[0] >= c.experiments[1],
      link: null,
    },
  ];
  if (c.challenges !== null) {
    cards.push({
      step: 3,
      label: "STEP 3",
      title: "Write your own code",
      text: `${c.challenges[0]} of ${c.challenges[1]} challenges solved`,
      complete: c.challenges[0] >= c.challenges[1],
      link: null,
    });
  }
  for (const card of cards) {
    if (card.step === c.next) {
      // Step 1 scrolls to the maps section (a button, like "Start with a map"): no address.
      card.link = { label: "continue", href: card.step === 1 ? null : card.step === 2 ? labHref : "#/code" };
    }
  }
  return cards;
}

export interface PathStripOptions {
  /** The slugs of the Released_Maps. */
  listed: () => string[];
  /** Scroll to the maps section and focus it. */
  toMaps: () => void;
  codeArea?: boolean;
}

export interface PathStrip {
  el: HTMLElement;
  /** Read the Home_Store and the Code_Store again (read only). */
  refresh(): void;
}

export function createPathStrip(opts: PathStripOptions): PathStrip {
  const codeArea = opts.codeArea ?? CODE_AREA;
  const el = document.createElement("section");
  el.className = "path-strip";
  el.setAttribute("aria-label", "Your path");
  const list = document.createElement("ol");
  list.className = "path-cards";
  el.append(list);

  function refresh(): void {
    const home = loadHome(browserHome());
    const listed = opts.listed();
    let solved: string[] = [];
    if (codeArea) {
      try {
        solved = loadStore(browserStore()).solved.filter((id) => CHALLENGE_IDS.includes(id));
      } catch {
        solved = [];
      }
    }
    const counts = pathCounts(home, listed, solved, codeArea);
    const cards = stripCards(counts, `#/map/${labTarget(home, (s) => listed.includes(s))}/lab`);
    list.replaceChildren(
      ...cards.map((c) => {
        const li = document.createElement("li");
        li.className = `surface path-card${c.complete ? " is-complete" : ""}`;
        li.dataset.step = String(c.step);
        const eyebrow = document.createElement("p");
        eyebrow.className = "eyebrow path-step";
        eyebrow.textContent = c.label;
        const title = document.createElement("h2");
        title.className = "path-title";
        title.textContent = c.title;
        const text = document.createElement("p");
        text.className = "path-count";
        text.textContent = c.text;
        li.append(eyebrow, title, text);
        if (c.link !== null) {
          if (c.link.href === null) {
            const b = document.createElement("button");
            b.type = "button";
            b.className = "path-link";
            b.textContent = c.link.label;
            b.addEventListener("click", () => opts.toMaps());
            li.append(b);
          } else {
            const a = document.createElement("a");
            a.className = "path-link";
            a.href = c.link.href;
            a.textContent = c.link.label;
            li.append(a);
          }
        }
        return li;
      }),
    );
  }
  refresh();
  return { el, refresh };
}
