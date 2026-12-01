// The app side of the two Rule_Maps (rule-maps spec, task 3.3; Requirement 11.4): the loaders, the
// cards and their counts, the Map_Captions, the release gate, the notes, the requests, the default
// build's six maps and the word tests. The gate's Results_Page block and the Answer_Box note are in
// data/rule-gate.test.ts and are not repeated here.
import { afterEach, beforeAll, afterAll, describe, expect, it, vi } from "vitest";
import * as fc from "fast-check";
import sixMapSnapshot from "../../test-data/six-map-requests.json";
import committedChecks from "../data/map-checks.json";
import { FixtureError, clearFixtureCaches, loadPlace, validateRuleMap, type PlaceFixture } from "../data/fixtures";
import { CHECK_LIMIT_SECONDS, atomsNotNeededNote, fixtureMatches, runsProblem, type ChecksFile, type MapCheck } from "../data/map-checks";
import { buildStraightEdges } from "../edges/straight";
import { RULE_PLACES } from "../settings";
import { buildRequest } from "../screens/map-request";
import { sixMapRequests } from "../screens/six-map-requests";
import { EXPERIMENTS, R_BY_LAW_ERROR } from "../lab/experiments";
import { BILLBOARDS_R_NOTE } from "../lab/lab-model";
import { BANNED_YOU_WORDS } from "../hand-pick";
import { BILLBOARDS_SOURCE, billboardsCardText, freewayNames, parkCardText, ruleListed, type MapEntry } from "./maps";
import { formatCount, mapCaption } from "./map-caption";
import { GROUPS, shownGroups } from "./map-tabs";
import { switcherGroups } from "./map-switcher";
import { createHash } from "node:crypto";

// ---- the committed files, read as text ----

const FILES = import.meta.glob("../../../fixtures/*.json", { query: "?raw", import: "default", eager: true }) as Record<string, string>;
const fixtureJson = (file: string): any => {
  const key = Object.keys(FILES).find((k) => k.endsWith(`/${file}`));
  if (!key) throw new Error(`fixtures/${file} is missing`);
  return JSON.parse(FILES[key]);
};
const parkJson = fixtureJson("park_trees.json");
const billJson = fixtureJson("billboards.json");
const park: PlaceFixture = validateRuleMap(parkJson, "park_trees.json", "park");
const bill: PlaceFixture = validateRuleMap(billJson, "billboards.json", "billboards");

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
afterEach(() => {
  vi.unstubAllEnvs();
  vi.doUnmock("../data/map-checks.json");
  vi.resetModules();
  clearFixtureCaches();
});

/** A passing Rule_Map_Check made on this fixture. */
function checkFor(f: PlaceFixture, over: Partial<MapCheck["fixture"]> = {}): MapCheck {
  return {
    fixture: { osm_data_timestamp: f.source.osm_data_timestamp, points: f.points.length, edges: f.edges!.length, r: f.r, ...over },
    runs: [1, 2, 3].map((seed) => ({
      seed,
      seconds: 5,
      ok: true,
      totals: { Atoms_Alone: 1, Hybrid: 1, Annealing_Rules: 1, Coin_Flip_Rules: 1 },
      quantum_share: { Atoms_Alone: 0, Hybrid: 0.1, Annealing_Rules: 0, Coin_Flip_Rules: 0 },
    })),
  };
}
const passingFile = (over: { park?: MapCheck; billboards?: MapCheck } = {}): ChecksFile => ({
  maps: { ...(committedChecks as ChecksFile).maps, park_trees: over.park ?? checkFor(park), billboards: over.billboards ?? checkFor(bill) },
});

/** The maps module as a build would see it: RULE_MAPS on or off, with this committed check file. */
async function mapsWith(on: boolean, checks?: ChecksFile) {
  vi.resetModules();
  clearFixtureCaches();
  vi.stubEnv("VITE_RULE_MAPS", on ? "1" : "0");
  if (checks) vi.doMock("../data/map-checks.json", () => ({ default: checks }));
  else vi.doUnmock("../data/map-checks.json");
  return import("./maps");
}
const entryOf = (maps: { MAPS: readonly MapEntry[] }, slug: string): MapEntry => {
  const e = maps.MAPS.find((m) => m.slug === slug);
  if (!e) throw new Error(`${slug} is not listed`);
  return e;
};

