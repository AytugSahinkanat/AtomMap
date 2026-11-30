// Map_Groups and Map_Tags (experience spec, task 25.1; Requirements 33.1 to 33.4, 2.2).
import { describe, expect, it } from "vitest";
import fc from "fast-check";
import committedText from "../../public/results.json?raw";
import { MAPS, mapTags, measuredMaps } from "./maps";
import { effectiveTab, GROUPS, scrollLeftFor, shownGroups, tabKeyTarget } from "./map-tabs";
import { CHOOSE_QUESTION, CHOOSE_TITLE } from "./choose";
import type { HomeTab } from "../home/store";

const BANNED = ["faster", "speed", "wins", "winner", "beats", "beat", "win", "won", "lose", "lost", "better", "worse", "best"];
function problems(text: string): string[] {
  const words = text.toLowerCase().split(/[^a-z]+/);
  const lower = text.toLowerCase();
  return [...BANNED.filter((w) => words.includes(w)), ...(lower.includes("quantum computer") ? ["quantum computer"] : [])];
}

const entry = (slug: string) => MAPS.find((m) => m.slug === slug);

describe("the group, short name and new flag of each map (33.1)", () => {
  it("groups and short names", () => {
    const rows = MAPS.map((m) => [m.slug, m.group, m.shortName]);
    expect(rows).toContainEqual(["hall", "rules", "Wifi hall"]);
    expect(rows).toContainEqual(["kadikoy", "places", "Kadıköy"]);
    expect(rows).toContainEqual(["your-map", "own", "Your map"]);
    expect(rows).toContainEqual(["today", "own", "Today's map"]);
    for (const m of MAPS) {
      if (m.slug === "sf-bus") expect([m.group, m.shortName]).toEqual(["places", "San Francisco"]);
      if (m.slug === "nyc-bike") expect([m.group, m.shortName]).toEqual(["places", "New York"]);
    }
  });
  it("no old map is new; the two rule maps are", () => {
    for (const m of MAPS) expect(m.isNew, m.slug).toBe(m.slug === "park-trees" || m.slug === "billboards");
  });
  it("the group labels are the ones of the requirement", () => {
    expect(GROUPS.map((g) => g.label)).toEqual(["Real places", "Rules from real life", "Your own"]);
    expect(CHOOSE_TITLE).toBe("Choose a map");
    expect(CHOOSE_QUESTION).toContain("how many points can you pick");
  });
});

describe("Requirement 2.2 over all groups together", () => {
  it("every map is in exactly one shown group, and no group is empty", () => {
    const shown = shownGroups(MAPS);
    for (const m of MAPS) expect(shown, m.slug).toContain(m.group);
    for (const g of shown) expect(MAPS.some((m) => m.group === g)).toBe(true);
    const per = shown.map((g) => MAPS.filter((m) => m.group === g).map((m) => m.slug));
    expect(per.flat().sort()).toEqual(MAPS.map((m) => m.slug).sort());
    expect(new Set(per.flat()).size).toBe(MAPS.length);
  });
  it("a group with no Released_Map is not shown", () => {
    expect(shownGroups([{ group: "places" }, { group: "own" }])).toEqual(["places", "own"]);
    expect(shownGroups([{ group: "rules" }])).toEqual(["rules"]);
    expect(shownGroups([])).toEqual([]);
  });
});

describe("the stored tab (33.2)", () => {
  it("is used when shown, else the first shown group", () => {
    expect(effectiveTab("rules", ["places", "rules", "own"])).toBe("rules");
    expect(effectiveTab("rules", ["places", "own"])).toBe("places");
    expect(effectiveTab(null, ["rules", "own"])).toBe("rules");
    expect(effectiveTab("own", [])).toBeNull();
  });
  it("always gives a shown group", () => {
    fc.assert(
      fc.property(
        fc.constantFrom<HomeTab | null>(null, "places", "rules", "own"),
        fc.subarray<HomeTab>(["places", "rules", "own"], { minLength: 1 }),
        (stored, shown) => {
          expect(shown).toContain(effectiveTab(stored, shown));
        },
      ),
    );
  });
});

