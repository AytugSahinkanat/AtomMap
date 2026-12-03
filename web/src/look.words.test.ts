// The word test of the look (experience spec, task 28.1; Requirement 38.6): one walk over every new
// text: the hero, the captions, the Path_Strip, How_It_Works, the Map_Groups, the Map_Tags, the
// Map_Switcher and the Nav. Neutral words only: no speed claim, no winner word, no "quantum
// computer" (the word is "simulation"), no brand name in a map text, no leading bullet in an eyebrow.
// The banned words are the repo's list (words.test.ts, hand-pick.ts) plus the speed phrases.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import raw from "../public/hero-shots.json";
import howText from "../public/how-it-works.json?raw";
import resultsText from "../public/results.json?raw";
import fixtureText from "../../fixtures/place_kadikoy.json?raw";
import { BANNED_YOU_WORDS } from "./hand-pick";
import { HERO_EYEBROW, HERO_NOTE, HERO_PLATE_LABEL, HERO_TEAL, HERO_TITLE, BARS_TITLE, RING_CANVAS_LABEL, SHOTS_ERROR, heroButtons, heroMuted, pauseLabel } from "./scenes/hero";
import { followAnnouncement, followCaption, heroCaption, parseHeroShots } from "./hero/replay";
import { stripCards } from "./scenes/path-strip";
import { emptyHome, pathCounts } from "./home/store";
import { EXPERIMENTS } from "./lab/experiments";
import { RUN_LABEL, SIM_LABEL, STEPS, captionFor, checkHowData, noticeFor } from "./howitworks/data";
import { GROUPS } from "./scenes/map-tabs";
import { MAPS, mapTags } from "./scenes/maps";
import { SWITCHER_LABEL, switcherGroups } from "./scenes/map-switcher";
import { mapCaption } from "./scenes/map-caption";
import { CHOOSE_QUESTION, CHOOSE_TITLE, LAB_VARIANT } from "./scenes/choose";
import { lineCutText } from "./code/messages";
import { TAG_LINE, WORDMARK, navItems } from "./scenes/top-bar";

/** Whole words, any case. */
const BANNED_WORDS = [
  ...new Set([
    ...BANNED_YOU_WORDS,
    "faster", "quicker", "speed", "speedup", "wins", "winner", "winners", "winning", "beats", "beat", "win", "won", "lose", "lost",
    "better", "worse", "best", "champion", "crown", "outperform", "outperforms", "outperformed", "outruns", "outpaces",
  ]),
];
/** Phrases and stems, any case, anywhere in the text. */
const BANNED_PHRASES = [
  "quantum computer", "quantum advantage", "quantum supremacy", "speed-up", "speed up", "speedup", "outperform", "faster than", "times faster",
  "the atoms chose", "the atoms decided", "the atoms decide everything",
];
const BRANDS = [/\bciti\s*bike\b/i, /\blyft\b/i, /\bmuni\b/i, /\bsfmta\b/i, /\bbay\s*wheels\b/i, /\bmotivate\b/i, /\bstarbucks\b/i, /\buber\b/i, /\bgoogle\b/i];

function problems(text: string, brands = false): string[] {
  const lower = text.toLowerCase();
  const words = lower.split(/[^a-z]+/);
  return [
    ...BANNED_WORDS.filter((w) => words.includes(w)),
    ...BANNED_PHRASES.filter((p) => lower.includes(p)),
    ...(brands ? BRANDS.filter((b) => b.test(text)).map(String) : []),
  ];
}
function expectClean(texts: readonly string[], brands = false): void {
  for (const t of texts) expect(problems(t, brands), t).toEqual([]);
}

const FIXTURES = import.meta.glob("../../fixtures/*.json", { query: "?raw", import: "default", eager: true }) as Record<string, string>;
beforeAll(() => {
  vi.stubGlobal("fetch", async (url: string) => {
    const file = String(url).split("/").pop() ?? "";
    const key = Object.keys(FIXTURES).find((k) => k.endsWith(`/${file}`));
    return key ? { ok: true, status: 200, json: async () => JSON.parse(FIXTURES[key]) } : { ok: false, status: 404, json: async () => ({}) };
  });
});
afterAll(() => vi.unstubAllGlobals());

const shots = parseHeroShots(raw)!;
const how = (() => {
  const r = checkHowData({ how: JSON.parse(howText), results: JSON.parse(resultsText), fixture: JSON.parse(fixtureText) });
  if (!r.ok) throw new Error(r.reason);
  return r.value;
})();

describe("the checker itself", () => {
  it("finds speed claims, winner words and the phrase quantum computer", () => {
    for (const t of ["It is faster.", "A speedup of 3", "quantum advantage", "It outperforms", "Quantum Computer", "the winner", "it beats", "The atoms decided"]) {
      expect(problems(t).length, t).toBeGreaterThan(0);
    }
    expect(problems("Citi Bike docks", true).length).toBeGreaterThan(0);
    expect(problems("A simulation of six atoms.")).toEqual([]);
  });
});

