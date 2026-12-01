// The Path_Strip cards (experience spec, task 23; Requirements 31.1, 31.4, 31.6).
import { describe, expect, it } from "vitest";
import { stripCards } from "./path-strip";
import { pathCounts, emptyHome } from "../home/store";
import { EXPERIMENTS } from "../lab/experiments";

const LISTED = ["hall", "kadikoy", "your-map", "today", "sf-bus", "nyc-bike"];
const LAB = "#/map/hall/lab";
const BANNED = ["faster", "speed", "wins", "winner", "beats", "beat", "win", "won", "lose", "lost", "better", "worse", "best", "streak", "badge", "points", "score"];

describe("Path_Strip cards", () => {
  it("has the exact texts and the continue link on step 1 first", () => {
    const cards = stripCards(pathCounts({ ...emptyHome(), ran: ["hall", "today"] }, LISTED, ["ring-of-seven"], true), LAB);
    expect(cards.map((c) => [c.label, c.title, c.text])).toEqual([
      ["STEP 1", "Explore the maps", "2 of 6 maps run"],
      ["STEP 2", "Experiment in the lab", "0 of 5 experiments"],
      ["STEP 3", "Write your own code", "1 of 3 challenges solved"],
    ]);
    expect(cards.map((c) => c.link?.label ?? null)).toEqual(["continue", null, null]);
  });
  it("step 1 continue is a link to #/maps (pages spec, Requirement 5.4)", () => {
    expect(stripCards(pathCounts(emptyHome(), LISTED, [], true), LAB)[0].link).toEqual({ label: "continue", href: "#/maps" });
  });
  it("puts the link on the first incomplete card with the right target", () => {
    const maps = { ...emptyHome(), ran: [...LISTED] };
    expect(stripCards(pathCounts(maps, LISTED, [], true), LAB)[1].link).toEqual({ label: "continue", href: LAB });
    const both = { ...maps, experiments: EXPERIMENTS.map((x) => x.id) };
    expect(stripCards(pathCounts(both, LISTED, [], true), LAB)[2].link).toEqual({ label: "continue", href: "#/code" });
  });
  it("has no code card with CODE_AREA off, and no link when everything is complete", () => {
    const done = { ...emptyHome(), ran: [...LISTED], experiments: EXPERIMENTS.map((x) => x.id) };
    const off = stripCards(pathCounts(done, LISTED, [], false), LAB);
    expect(off).toHaveLength(2);
    expect(off.every((c) => c.link === null)).toBe(true);
    const on = stripCards(pathCounts(done, LISTED, ["ring-of-seven", "tangled-eight", "no-safe-first-pick"], true), LAB);
    expect(on).toHaveLength(3);
    expect(on.every((c) => c.link === null)).toBe(true);
  });
  it("uses no banned, winner or speed words", () => {
    const all = [emptyHome(), { ...emptyHome(), ran: [...LISTED], experiments: EXPERIMENTS.map((x) => x.id) }];
    for (const h of all) {
      for (const c of stripCards(pathCounts(h, LISTED, [], true), LAB)) {
        const words = [c.label, c.title, c.text, c.link?.label ?? ""].join(" ").toLowerCase().split(/[^a-z]+/);
        expect(BANNED.filter((w) => words.includes(w))).toEqual([]);
      }
    }
  });
});
