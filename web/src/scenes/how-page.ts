// The How_Page (pages spec, Requirement 6): the eyebrow, the Page_Heading and the four How_It_Works
// tabs with their pictures. Built once and kept, so the selected step survives a visit to another page.
// The sections of the page are the four steps (tab sections): the highlight follows the selection.

import type { ContentPage } from "./content-page";
import { createHowItWorks, type HowItWorks } from "./how-it-works";
import { sectionsFor, type Section } from "./page-model";
import { prefersReducedMotion } from "./transitions";
import { STEPS } from "../howitworks/data";

export const HOW_TITLE = "Four steps on a real map";
export const HOW_EYEBROW = "HOW IT WORKS";

export function createHowPage(opts: { how?: HowItWorks } = {}): ContentPage & { how: HowItWorks } {
  const how = opts.how ?? createHowItWorks();
  const el = document.createElement("main");
  el.className = "scene scene-how";
  el.setAttribute("aria-labelledby", "how-page-title");
  const head = document.createElement("section");
  head.className = "how-head ground-line";
  const eyebrow = document.createElement("p");
  eyebrow.className = "eyebrow how-eyebrow";
  eyebrow.textContent = HOW_EYEBROW;
  const h1 = document.createElement("h1");
  h1.id = "how-page-title";
  h1.tabIndex = -1;
  h1.textContent = HOW_TITLE;
  head.append(eyebrow, h1);
  el.append(head, how.el);

  const activeCbs: ((id: string) => void)[] = [];
  how.onActive((step) => {
    for (const cb of activeCbs) cb(String(step));
  });

  return {
    id: "how",
    el,
    how,
    h1: () => h1,
    sections: () => sectionsFor("how", { shownGroups: [], steps: STEPS, measured: null }),
    onSections: () => {},
    onActive: (cb) => void activeCbs.push(cb),
    goTo(s: Section) {
      const n = Number(s.id);
      if (n !== 1 && n !== 2 && n !== 3 && n !== 4) return;
      how.select(n);
      const tab = how.tabs()[n - 1];
      tab.parentElement?.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "start" });
      tab.focus({ preventScroll: true });
    },
    show() {
      void how.load();
    },
    hide() {},
    enterParts: () => [eyebrow, h1, how.el],
  };
}
