// The page model (pages spec, design "Side panel model" and "Active section rule"): the four
// Content_Pages, the page list of the Side_Panel, the Page_Sections of each page and the rule that
// picks the Active_Section. Pure: no DOM, no storage.

import type { HomeTab } from "../home/store";
import { STEPS } from "../howitworks/data";
import { MEASURED_FIRST_ID, MEASURED_PROTOCOL_ID, MEASURED_SUMMARY_ID, ADDED_HEADING, FIRST_RUNS_HEADING, SUMMARY_HEADING, measuredAddedId } from "../screens/results";
import { GROUPS } from "./map-tabs";
import type { PageId } from "./router";
import { navItems, type NavPart } from "./top-bar";

export interface PageDef {
  id: PageId;
  label: string;
  href: string;
  h1: string;
  announce: string;
}

/** The Content_Pages, Home first, then in the order of the Nav. */
export const PAGES: readonly PageDef[] = [
  { id: "home", label: "Home", href: "#/", h1: "Pick as many points as you can on a real map.", announce: "Home" },
  { id: "maps", label: "Maps", href: "#/maps", h1: "Choose a map", announce: "Choose a map" },
  { id: "labpick", label: "Lab", href: "#/lab", h1: "Choose a map for the lab", announce: "Choose a map for the lab" },
  { id: "how", label: "How it works", href: "#/how", h1: "Four steps on a real map", announce: "How it works" },
  { id: "measured", label: "What we measured", href: "#/results", h1: "What we measured", announce: "What we measured" },
];

export const ON_THIS_PAGE = "On this page";
/** The accessible name of the Side_Panel's nav: it holds only the sections (look spec, Requirement 7). */
export const PANEL_NAV_LABEL = ON_THIS_PAGE;

export type Section =
  | { kind: "anchor"; id: string; label: string; target: string }
  | { kind: "tab"; id: string; label: string };

export interface SectionCtx {
  shownGroups: readonly HomeTab[];
  steps: readonly { number: string; title: string }[];
  measured: { firstRuns: number; addedBlockIds: readonly string[] } | null;
}

export type PagePart = "home" | NavPart;

export interface PageLink {
  part: PagePart;
  label: string;
  href: string;
  current: boolean;
}

/** The part of the Nav that stands for a page. */
const PART_OF: Record<PageId, PagePart> = { home: "home", how: "how", maps: "maps", labpick: "lab", measured: "measured" };

/** "Home" followed by the Nav items, so the panel and the Nav cannot drift. `page` null marks none (map Scenes, Lab, Code). */
export function pageList(page: PageId | null, codeArea: boolean): PageLink[] {
  const current = page === null ? null : PART_OF[page];
  const items: PageLink[] = [{ part: "home", label: "Home", href: "#/", current: current === "home" }];
  for (const n of navItems(null, codeArea)) {
    items.push({ part: n.part, label: n.label, href: n.href, current: current === n.part });
  }
  return items;
}

/** The Page_Sections of a page for what is on it now. */
export function sectionsFor(page: PageId, ctx: SectionCtx): Section[] {
  switch (page) {
    case "home":
      return [];
    case "how":
      return ctx.steps.slice(0, 4).map((s, i) => ({ kind: "tab", id: String(i + 1), label: `${s.number} ${s.title}` }));
    case "maps":
    case "labpick":
      return GROUPS.filter((g) => ctx.shownGroups.includes(g.id)).map((g) => ({ kind: "tab", id: g.id, label: g.label }));
    case "measured": {
      if (ctx.measured === null) return [];
      const out: Section[] = [
        { kind: "anchor", id: MEASURED_SUMMARY_ID, label: SUMMARY_HEADING, target: MEASURED_SUMMARY_ID },
        { kind: "anchor", id: MEASURED_PROTOCOL_ID, label: "Protocol", target: MEASURED_PROTOCOL_ID },
        { kind: "anchor", id: MEASURED_FIRST_ID, label: FIRST_RUNS_HEADING(ctx.measured.firstRuns), target: MEASURED_FIRST_ID },
      ];
      const ids = ctx.measured.addedBlockIds;
      for (const b of ids) {
        const id = measuredAddedId(b);
        out.push({ kind: "anchor", id, label: ids.length >= 2 ? `${ADDED_HEADING}: ${b}` : ADDED_HEADING, target: id });
      }
      return out;
    }
  }
}

/** The Active_Section of an anchor page: the last section with top <= line (the first when none), the last at the page end. */
export function pickActiveSection(sections: readonly { id: string; top: number }[], line: number, atBottom: boolean): string | null {
  if (sections.length === 0) return null;
  if (atBottom) return sections[sections.length - 1].id;
  let pick = sections[0].id;
  for (const s of sections) if (s.top <= line) pick = s.id;
  return pick;
}