describe("the new texts use neutral words only", () => {
  it("the hero", () => {
    expectClean([
      HERO_EYEBROW, HERO_TITLE, HERO_TEAL, HERO_NOTE, HERO_PLATE_LABEL, heroMuted(false), heroMuted(true),
      ...heroButtons(true).map((b) => b.label),
      RING_CANVAS_LABEL, BARS_TITLE, SHOTS_ERROR,
      ...[false, true].flatMap((a) => [false, true].flatMap((b) => [false, true].map((c) => pauseLabel(a, b, c)))),
    ]);
    expect(HERO_NOTE).toContain("simulation");
  });
  it("the hero and follow captions, for every atom and several counts", () => {
    const texts: string[] = [];
    for (const both of [0, 1, 7]) for (const touch of [false, true]) for (const reduced of [false, true]) {
      texts.push(heroCaption({ shown: 37, total: 100, both, touch, reduced }));
    }
    for (let k = 0; k < 6; k++) {
      texts.push(followAnnouncement(shots, k));
      for (const withNeighbour of [0, 5]) for (const lit of [0, 57]) {
        texts.push(followCaption({ atom: k + 1, lit, total: 100, replayed: 3, neighbours: [1, 2], withNeighbour, reduced: false }));
      }
    }
    expectClean(texts);
  });
  it("the Path_Strip, with all, none and some of it done", () => {
    const listed = ["hall", "kadikoy", "your-map", "today"];
    const states = [emptyHome(), { ...emptyHome(), ran: ["hall"], experiments: ["seed"] }, { ...emptyHome(), ran: listed, experiments: EXPERIMENTS.map((x) => x.id) }];
    const texts: string[] = ["Your path"];
    for (const h of states) for (const code of [false, true]) {
      for (const c of stripCards(pathCounts(h, listed, code ? ["ring-of-seven"] : [], code), "#/map/hall/lab")) {
        texts.push(c.label, c.title, c.text, c.link?.label ?? "");
      }
    }
    expectClean(texts);
  });
  it("How_It_Works", () => {
    expectClean([
      "HOW IT WORKS", "How it works", "How it works, four steps", RUN_LABEL, SIM_LABEL,
      ...STEPS.flatMap((s) => [s.title, s.description]),
      ...([1, 2, 3, 4] as const).map((n) => captionFor(n, how)),
      noticeFor("The results file could not be loaded."),
    ]);
    expect(RUN_LABEL).not.toMatch(/quantum/i);
  });
  it("the Map_Groups, the Map_Tags and the Map_Switcher", () => {
    const measured = new Set(MAPS.map((m) => m.slug));
    const texts = [
      "MAPS", CHOOSE_TITLE, CHOOSE_QUESTION, SWITCHER_LABEL,
      LAB_VARIANT.title, LAB_VARIANT.eyebrow, LAB_VARIANT.question, LAB_VARIANT.openLabel("Wifi hall"), lineCutText(20000),
      ...GROUPS.map((g) => g.label),
      ...MAPS.flatMap((m) => [m.name, m.title, m.shortName, m.credit ?? ""]),
      ...MAPS.flatMap((m) => [true, false].flatMap((isNew) => mapTags({ slug: m.slug, isNew }, measured).map((t) => t.text))),
      ...MAPS.flatMap((m) => switcherGroups(MAPS, m.slug).flatMap((g) => [g.label, ...g.links.map((l) => l.label)])),
    ];
    expectClean(texts, true);
  });
  it("the map texts, the descriptions and the Map_Captions, of every Released_Map and both distance rules", async () => {
    const texts: string[] = [];
    for (const m of MAPS) {
      for (const walking of [true, false]) for (const walls of [false, true]) {
        const d = await m.load({ walls, walking, r: 20 });
        texts.push(d.description, mapCaption(m, { walking }, { points: d.points.length, edges: d.edges.length, r: 150, noun: "cafés" }));
        const note = m.note?.();
        if (note) texts.push(note);
      }
    }
    expectClean(texts, true);
  });
  it("the Nav, the Wordmark and the Tag_Line", () => {
    const listed = (s: string) => MAPS.some((m) => m.slug === s);
    expectClean([WORDMARK, TAG_LINE, ...[false, true].flatMap((c) => navItems(null, c).map((i) => i.label))], true);
    expect(TAG_LINE).toBe("SIMULATED ATOMS · REAL MAPS");
  });
});

describe("the eyebrows", () => {
  it("do not start with a bullet or any other mark: the dot is drawn by the css", () => {
    const eyebrows = [
      HERO_EYEBROW, "MAPS", "HOW IT WORKS",
      ...stripCards(pathCounts(emptyHome(), ["hall"], [], true), "#/map/hall/lab").map((c) => c.label),
    ];
    for (const e of eyebrows) {
      expect(e.trimStart(), e).toMatch(/^[A-Z0-9]/);
      expect(e).not.toMatch(/^\s*[•·●∙▪]/);
    }
  });
});
