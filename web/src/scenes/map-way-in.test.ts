// The map entrance: when it plays, and the order of its covered step (experience spec, the way into a
// map). Fakes only; each one pushes its name into a log.
import { describe, expect, it } from "vitest";
import { mapWayIn, playsMapEntrance, type MapWayFacts, type MapWayInDeps } from "./map-way-in";
import { FOLD_COUNT, LAND_COUNT, MAP_ENTRANCE, openingText } from "./map-entrance";
import { readFileSync } from "node:fs";
import { ENTRANCE } from "../lab/entrance";
import { MAP_SLUGS, type MapSlug } from "./router";

const base: MapWayFacts = { top: "page", card: false, lab: false, reducedMotion: false };

describe("playsMapEntrance", () => {
  it("plays for the ways in from outside the flow with no card: home, path strip, nav, address, fresh load, code area", () => {
    expect(playsMapEntrance({ ...base, top: "page" })).toBe(true); // home buttons, path strip, nav (a page is on screen)
    expect(playsMapEntrance({ ...base, top: "none" })).toBe(true); // an address typed, a fresh load
    expect(playsMapEntrance({ ...base, top: "code" })).toBe(true); // the nav from the code area
  });
  it("does not play for a card click: the card keeps its Container_Transform", () => {
    expect(playsMapEntrance({ ...base, card: true })).toBe(false);
    expect(playsMapEntrance({ ...base, top: "none", card: true })).toBe(false);
  });
  it("does not play inside the flow (map, run, results) or for the Map_Switcher", () => {
    expect(playsMapEntrance({ ...base, top: "flow" })).toBe(false);
  });
  it("does not play for a lab address: the lab entrance plays alone", () => {
    for (const top of ["none", "page", "code"] as const) expect(playsMapEntrance({ ...base, top, lab: true })).toBe(false);
  });
  it("is skipped with reduced motion, for every way in", () => {
    for (const top of ["none", "page", "flow", "code"] as const)
      for (const card of [false, true]) expect(playsMapEntrance({ top, card, lab: false, reducedMotion: true })).toBe(false);
  });
});

function makeDeps(log: string[]): MapWayInDeps {
  return {
    leaveCode: () => log.push("leaveCode"),
    selectMap: (s) => log.push(`selectMap(${s})`),
    clearHost: () => log.push("clearHost"),
    mount: () => log.push("mount"),
    setTop: (t) => log.push(`setTop(${t})`),
    setStep: (s) => log.push(`setStep(${s})`),
    setChrome: (on) => log.push(`setChrome(${on})`),
    toTop: () => log.push("toTop"),
    relayout: () => log.push("relayout"),
  };
}
/** A fake entrance: the layer starts, covers, calls onCovered, then fades out. */
async function fakeEntrance(log: string[], onCovered: () => void): Promise<void> {
  log.push("layer starts");
  await Promise.resolve();
  log.push("covered");
  onCovered();
  log.push("layer fades out");
}

describe("mapWayIn", () => {
  it("puts the map scene in place only under the cover, in the order openMap does", async () => {
    for (const slug of MAP_SLUGS as readonly MapSlug[]) {
      const log: string[] = [];
      await fakeEntrance(log, mapWayIn(makeDeps(log), slug));
      expect(log).toEqual([
        "layer starts",
        "covered",
        "leaveCode",
        `selectMap(${slug})`,
        "clearHost",
        "mount",
        "setTop(flow)",
        "setStep(map)",
        "setChrome(false)",
        "toTop",
        "relayout",
        "layer fades out",
      ]);
    }
  });
  it("does nothing until the cover calls it", () => {
    const log: string[] = [];
    mapWayIn(makeDeps(log), "your-map");
    expect(log).toEqual([]);
  });
});

describe("map entrance look", () => {
  it("says OPENING and the map's name in upper case", () => {
    expect(openingText("Your map")).toBe("OPENING YOUR MAP");
    expect(openingText("Park Trees, Loring Park")).toBe("OPENING PARK TREES, LORING PARK");
  });
  it("keeps the lab entrance's rhythm: the same cover, leave and total", () => {
    expect(MAP_ENTRANCE.cover).toBe(ENTRANCE.cover);
    expect(MAP_ENTRANCE.leaveAt).toBe(ENTRANCE.leaveAt);
    expect(MAP_ENTRANCE.leave).toBe(ENTRANCE.leave);
  });
  it("fits every step inside the frame, in the flask's order: outline, folds, land, pin", () => {
    const T = MAP_ENTRANCE;
    const ends = {
      outline: T.outlineAt + T.outline,
      folds: T.foldsAt + (FOLD_COUNT - 1) * T.foldGap + T.fold,
      panels: T.panelsAt + T.panels,
      land: T.landAt + (LAND_COUNT - 1) * T.landGap + T.land,
      pin: T.pinAt + T.pin,
      text: T.textAt + T.text,
    };
    for (const [step, end] of Object.entries(ends)) expect(end, step).toBeLessThanOrEqual(T.leaveAt);
    // The outline draws first, then the land fills in, then the pin drops (its time is the same as before the glass went).
    expect(T.outlineAt).toBeLessThan(T.landAt);
    expect(T.pinAt).toBeGreaterThan(T.landAt);
    expect(T.pinAt).toBe(800);
    expect(T.leaveAt).toBe(1000);
  });
  it("draws a folded map: four panels, three fold lines, an amber pin, no image file", () => {
    const src = new TextDecoder().decode(readFileSync(new URL("./map-entrance.ts", import.meta.url)));
    expect(FOLD_COUNT).toBe(3);
    expect(LAND_COUNT).toBeGreaterThanOrEqual(3);
    expect(src).toMatch(/const PANELS = \[0, 1, 2, 3\]/);
    expect(src).toContain('const AMBER = "#ef9f27"');
    expect(src).not.toMatch(/<image|<img|url\(|\.png|\.svg"/);
    // The magnifying glass is gone: no glass in the picture, the timeline or the animations.
    expect(src).not.toMatch(/glass|magnif|"circle"|"line"/i);
  });
});