// ---- the loaders ----

describe("the loaders of both fixtures", () => {
  it("the committed fixtures load through loadPlace", async () => {
    const p = await loadPlace("park_trees");
    const b = await loadPlace("billboards");
    expect(p.points).toHaveLength(parkJson.points.length);
    expect(b.points).toHaveLength(billJson.points.length);
    expect(p.rule?.kind).toBe("park");
    expect(p.rule?.parkName).toBe(parkJson.park.name);
    expect(b.rule?.kind).toBe("billboards");
    expect(b.edges).toEqual(billJson.edges);
    expect(p.r).toBe(parkJson.r);
    expect(b.r).toBe(billJson.r);
  });
  it("Park_Trees builds its straight edges, Billboards keeps the fixture's", () => {
    expect(park.edges).toEqual(buildStraightEdges(park.points, park.r));
    expect(bill.edges).toHaveLength(billJson.edges.length);
    expect(bill.walking_edges).toEqual([]);
  });
  it("refuses a broken fixture with a plain reason that names the file", () => {
    const refused = (data: unknown, kind: "park" | "billboards", file: string, reason: RegExp) => {
      let err: unknown;
      try {
        validateRuleMap(data, file, kind);
      } catch (e) {
        err = e;
      }
      expect(err).toBeInstanceOf(FixtureError);
      const msg = (err as Error).message;
      expect(msg.startsWith(`${file}: `)).toBe(true);
      expect(msg).toMatch(reason);
      expect(msg).not.toMatch(/undefined|\[object|NaN/);
    };
    refused(null, "park", "park_trees.json", /expected an object/);
    refused({ ...parkJson, park: { osm_id: "way/1" } }, "park", "park_trees.json", /"park" needs name and osm_id/);
    refused({ ...parkJson, points: [] }, "park", "park_trees.json", /"points" must be a non-empty array/);
    refused({ ...parkJson, r: 0 }, "park", "park_trees.json", /"r" must be a positive number/);
    refused({ ...parkJson, layers: { ...parkJson.layers, outline: [[[1, "x"]]] } }, "park", "park_trees.json", /"layers.outline"/);
    refused({ ...billJson, edges: [["site001", "nope"]] }, "billboards", "billboards.json", /each edge must be a pair of existing site ids/);
    refused({ ...billJson, edges: undefined }, "billboards", "billboards.json", /"edges" must be an array/);
    refused({ ...billJson, points: billJson.points.map((p: any) => ({ ...p, facing_deg: undefined })) }, "billboards", "billboards.json", /each site needs facing_deg/);
    refused({ ...billJson, source: undefined }, "billboards", "billboards.json", /"source" is missing fields/);
  });
  it("loadPlace refuses a file that is missing or is not JSON, in plain words", async () => {
    await expect(loadPlace("billboards", async () => ({ ok: false, status: 404 }) as Response)).rejects.toThrow(/billboards\.json: not found or not readable \(HTTP 404\)/);
    clearFixtureCaches();
    await expect(
      loadPlace("park_trees", async () => ({ ok: true, status: 200, json: async () => Promise.reject(new Error("x")) }) as unknown as Response),
    ).rejects.toThrow(/park_trees\.json: is not valid JSON/);
  });
});

// ---- the cards ----

describe("the cards, with the counts from the fixtures", () => {
  it("Park_Trees: the text word for word, the park, the count and the credit", async () => {
    const maps = await mapsWith(true, passingFile());
    const e = entryOf(maps, "park-trees");
    const d = await e.load({ walls: false, walking: false, r: 10 });
    const n = parkJson.points.length;
    expect(d.description).toBe(
      "Candidate planting spots in Loring Park, Minneapolis, away from paths, buildings, water, playgrounds and pitches. " +
        "Two trees closer than 10 m can't both be planted. Existing trees count as planted: no spot is within 10 m of one. " +
        "The spots are placed by a script, the park is real.",
    );
    expect(d.description).toContain(parkJson.park.name + ", Minneapolis");
    expect(d.count).toBe(n);
    expect(d.points).toHaveLength(n);
    expect(d.countLabel).toBe(`${n} spots`);
    expect(d.edges).toHaveLength(buildStraightEdges(parkJson.points, 10).length);
    expect(e.credit).toBe("© OpenStreetMap contributors");
    expect(e.isNew).toBe(true);
    expect(e.group).toBe("rules");
  });
  it("Billboards: the text and the source line word for word, the count from the fixture", async () => {
    const maps = await mapsWith(true, passingFile());
    const e = entryOf(maps, "billboards");
    const d = await e.load({ walls: false, walking: true, r: 152.4 });
    expect(d.description).toBe(
      "Possible billboard sites along I-94, I-35W, MN 55 and MN 65 in Minneapolis. " +
        "Two signs facing the same traffic closer than 500 feet (152.4 m) along the freeway can't both stand. " +
        "The sites are placed by a script, the freeways are real.",
    );
    expect(d.description).toContain("along I-94, I-35W, MN 55 and MN 65 in Minneapolis");
    expect(d.count).toBe(billJson.points.length);
    expect(d.edges).toHaveLength(billJson.edges.length);
    expect(e.credit).toBe(
      "Rule: Minnesota Statutes 173.16, subd. 4(b)(1). Every site is treated as commercial or industrial land; zoning and city sign rules are not modelled. Map data © OpenStreetMap contributors (ODbL).",
    );
    expect(e.credit).toBe(BILLBOARDS_SOURCE);
    expect(e.isNew).toBe(true);
    expect(e.group).toBe("rules");
  });
  it("the card text functions take the park and the freeways from the data", () => {
    expect(parkCardText("Elm Park", 10)).toContain("Candidate planting spots in Elm Park, Minneapolis,");
    expect(freewayNames(billJson.carriageways.map((c: { ref: string }) => c.ref))).toBe("I-94, I-35W, MN 55 and MN 65");
    expect(freewayNames(["I 94"])).toBe("I-94");
    expect(freewayNames(["MN 65", "I 94", "MN 65"])).toBe("I-94 and MN 65");
    expect(billboardsCardText("I-94", 152.4)).toContain("along I-94 in Minneapolis");
  });
  it("a card whose check was made on another version of the data refuses to load", async () => {
    for (const [slug, key, f] of [["park-trees", "park", park], ["billboards", "billboards", bill]] as const) {
      for (const over of [{ edges: f.edges!.length + 1 }, { points: f.points.length - 1 }, { osm_data_timestamp: "1/1/2027 00:00:00" }, { r: f.r + 1 }]) {
        const maps = await mapsWith(true, passingFile({ [key]: checkFor(f, over) }));
        await expect(entryOf(maps, slug).load({ walls: false, walking: false, r: f.r }), `${slug} ${JSON.stringify(over)}`).rejects.toMatchObject({
          name: "MapGateError",
          message: expect.stringMatching(/is for another version of its data/),
        });
      }
    }
  });
});

// ---- the Map_Caption ----

const numbersIn = (s: string): string[] => s.match(/\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?/g) ?? [];

describe("the Map_Caption equals the data", () => {
  it("Park_Trees: the straight edges under 10 m, from buildStraightEdges", async () => {
    const maps = await mapsWith(true, passingFile());
    const e = entryOf(maps, "park-trees");
    const d = await e.load({ walls: false, walking: false, r: 10 });
    const edges = buildStraightEdges(parkJson.points, 10).length;
    const noun = RULE_PLACES.find((p) => p.name === "park_trees")!.noun;
    const text = mapCaption(e, { walking: false }, { points: d.points.length, edges: d.edges.length, r: 10, noun });
    expect(text).toBe(`Loring Park · ${formatCount(parkJson.points.length)} planting spots · ${formatCount(edges)} pairs closer than 10 m`);
    expect(numbersIn(text)).toEqual([formatCount(parkJson.points.length), formatCount(edges), "10"]);
  });
  it("Billboards: the fixture's edges, and 500 feet in the words", async () => {
    const maps = await mapsWith(true, passingFile());
    const e = entryOf(maps, "billboards");
    const d = await e.load({ walls: false, walking: true, r: 152.4 });
    const noun = RULE_PLACES.find((p) => p.name === "billboards")!.noun;
    const text = mapCaption(e, { walking: true }, { points: d.points.length, edges: d.edges.length, r: 152.4, noun });
    expect(text).toBe(
      `Minneapolis freeways · ${formatCount(billJson.points.length)} billboard sites · ${formatCount(billJson.edges.length)} pairs closer than 500 feet along the road`,
    );
    expect(numbersIn(text)).toEqual([formatCount(billJson.points.length), formatCount(billJson.edges.length), "500"]);
  });
  it("uses thousands separators for any count (property)", () => {
    fc.assert(
      fc.property(fc.nat(50000), fc.nat(50000), (points, edges) => {
        for (const slug of ["park-trees", "billboards"] as const) {
          const t = mapCaption({ slug, shortName: "Name" }, { walking: false }, { points, edges, r: 10, noun: "spots" });
          expect(t).toContain(` · ${formatCount(points)} spots · ${formatCount(edges)} pairs closer than `);
          if (points >= 1000) expect(t).toContain(`${Math.floor(points / 1000)},`);
        }
      }),
    );
    expect(formatCount(1234)).toBe("1,234");
  });
});

// ---- the gate ----

describe("the release gate", () => {
  const good = passingFile();
  const withRuns = (f: PlaceFixture, mutate: (c: MapCheck) => void): ChecksFile => {
    const c = checkFor(f);
    mutate(c);
    return { maps: { billboards: c } };
  };
  it("setting off: not listed, whatever the check says", async () => {
    expect(ruleListed("park_trees", false, good)).toBe(false);
    expect(ruleListed("billboards", false, good)).toBe(false);
    const maps = await mapsWith(false, good);
    expect(maps.MAPS.map((m) => m.slug)).not.toContain("park-trees");
    expect(maps.MAPS.map((m) => m.slug)).not.toContain("billboards");
    expect(maps.isListed("park-trees")).toBe(false);
    expect(maps.isListed("billboards")).toBe(false);
  });
  it("setting on with the check missing: not listed", async () => {
    expect(ruleListed("park_trees", true, {})).toBe(false);
    expect(ruleListed("billboards", true, { maps: { park_trees: checkFor(park) } })).toBe(false);
    const maps = await mapsWith(true, { maps: {} });
    expect(maps.isListed("park-trees")).toBe(false);
    expect(maps.isListed("billboards")).toBe(false);
  });
  it("setting on with a passing check: listed, with the NEW tag, in the Rules group", async () => {
    expect(ruleListed("park_trees", true, good)).toBe(true);
    expect(ruleListed("billboards", true, good)).toBe(true);
    const maps = await mapsWith(true, good);
    expect(maps.isListed("park-trees")).toBe(true);
    expect(maps.isListed("billboards")).toBe(true);
    for (const slug of ["park-trees", "billboards"] as const) {
      expect(maps.mapTags(entryOf(maps, slug), new Set()).map((t) => t.text)).toEqual(["NEW"]);
    }
  });
  it("one map listed and the other not, each by its own check", async () => {
    const onlyBill: ChecksFile = { maps: { billboards: checkFor(bill) } };
    expect(ruleListed("billboards", true, onlyBill)).toBe(true);
    expect(ruleListed("park_trees", true, onlyBill)).toBe(false);
    const maps = await mapsWith(true, onlyBill);
    expect(maps.MAPS.map((m) => m.slug)).toContain("billboards");
    expect(maps.MAPS.map((m) => m.slug)).not.toContain("park-trees");
  });
  it("a stale check, with a changed `edges` count too, does not match the fixture", () => {
    expect(fixtureMatches(checkFor(park), park)).toBe(true);
    expect(fixtureMatches(checkFor(bill), bill)).toBe(true);
    expect(fixtureMatches(checkFor(bill, { edges: bill.edges!.length + 1 }), bill)).toBe(false);
    expect(fixtureMatches(checkFor(bill, { edges: bill.edges!.length - 1 }), bill)).toBe(false);
    expect(fixtureMatches(checkFor(bill), { ...bill, edges: bill.edges!.slice(1) })).toBe(false);
    expect(fixtureMatches(checkFor(park), { ...park, edges: [...park.edges!, ["spot001", "spot002"]] })).toBe(false);
    expect(fixtureMatches(checkFor(park), { ...park, points: park.points.slice(1) })).toBe(false);
    expect(fixtureMatches(checkFor(park), { ...park, source: { ...park.source, osm_data_timestamp: "other" } })).toBe(false);
    expect(fixtureMatches(checkFor(park), { ...park, r: 11 })).toBe(false);
    expect(fixtureMatches(checkFor(park), { ...park, edges: undefined })).toBe(false);
    expect(fixtureMatches(checkFor(park), bill)).toBe(false);
  });
  it("a slow check (over 60 s) is not listed, exactly 60 s is", () => {
    const slow = withRuns(bill, (c) => (c.runs[1] = { ...c.runs[1], seconds: 60.1, over_limit: true }));
    expect(runsProblem(slow.maps!.billboards)).toMatch(/seed 2 took 60.1 s/);
    expect(ruleListed("billboards", true, slow)).toBe(false);
    const exact = withRuns(bill, (c) => (c.runs[1] = { ...c.runs[1], seconds: 60 }));
    expect(ruleListed("billboards", true, exact)).toBe(true);
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 3 }), fc.double({ min: 0, max: 200, noNaN: true }), (seed, seconds) => {
        const f = withRuns(bill, (c) => (c.runs[seed - 1] = { ...c.runs[seed - 1], seconds }));
        expect(ruleListed("billboards", true, f)).toBe(seconds <= CHECK_LIMIT_SECONDS);
      }),
    );
  });
  it("a check with a seed not ok, or fewer than three seeds, is not listed", () => {
    const notOk = withRuns(bill, (c) => (c.runs[0] = { ...c.runs[0], ok: false, error: "x" }));
    expect(runsProblem(notOk.maps!.billboards)).toMatch(/seed 1 did not finish/);
    expect(ruleListed("billboards", true, notOk)).toBe(false);
    const two = withRuns(bill, (c) => c.runs.pop());
    expect(runsProblem(two.maps!.billboards)).toMatch(/seed 3: 0 runs/);
    expect(ruleListed("billboards", true, two)).toBe(false);
    const one = withRuns(bill, (c) => (c.runs = c.runs.slice(0, 1)));
    expect(ruleListed("billboards", true, one)).toBe(false);
    const noRuns = withRuns(bill, (c) => (c.runs = []));
    expect(ruleListed("billboards", true, noRuns)).toBe(false);
    const noNumbers = withRuns(bill, (c) => (c.runs[2] = { seed: 3, seconds: 4, ok: true }));
    expect(ruleListed("billboards", true, noNumbers)).toBe(false);
  });
});

