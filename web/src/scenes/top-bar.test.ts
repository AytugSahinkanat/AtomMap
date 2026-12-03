import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { currentPart, labMapOf, navItems } from "./top-bar";
import { HOME_KEY, emptyHome, loadHome, recordRun, saveHome } from "../home/store";
import { parseRoute } from "./router";

const listed = (s: string) => ["hall", "kadikoy", "your-map", "today"].includes(s);

// Lab ways in: inside a map the Lab is that map's lab (also before a run); anywhere else it is the page #/lab.
describe("labMapOf", () => {
  it("is the map of every map Scene, also before any run", () => {
    for (const hash of ["#/map/kadikoy", "#/map/kadikoy/run", "#/map/kadikoy/results", "#/map/kadikoy/lab"]) {
      expect(labMapOf(parseRoute(hash, true), listed), hash).toBe("kadikoy");
    }
    expect(labMapOf(parseRoute("#/map/your-map", true), listed)).toBe("your-map");
    expect(labMapOf(parseRoute("#/map/today", true), listed)).toBe("today");
  });
  it("is none on every other page, and for a map that is not listed", () => {
    for (const hash of ["#/", "#/maps", "#/how", "#/results", "#/code", "#/code/ring", "#/lab"]) {
      expect(labMapOf(parseRoute(hash, true), listed), hash).toBeNull();
    }
    expect(labMapOf(parseRoute("#/map/sf-bus", true), listed)).toBeNull();
  });
  it("is not changed by what ran before (the last map is not read)", () => {
    expect(navItems(labMapOf(parseRoute("#/map/today", true), listed), true)[2].href).toBe("#/map/today/lab");
  });
});

describe("Nav", () => {
  it("has no Code link while CODE_AREA is off", () => {
    const items = navItems(null, false);
    expect(items.map((i) => i.label)).toEqual(["Maps", "How it works", "Lab", "What we measured"]);
    expect(items.some((i) => i.href.startsWith("#/code"))).toBe(false);
  });
  it("has Code between Lab and What we measured while it is on, and Lab opens the map being looked at", () => {
    const items = navItems("kadikoy", true);
    expect(items.map((i) => i.label)).toEqual(["Maps", "How it works", "Lab", "Code", "What we measured"]);
    expect(items[2].href).toBe("#/map/kadikoy/lab");
    expect(items[4].href).toBe("#/results");
    expect(navItems(null, true)[2].href).toBe("#/lab");
    expect(items[0].href).toBe("#/maps");
    expect(items[1].href).toBe("#/how");
  });
  it("marks the part that holds the route", () => {
    expect(currentPart(parseRoute("#/", true))).toBeNull();
    expect(currentPart(parseRoute("#/maps", true))).toBe("maps");
    expect(currentPart(parseRoute("#/how", true))).toBe("how");
    expect(currentPart(parseRoute("#/map/hall", true))).toBe("maps");
    expect(currentPart(parseRoute("#/map/hall/results", true))).toBe("maps");
    expect(currentPart(parseRoute("#/map/hall/run", true))).toBe("maps");
    expect(currentPart(parseRoute("#/map/hall/lab", true))).toBe("lab");
    expect(currentPart(parseRoute("#/lab", true))).toBe("lab");
    expect(currentPart(parseRoute("#/code/ring", true))).toBe("code");
    expect(currentPart(parseRoute("#/results", true))).toBe("measured");
  });
});

// Feature: pages, Property 3: At most one Nav item is current
describe("Property 3: at most one Nav item is current", () => {
  const hashes = fc.oneof(
    fc.constantFrom("", "#/", "#/maps", "#/how", "#/results", "#/code", "#/code/ring", "#/map/hall", "#/map/hall/run", "#/map/hall/results", "#/map/kadikoy/lab", "#/lab"),
    fc.string(),
  );
  it("holds for any route and CODE_AREA setting; map Scenes mark Maps; Code only with CODE_AREA", () => {
    fc.assert(
      fc.property(hashes, fc.boolean(), (hash, codeArea) => {
        const route = parseRoute(hash, codeArea);
        const items = navItems(null, codeArea);
        const cur = currentPart(route);
        expect(items.filter((i) => i.part === cur).length).toBeLessThanOrEqual(1);
        if (route.scene === "home") expect(cur).toBeNull();
        if (["map", "run", "results", "choose"].includes(route.scene)) expect(cur).toBe("maps");
        expect(items.some((i) => i.part === "code")).toBe(codeArea);
      }),
      { numRuns: 200 },
    );
  });
});

describe("Home_Store", () => {
  const mem = (value: string | null) => ({ getItem: () => value, setItem: () => {} });
  it("loads empty when nothing is stored, storage is missing or it throws", () => {
    expect(loadHome(null)).toEqual(emptyHome());
    expect(loadHome(mem(null))).toEqual(emptyHome());
    const throwing = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("full"); } };
    expect(loadHome(throwing)).toEqual(emptyHome());
    expect(() => saveHome(throwing, emptyHome())).not.toThrow();
  });
  it("loads empty on the wrong shape or bad JSON", () => {
    for (const raw of ["not json", "[]", '{"v":2}', '{"v":1,"ran":"hall","experiments":[],"lastMap":null,"tab":null}', '{"v":1,"ran":[],"experiments":[],"lastMap":null,"tab":"x"}']) {
      expect(loadHome(mem(raw))).toEqual(emptyHome());
    }
  });
  it("round-trips, drops unknown map slugs and records a run", () => {
    const h = recordRun(recordRun(emptyHome(), "hall"), "kadikoy");
    let saved = "";
    saveHome({ getItem: () => null, setItem: (k, v) => { expect(k).toBe(HOME_KEY); saved = v; } }, h);
    expect(loadHome(mem(saved))).toEqual({ ...emptyHome(), ran: ["hall", "kadikoy"], lastMap: "kadikoy" });
    const odd = JSON.stringify({ ...h, ran: ["hall", "nowhere"], lastMap: "nowhere" });
    expect(loadHome(mem(odd))).toEqual({ ...emptyHome(), ran: ["hall"], lastMap: null });
  });
});
