// The Home_Page (pages spec, Requirement 5): the hero and the Path_Strip, and nothing else. The hero
// title is the Page_Heading. Built once and kept: `hide()` pauses the Hero_Ring replay and `show()`
// resumes it, so a replay that ended or that the visitor paused keeps its state (Requirement 14.4, 14.5).

import type { ContentPage } from "./content-page";
import { createHero, type HeroOptions } from "./hero";
import { MAPS } from "./maps";
import { createPathStrip } from "./path-strip";

export interface HomePageOptions {
  /** Test hook: where the Hero_Shots come from. */
  loadShots?: HeroOptions["loadShots"];
  codeArea?: boolean;
}

export function createHomePage(opts: HomePageOptions = {}): ContentPage {
  const el = document.createElement("main");
  el.className = "scene scene-home";
  const hero = createHero({
    isListed: (s) => MAPS.some((m) => m.slug === s),
    parkTreesReleased: MAPS.some((m) => (m.slug as string) === "park-trees"),
    loadShots: opts.loadShots,
    codeArea: opts.codeArea,
  });
  const strip = createPathStrip({ listed: () => MAPS.map((m) => m.slug), codeArea: opts.codeArea });
  el.append(hero.el, strip.el);
  return {
    id: "home",
    el,
    h1: () => hero.title,
    sections: () => [],
    onSections: () => {},
    onActive: () => {},
    goTo: () => {},
    show() {
      hero.refresh();
      strip.refresh();
      hero.setActive(true);
    },
    hide() {
      hero.setActive(false);
    },
    enterParts: () => [hero.el, strip.el],
  };
}