describe("the VITE_RULE_MAPS=0 build lists exactly the six maps", () => {
  const SIX = ["hall", "kadikoy", "sf-bus", "nyc-bike", "your-map", "today"];
  it("with VITE_RULE_MAPS=0, even with passing Rule_Map_Checks (Released_Maps m = 6)", async () => {
    const maps = await mapsWith(false);
    expect(maps.MAPS).toHaveLength(6);
    expect(maps.MAPS.map((m) => m.slug)).toEqual(SIX);
  });
  it("the Map_Switcher and the 'Rules from real life' tab show only the wifi hall", async () => {
    const maps = await mapsWith(false);
    const groups = switcherGroups(maps.MAPS, "hall");
    const rules = groups.find((g) => g.label === "Rules from real life")!;
    expect(rules.links.map((l) => l.label)).toEqual(["Wifi hall"]);
    expect(groups.flatMap((g) => g.links.map((l) => l.slug))).toEqual(["kadikoy", "sf-bus", "nyc-bike", "hall", "your-map", "today"]);
    expect(maps.MAPS.filter((m) => m.group === "rules").map((m) => m.slug)).toEqual(["hall"]);
    expect(shownGroups(maps.MAPS)).toEqual(GROUPS.map((g) => g.id));
  });
  it("the setting is on unless VITE_RULE_MAPS is \"0\"", async () => {
    const read = async () => {
      vi.resetModules();
      return (await import("../settings")).RULE_MAPS;
    };
    vi.unstubAllEnvs();
    expect(await read()).toBe(true); // not set: the default is on
    for (const [v, want] of [["0", false], ["1", true], ["", true], ["off", true]] as const) {
      vi.stubEnv("VITE_RULE_MAPS", v);
      expect(await read()).toBe(want);
    }
    vi.unstubAllEnvs();
  });
  it("with RULE_MAPS on and both checks passing: the two maps join the Rules group, after the wifi hall", async () => {
    const maps = await mapsWith(true, passingFile());
    expect(maps.MAPS).toHaveLength(8);
    const rules = switcherGroups(maps.MAPS, "hall").find((g) => g.label === "Rules from real life")!;
    expect(rules.links.map((l) => l.label)).toEqual(["Wifi hall", "Loring Park", "Minneapolis freeways"]);
  });
});

