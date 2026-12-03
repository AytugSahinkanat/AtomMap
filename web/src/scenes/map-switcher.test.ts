// The Map_Switcher (experience spec, task 25.2; Requirements 34.1 to 34.4): the pure model.
import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { MAPS } from "./maps";
import { GROUPS } from "./map-tabs";
import { MAP_SLUGS, type MapScene, type MapSlug } from "./router";
import {
  SWITCHER_LABEL,
  clearSwitcherChoice,
  closesOnKey,
  isOutside,
  lastOpenSource,
  noteSwitcherChoice,
  switcherGroups,
  switcherScenes,
  takeOpenSource,
} from "./map-switcher";

const BANNED = ["faster", "speed", "wins", "winner", "beats", "beat", "win", "won", "lose", "lost", "better", "worse", "best"];
const problems = (t: string) => {
  const words = t.toLowerCase().split(/[^a-z]+/);
  return [...BANNED.filter((w) => words.includes(w)), ...(t.toLowerCase().includes("quantum computer") ? ["quantum computer"] : [])];
};

describe("the groups of the popup (34.1)", () => {
  it("lists every Released_Map once, in the three groups in their fixed order", () => {
    const groups = switcherGroups(MAPS, "hall");
    const labels = groups.map((g) => g.label);
    expect(labels).toEqual(GROUPS.map((g) => g.label).filter((l) => labels.includes(l)));
    expect(groups.flatMap((g) => g.links.map((l) => l.slug)).sort()).toEqual(MAPS.map((m) => m.slug).sort());
  });
  it("uses the short names and the links #/map/<slug>", () => {
    for (const g of switcherGroups(MAPS, "hall")) {
      for (const l of g.links) {
        expect(l.href).toBe(`#/map/${l.slug}`);
        // The name on the card (the same field), not a second list.
          expect(l.label).toBe(MAPS.find((m) => m.slug === l.slug)!.name);
      }
    }
  });
  it("marks exactly the current map", () => {
    for (const m of MAPS) {
      const cur = switcherGroups(MAPS, m.slug).flatMap((g) => g.links).filter((l) => l.current);
      expect(cur.map((l) => l.slug)).toEqual([m.slug]);
    }
  });
  it("lists only the maps it is given: a US map without a passing check is not there", () => {
    const some = MAPS.filter((m) => m.slug !== "sf-bus" && m.slug !== "nyc-bike");
    const slugs = switcherGroups(some, "hall").flatMap((g) => g.links.map((l) => l.slug));
    expect(slugs).not.toContain("sf-bus");
    expect(slugs).not.toContain("nyc-bike");
    expect(switcherGroups([], "hall")).toEqual([]);
    expect(switcherGroups([{ slug: "hall", group: "rules", name: "Wifi hall" }], "hall").map((g) => g.label)).toEqual(["Spacing rules"]);
  });
});

describe("which scenes have it (34.1, 34.3)", () => {
  it("the Map_Scene and the Results_Scene only; plain text on the Run_Scene and in the Lab", () => {
    const scenes: MapScene[] = ["map", "run", "results", "lab"];
    expect(scenes.filter(switcherScenes)).toEqual(["map", "results"]);
  });
});

describe("closing (34.2)", () => {
  it("Escape closes, other keys do not", () => {
    expect(closesOnKey("Escape")).toBe(true);
    for (const k of ["Enter", "Tab", " ", "ArrowDown", "a"]) expect(closesOnKey(k)).toBe(false);
  });
  it("a press outside the button and popup closes, a press inside does not", () => {
    const inside = {};
    const root = { contains: (n: unknown) => n === inside };
    expect(isOutside(inside, root)).toBe(false);
    expect(isOutside({}, root)).toBe(true);
    expect(isOutside(null, root)).toBe(true);
  });
});

describe("where a map was opened from (34.2, Map_Opening)", () => {
  it("a card, the switcher or an address", () => {
    clearSwitcherChoice();
    expect(takeOpenSource("kadikoy", true)).toBe("card");
    expect(takeOpenSource("kadikoy", false)).toBe("address");
    noteSwitcherChoice("hall");
    expect(takeOpenSource("hall", false)).toBe("switcher");
    expect(lastOpenSource()).toBe("switcher");
    // The note is used up.
    expect(takeOpenSource("hall", false)).toBe("address");
  });
  it("a note for another map does not count, and a card wins", () => {
    noteSwitcherChoice("hall");
    expect(takeOpenSource("kadikoy", false)).toBe("address");
    noteSwitcherChoice("hall");
    expect(takeOpenSource("hall", true)).toBe("card");
  });
  it("a cleared note is gone", () => {
    noteSwitcherChoice("today");
    clearSwitcherChoice();
    expect(takeOpenSource("today", false)).toBe("address");
  });
  it("without a note every slug is an address", () => {
    fc.assert(
      fc.property(fc.constantFrom<MapSlug>(...MAP_SLUGS), (s) => {
        clearSwitcherChoice();
        expect(takeOpenSource(s, false)).toBe("address");
      }),
    );
  });
});

describe("the words", () => {
  it("the label and the popup texts use neutral words", () => {
    expect(SWITCHER_LABEL).toBe("Change the map");
    const texts = [SWITCHER_LABEL, ...GROUPS.map((g) => g.label), ...MAPS.map((m) => m.name), "here"];
    for (const t of texts) expect(problems(t), t).toEqual([]);
  });
});
