// The Map_Caption (experience spec, Requirement 35.2; Requirement 38.1: its numbers equal the map data).
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as fc from "fast-check";
import { formatCount, mapCaption } from "./map-caption";
import { MAPS, type ChipState } from "./maps";
import { ALL_PLACES } from "../settings";
import { todayMap } from "../daily/today";

const FIXTURES = import.meta.glob("../../../fixtures/*.json", { query: "?raw", import: "default", eager: true }) as Record<string, string>;
const fixtureJson = (file: string): unknown => {
  const key = Object.keys(FIXTURES).find((k) => k.endsWith(`/${file}`));
  if (!key) throw new Error(`fixtures/${file} is missing`);
  return JSON.parse(FIXTURES[key]);
};

beforeAll(() => {
  vi.stubGlobal("fetch", async (url: string) => {
    const file = String(url).split("/").pop() ?? "";
    try {
      const data = fixtureJson(file);
      return { ok: true, status: 200, json: async () => data };
    } catch {
      return { ok: false, status: 404, json: async () => ({}) };
    }
  });
});
afterAll(() => vi.unstubAllGlobals());

/** The numbers of a caption, as written: digits with thousands separators and a decimal part. */
const numbersIn = (s: string): string[] => s.match(/\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?/g) ?? [];

describe("mapCaption", () => {
  it("Kadıköy walking is the example of the design", () => {
    expect(mapCaption({ slug: "kadikoy", shortName: "Kadıköy" }, { walking: true }, { points: 323, edges: 2096, r: 150, noun: "cafés" })).toBe(
      "Kadıköy · 323 cafés · 2,096 pairs within a 150 m walk",
    );
  });
  it("the other rows of the table", () => {
    const d = { points: 70, edges: 1234, r: 20, noun: "points" };
    expect(mapCaption({ slug: "kadikoy", shortName: "Kadıköy" }, { walking: false }, { ...d, noun: "cafés" })).toBe(
      "Kadıköy · 70 cafés · 1,234 pairs closer than 20 m",
    );
    expect(mapCaption({ slug: "hall", shortName: "Wifi hall" }, { walking: false }, { ...d, noun: "" })).toBe(
      "Wifi hall · 70 access points · 1,234 pairs too close to share a channel",
    );
    expect(mapCaption({ slug: "your-map", shortName: "Your map" }, { walking: false }, d)).toBe("Your map · 70 points · 1,234 pairs closer than 20 m");
    expect(mapCaption({ slug: "today", shortName: "Today's map" }, { walking: false }, d)).toBe("Today's map · 70 points · 1,234 pairs closer than 20 m");
  });
  it("formats with thousands separators", () => {
    expect(formatCount(0)).toBe("0");
    expect(formatCount(999)).toBe("999");
    expect(formatCount(1000)).toBe("1,000");
    expect(formatCount(1234567)).toBe("1,234,567");
  });

  // Property 12: the numbers are the number of Points, of edges and r, in that order.
  it("tells the numbers of the data it is given, in order", () => {
    const slugs = fc.constantFrom("kadikoy", "sf-bus", "nyc-bike", "your-map", "today", "hall" as const);
    fc.assert(
      fc.property(slugs, fc.boolean(), fc.nat(5000), fc.nat(20000), fc.integer({ min: 1, max: 400 }), (slug, walking, points, edges, r) => {
        const text = mapCaption({ slug: slug as never, shortName: "Name" }, { walking }, { points, edges, r, noun: "cafés" });
        const want = [formatCount(points), formatCount(edges)];
        if (slug !== "hall") want.push(formatCount(r));
        expect(numbersIn(text)).toEqual(want);
      }),
    );
  });
});

describe("the caption of every Released_Map equals its data (Requirement 38.1)", () => {
  const chipSets: ChipState[] = [
    { walls: false, walking: true, r: 20 },
    { walls: true, walking: false, r: 20 },
  ];
  for (const entry of MAPS) {
    for (const chips of chipSets) {
      it(`${entry.slug}, walls ${chips.walls}, walking ${chips.walking}`, async () => {
        const cs = { ...chips, r: entry.slug === "your-map" ? 20 : chips.r };
        const d = await entry.load(cs);
        const place = ALL_PLACES.find((p) => p.slug === entry.slug);
        const r =
          entry.slug === "billboards"
            ? 500 // the caption says "500 feet"; the fixture holds the same law in metres (152.4)
            : place !== undefined
              ? (fixtureJson(place.file) as { r: number }).r
              : entry.slug === "today"
                ? todayMap().r
                : cs.r;
        const text = mapCaption(entry, cs, { points: d.points.length, edges: d.edges.length, r, noun: place?.noun ?? "points" });
        expect(d.count).toBe(d.points.length);
        const want = [formatCount(d.points.length), formatCount(d.edges.length)];
        if (entry.slug !== "hall") want.push(formatCount(r));
        expect(numbersIn(text)).toEqual(want);
        expect(text.startsWith(entry.shortName + " · ")).toBe(true);
      });
    }
  }
  it("Kadıköy walking reads the fixture: 323 cafés, 2,096 pairs, 150 m", async () => {
    const entry = MAPS.find((m) => m.slug === "kadikoy")!;
    const d = await entry.load({ walls: false, walking: true, r: 150 });
    const text = mapCaption(entry, { walking: true }, { points: d.points.length, edges: d.edges.length, r: 150, noun: "cafés" });
    expect(text).toBe("Kadıköy · 323 cafés · 2,096 pairs within a 150 m walk");
  });
});