// ---- the notes ----

describe("the atoms-not-needed notes, word for word", () => {
  const first = "In our runs the safe rules made every pick here before the atoms got a turn.";
  const invite = "To watch the atoms work, open the wifi hall.";
  it("the US notes keep their reason and invite to the wifi hall", () => {
    expect(atomsNotNeededNote("stops")).toBe(`${first} The stops line up along the streets, and the rules solve such chains on their own. ${invite}`);
    expect(atomsNotNeededNote("stations")).toBe(`${first} The stations line up along the streets, and the rules solve such chains on their own. ${invite}`);
  });
  it("Billboards names its reason, Park_Trees gives only what happened and the invitation", () => {
    expect(atomsNotNeededNote("billboards")).toBe(`${first} The sites line up along each carriageway, and the rules solve such chains on their own. ${invite}`);
    expect(atomsNotNeededNote("park")).toBe(`${first} ${invite}`);
  });
  it("the Lab's r note on Billboards and the experiment variant", () => {
    expect(BILLBOARDS_R_NOTE).toBe("The lines follow the law: same carriageway, under 152.4 m along it. r can't change them.");
    expect(R_BY_LAW_ERROR).toBe("On this map r can't change: its lines follow the law along each carriageway. This card does not apply here.");
  });
});

// ---- the requests ----