describe("the tab keys (33.2)", () => {
  it("arrows move and wrap, Home and End jump, other keys do nothing", () => {
    expect(tabKeyTarget("ArrowRight", 0, 3)).toBe(1);
    expect(tabKeyTarget("ArrowRight", 2, 3)).toBe(0);
    expect(tabKeyTarget("ArrowLeft", 0, 3)).toBe(2);
    expect(tabKeyTarget("Home", 2, 3)).toBe(0);
    expect(tabKeyTarget("End", 0, 3)).toBe(2);
    expect(tabKeyTarget("a", 0, 3)).toBeNull();
    expect(tabKeyTarget("ArrowRight", 0, 0)).toBeNull();
  });
});

describe("measuredMaps and the Map_Tags (33.3)", () => {
  const results = JSON.parse(committedText) as { runs: { map: string }[] };
  it("reads the wifi hall and Kadıköy from the real results.json, not the sparse control", () => {
    expect([...measuredMaps(results)].sort()).toEqual(["hall", "kadikoy"]);
    expect(results.runs.some((r) => r.map === "Wifi hall, sparse control")).toBe(true);
  });
  it("is empty for no runs and ignores unknown names", () => {
    expect(measuredMaps({ runs: [] }).size).toBe(0);
    expect(measuredMaps({ runs: [{ map: "toString" }, { map: "Nowhere" }] }).size).toBe(0);
  });
  it("tags: MEASURED on the measured maps, YOURS, DAILY, NEW only when marked", () => {
    const measured = measuredMaps(results);
    const texts = (slug: string) => mapTags(entry(slug)!, measured).map((t) => t.text);
    expect(texts("hall")).toEqual(["MEASURED"]);
    expect(texts("kadikoy")).toEqual(["MEASURED"]);
    expect(texts("your-map")).toEqual(["YOURS"]);
    expect(texts("today")).toEqual(["DAILY"]);
    for (const slug of ["sf-bus", "nyc-bike"]) if (entry(slug)) expect(texts(slug)).toEqual([]);
    expect(mapTags({ slug: "hall", isNew: true }, new Set(["hall"])).map((t) => t.text)).toEqual(["MEASURED", "NEW"]);
  });
});

describe("the words of the tags and labels", () => {
  it("use neutral words only", () => {
    const texts = [
      CHOOSE_TITLE,
      CHOOSE_QUESTION,
      "MAPS",
      ...GROUPS.map((g) => g.label),
      ...MAPS.map((m) => m.shortName),
      ...["MEASURED", "NEW", "YOURS", "DAILY"],
      ...mapTags({ slug: "hall", isNew: true }, new Set(["hall"])).map((t) => t.text),
    ];
    for (const t of texts) expect(problems(t), t).toEqual([]);
  });
});

describe("scrollLeftFor: the pill's scrollLeft that shows a whole tab", () => {
  // A pill 300 wide, a margin of 6.
  it("is unchanged when the tab is already fully visible", () => {
    expect(scrollLeftFor(300, 0, 20, 100, 6)).toBe(0);
    expect(scrollLeftFor(300, 50, 60, 200, 6)).toBe(50);
  });
  it("moves right when the tab is cut off on the right", () => {
    // tab 280..380, margin 6: its right edge 386 must sit at scrollLeft + 300.
    expect(scrollLeftFor(300, 0, 280, 100, 6)).toBe(86);
  });
  it("moves left when the tab is cut off on the left", () => {
    expect(scrollLeftFor(300, 200, 150, 100, 6)).toBe(144);
    expect(scrollLeftFor(300, 200, 2, 100, 6)).toBe(0);
  });
  it("lines a tab wider than the pill up with the left edge", () => {
    expect(scrollLeftFor(300, 0, 400, 320, 6)).toBe(394);
    expect(scrollLeftFor(300, 900, 400, 320, 6)).toBe(394);
  });
  it("always shows the whole tab when it fits, and never goes below 0", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 100, max: 600 }),
        fc.integer({ min: 0, max: 1000 }),
        fc.integer({ min: 0, max: 1000 }),
        fc.integer({ min: 20, max: 90 }),
        (pill, sl, tl, tw) => {
          const r = scrollLeftFor(pill, sl, tl, tw, 6);
          expect(r).toBeGreaterThanOrEqual(0);
          expect(tl).toBeGreaterThanOrEqual(r);
          expect(tl + tw).toBeLessThanOrEqual(r + pill);
        },
      ),
    );
  });
});
