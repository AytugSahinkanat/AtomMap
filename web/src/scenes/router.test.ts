// Example tests of the scene routes (experience spec, Requirement 1). The round-trip property is task 15.1.
import { describe, expect, it } from "vitest";
import { formatRoute, MAP_SLUGS, pageOf, parseRoute, resolveRoute, type Route } from "./router";

describe("scene routes", () => {
  it("reads every scene of every map and writes it back", () => {
    for (const map of MAP_SLUGS) {
      for (const scene of ["map", "run", "results", "lab"] as const) {
        const r = { scene, map };
        expect(parseRoute(formatRoute(r))).toEqual(r);
      }
    }
    expect(formatRoute({ scene: "map", map: "hall" })).toBe("#/map/hall");
    expect(formatRoute({ scene: "run", map: "hall" })).toBe("#/map/hall/run");
    expect(formatRoute({ scene: "choose" })).toBe("#/maps");
    expect(formatRoute({ scene: "labpick" })).toBe("#/lab");
    expect(formatRoute({ scene: "home" })).toBe("#/");
    expect(formatRoute({ scene: "how" })).toBe("#/how");
  });

  it("keeps #/results as the What we measured page", () => {
    expect(parseRoute("#/results")).toEqual({ scene: "measured" });
    expect(formatRoute({ scene: "measured" })).toBe("#/results");
  });

  it("reads the four Content_Page routes", () => {
    expect(parseRoute("#/")).toEqual({ scene: "home" });
    expect(parseRoute("#/how")).toEqual({ scene: "how" });
    expect(parseRoute("#/maps")).toEqual({ scene: "choose" });
    expect(parseRoute("#/maps/")).toEqual({ scene: "choose" });
    expect(parseRoute("#/lab")).toEqual({ scene: "labpick" });
    expect(parseRoute("#/lab/")).toEqual({ scene: "labpick" });
    const pages: [Route, string | null][] = [
      [{ scene: "home" }, "home"], [{ scene: "how" }, "how"], [{ scene: "choose" }, "maps"], [{ scene: "labpick" }, "labpick"], [{ scene: "measured" }, "measured"],
      [{ scene: "map", map: "hall" }, null], [{ scene: "code", item: null }, null],
    ];
    for (const [r, p] of pages) expect(pageOf(r)).toBe(p);
  });

  it("sends anything unknown to the Home_Page and replaces the address with #/", () => {
    expect(resolveRoute("#/nonsense", () => true)).toEqual({ route: { scene: "home" }, canonical: "#/" });
    expect(resolveRoute("#/map/paris", () => true)).toEqual({ route: { scene: "home" }, canonical: "#/" });
    for (const h of ["", "#", "#/"]) expect(resolveRoute(h, () => true), h).toEqual({ route: { scene: "home" }, canonical: null });
  });

  it("sends an unlisted map slug to the Maps_Page and replaces the address with #/maps", () => {
    const listed = (s: string) => s !== "park-trees";
    expect(resolveRoute("#/map/park-trees/run", listed)).toEqual({ route: { scene: "choose" }, canonical: "#/maps" });
    expect(resolveRoute("#/map/hall", listed)).toEqual({ route: { scene: "map", map: "hall" }, canonical: null });
  });

  it("sends anything unknown to the Home_Page", () => {
    for (const h of ["", "#", "#/", "#/map", "#/map/", "#/map/paris", "#/map/hall/edit", "#/map/hall/run/x", "#/RESULTS", "#map/hall"]) {
      expect(parseRoute(h), h).toEqual({ scene: "home" });
    }
  });

  it("accepts a trailing slash and a hash without #", () => {
    expect(parseRoute("#/map/kadikoy/")).toEqual({ scene: "map", map: "kadikoy" });
    expect(parseRoute("/map/your-map/results")).toEqual({ scene: "results", map: "your-map" });
  });
});
