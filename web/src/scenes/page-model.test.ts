import { describe, expect, it } from "vitest";
import fc from "fast-check";
import committedText from "../../public/results.json?raw";
import type { ResultsFile } from "../data/results";
import { STEPS } from "../howitworks/data";
import { HERO_TITLE } from "./hero";
import { GROUPS } from "./map-tabs";
import { PAGES, pageList, pickActiveSection, sectionsFor, type SectionCtx } from "./page-model";
import { navItems } from "./top-bar";

const COMMITTED: ResultsFile = JSON.parse(committedText);
const HOME = { lastMap: null };
const listed = () => true;
const ALL_GROUPS = GROUPS.map((g) => g.id);
const ctx = (over: Partial<SectionCtx> = {}): SectionCtx => ({ shownGroups: ALL_GROUPS, steps: STEPS, measured: null, ...over });

describe("pageList", () => {
  it("is Home followed by the Nav items", () => {
    for (const codeArea of [true, false]) {
      const list = pageList("home", HOME, listed, codeArea);
      const nav = navItems(HOME, listed, codeArea);
      expect(list.map((l) => l.label)).toEqual(["Home", ...nav.map((n) => n.label)]);
      expect(list.slice(1).map((l) => l.href)).toEqual(nav.map((n) => n.href));
    }
  });

  it("marks only the current page, and none for a Scene", () => {
    expect(pageList("home", HOME, listed, true).filter((l) => l.current).map((l) => l.part)).toEqual(["home"]);
    expect(pageList("measured", HOME, listed, true).filter((l) => l.current).map((l) => l.part)).toEqual(["measured"]);
    expect(pageList(null, HOME, listed, true).some((l) => l.current)).toBe(false);
  });

  it("PAGES has the four pages, Home first, and the Home title is the hero title", () => {
    expect(PAGES.map((p) => p.id)).toEqual(["home", "maps", "how", "measured"]);
    expect(PAGES[0].h1).toBe(HERO_TITLE);
  });
});

describe("sectionsFor with the committed data", () => {
  it("home has none; how has the four steps; maps has the shown groups", () => {
    expect(sectionsFor("home", ctx())).toEqual([]);
    expect(sectionsFor("how", ctx()).map((s) => s.label)).toEqual(STEPS.map((s) => `${s.number} ${s.title}`));
    expect(sectionsFor("maps", ctx({ shownGroups: ["places"] })).map((s) => s.label)).toEqual(["Real places"]);
  });

  it("measured: none while loading; Summary, Protocol, First n runs and the added blocks after", () => {
    expect(sectionsFor("measured", ctx())).toEqual([]);
    const measured = { firstRuns: COMMITTED.runs.length, addedBlockIds: (COMMITTED.added ?? []).map((b) => b.id) };
    const s = sectionsFor("measured", ctx({ measured }));
    expect(s.slice(0, 3).map((x) => x.label)).toEqual(["Summary", "Protocol", `First ${COMMITTED.runs.length} runs`]);
    expect(s).toHaveLength(3 + measured.addedBlockIds.length);
    expect(s.every((x) => x.kind === "anchor")).toBe(true);
  });

  it("two added blocks are told apart by id", () => {
    const s = sectionsFor("measured", ctx({ measured: { firstRuns: 30, addedBlockIds: ["a", "b"] } }));
    expect(s.slice(3).map((x) => x.label)).toEqual(["Runs added later: a", "Runs added later: b"]);
  });
});

describe("properties", () => {
  // Feature: pages, Property 4: The Page_Sections follow the page
  it("Property 4: the Page_Sections follow the page", () => {
    fc.assert(
      fc.property(
        fc.subarray(ALL_GROUPS),
        fc.nat(500),
        fc.uniqueArray(fc.stringMatching(/^[a-z_]{1,8}$/), { maxLength: 4 }),
        (groups, firstRuns, blocks) => {
          const c = ctx({ shownGroups: groups, measured: { firstRuns, addedBlockIds: blocks } });
          expect(sectionsFor("home", c)).toEqual([]);
          const how = sectionsFor("how", c);
          expect(how).toHaveLength(4);
          expect(how.every((s) => s.kind === "tab")).toBe(true);
          expect(sectionsFor("maps", c).map((s) => s.id)).toEqual(ALL_GROUPS.filter((g) => groups.includes(g)));
          const m = sectionsFor("measured", c);
          expect(m).toHaveLength(3 + blocks.length);
          expect(m[0].label).toBe("Summary");
          expect(m[1].label).toBe("Protocol");
          expect(m[2].label).toBe(`First ${firstRuns} runs`);
          for (const page of ["how", "maps", "measured"] as const) {
            const ids = sectionsFor(page, c).map((s) => s.id);
            expect(new Set(ids).size).toBe(ids.length);
          }
        },
      ),
      { numRuns: 100 },
    );
  });

  // Feature: pages, Property 5: The Active_Section rule
  it("Property 5: the Active_Section rule", () => {
    const sections = fc.array(fc.integer({ min: -2000, max: 4000 }), { maxLength: 8 }).map((tops) =>
      tops.sort((a, b) => a - b).map((top, i) => ({ id: `s${i}`, top })),
    );
    fc.assert(
      fc.property(sections, fc.integer({ min: 0, max: 1200 }), fc.boolean(), (list, line, atBottom) => {
        const got = pickActiveSection(list, line, atBottom);
        if (list.length === 0) {
          expect(got).toBeNull();
          return;
        }
        expect(list.map((s) => s.id)).toContain(got);
        if (atBottom) {
          expect(got).toBe(list[list.length - 1].id);
          return;
        }
        const above = list.filter((s) => s.top <= line);
        expect(got).toBe(above.length > 0 ? above[above.length - 1].id : list[0].id);
      }),
      { numRuns: 200 },
    );
    fc.assert(
      fc.property(sections, fc.array(fc.integer({ min: 0, max: 1200 }), { minLength: 2, maxLength: 8 }), (list, lines) => {
        if (list.length === 0) return;
        const idx = lines.sort((a, b) => a - b).map((l) => list.findIndex((s) => s.id === pickActiveSection(list, l, false)));
        for (let i = 1; i < idx.length; i++) expect(idx[i]).toBeGreaterThanOrEqual(idx[i - 1]);
      }),
      { numRuns: 100 },
    );
  });
});