describe("the requests", () => {
  it("the six existing maps send the same bytes as the committed code did", () => {
    const now = sixMapRequests(buildRequest);
    expect(Object.keys(now).sort()).toEqual(Object.keys(sixMapSnapshot).sort());
    for (const [name, text] of Object.entries(now)) {
      const bytes = new TextEncoder().encode(text);
      const want = (sixMapSnapshot as Record<string, { sha256: string; bytes: number }>)[name];
      expect({ name, bytes: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex") }).toEqual({ name, bytes: want.bytes, sha256: want.sha256 });
    }
  });
  it("Park_Trees sends graph {r: 10, edges} with the straight edges", () => {
    const req = buildRequest({ mode: "rule_map", points: park.points, edges: park.edges!, r: park.r }, 1);
    expect(req.mode).toBe("place");
    expect(req.graph.r).toBe(10);
    expect(req.graph.edges).toHaveLength(buildStraightEdges(parkJson.points, 10).length);
    expect(Object.keys(req.graph).sort()).toEqual(["edges", "r"]);
    expect(Object.keys(req.points[0]).sort()).toEqual(["id", "x", "y"]);
    expect(req.points).toHaveLength(parkJson.points.length);
  });
  it("Billboards sends graph {r: 152.4, edges} with the fixture's edges, in order", () => {
    const req = buildRequest({ mode: "rule_map", points: bill.points, edges: bill.edges!, r: bill.r }, 7);
    expect(req.mode).toBe("place");
    expect(req.seed).toBe(7);
    expect(req.graph.r).toBe(152.4);
    expect(req.graph.edges).toEqual(billJson.edges);
    expect(req.graph.edges).toHaveLength(billJson.edges.length);
    expect(Object.keys(req.graph).sort()).toEqual(["edges", "r"]);
  });
});

// ---- the word tests ----

const BANNED_WORDS = [
  ...new Set([
    ...BANNED_YOU_WORDS,
    "faster", "quicker", "speed", "speedup", "wins", "winner", "winners", "winning", "beats", "beat", "win", "won", "lose", "lost",
    "better", "worse", "best", "champion", "crown", "outperform", "outperforms", "outperformed", "outruns", "outpaces",
  ]),
];
const BANNED_PHRASES = [
  "quantum computer", "quantum advantage", "quantum supremacy", "speed-up", "speed up", "speedup", "outperform", "faster than", "times faster",
  "the atoms chose", "the atoms decided", "the atoms decide everything",
];
const BRANDS = [
  /\bciti\s*bike\b/i, /\blyft\b/i, /\bmuni\b/i, /\bsfmta\b/i, /\bbay\s*wheels\b/i, /\bmotivate\b/i, /\bstarbucks\b/i, /\buber\b/i, /\bgoogle\b/i,
  /\bclear\s*channel\b/i, /\blamar\b/i, /\boutfront\b/i, /\bjcdecaux\b/i, /\bwaze\b/i, /\bmapbox\b/i,
];
const problems = (text: string): string[] => {
  const lower = text.toLowerCase();
  const words = lower.split(/[^a-z]+/);
  return [
    ...BANNED_WORDS.filter((w) => words.includes(w)),
    ...BANNED_PHRASES.filter((p) => lower.includes(p)),
    ...BRANDS.filter((b) => b.test(text)).map(String),
  ];
};

describe("the word tests over every new text", () => {
  it("the checker finds what it should", () => {
    for (const t of ["It is faster.", "quantum computer", "the winner", "Lamar Advertising", "A speedup"]) expect(problems(t), t).not.toEqual([]);
    expect(problems("A simulation of 304 sites.")).toEqual([]);
  });
  it("cards, source line, captions, notes, the Lab r note and the experiment variant", async () => {
    const maps = await mapsWith(true, passingFile());
    const texts: string[] = [BILLBOARDS_SOURCE, BILLBOARDS_R_NOTE, R_BY_LAW_ERROR, atomsNotNeededNote("billboards"), atomsNotNeededNote("park"), atomsNotNeededNote("stops"), atomsNotNeededNote("stations")];
    for (const slug of ["park-trees", "billboards"]) {
      const e = entryOf(maps, slug);
      const d = await e.load({ walls: false, walking: slug === "billboards", r: 10 });
      texts.push(e.name, e.title, e.shortName, e.credit ?? "", d.description, d.countLabel ?? "", e.note?.() ?? "");
      for (const walking of [true, false]) {
        texts.push(mapCaption(e, { walking }, { points: d.points.length, edges: d.edges.length, r: 10, noun: RULE_PLACES.find((p) => p.slug === slug)!.noun }));
      }
    }
    const x = EXPERIMENTS.find((q) => q.id === "bigger-r")!;
    const out = x.set({ seed: 1, r: 20, shots: 100, top_share: 0.4 }, { rReadOnly: true, rByLaw: true });
    if (!out.ok) texts.push(out.error);
    for (const t of texts) expect(problems(t), t).toEqual([]);
    expect(texts.filter((t) => t.length > 0).length).toBeGreaterThan(15);
  });
  it("each card says the spots are placed by a script and never says 'quantum'", async () => {
    const maps = await mapsWith(true, passingFile());
    for (const slug of ["park-trees", "billboards"]) {
      const d = await entryOf(maps, slug).load({ walls: false, walking: false, r: 10 });
      expect(d.description).toContain("placed by a script");
      expect(d.description).not.toMatch(/quantum/i);
    }
  });
});
