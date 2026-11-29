// How_It_Works data, captions, tab keys and words (experience spec, task 24.1; Requirements 32.1, 32.2, 32.5).

import { describe, expect, it } from "vitest";
import fc from "fast-check";
import howText from "../../public/how-it-works.json?raw";
import resultsText from "../../public/results.json?raw";
import fixtureText from "../../../fixtures/place_kadikoy.json?raw";
import { CARD_ORDER } from "../scoreboard-model";
import { validateResults } from "../data/results";
import { captionFor, checkHowData, noticeFor, RUN_LABEL, showsRunLabel, STEPS, tabTarget, type HowData } from "./data";

const how = JSON.parse(howText);
const results = JSON.parse(resultsText);
const fixture = JSON.parse(fixtureText);
const raw = () => ({ how: structuredClone(how), results: structuredClone(results), fixture: structuredClone(fixture) });

function good(): HowData {
  const r = checkHowData(raw());
  if (!r.ok) throw new Error(r.reason);
  return r.value;
}

const BANNED = ["faster", "speed", "wins", "winner", "beats", "beat", "win", "won", "lose", "lost", "better", "worse", "best"];
const PHRASES = ["the atoms chose", "the atoms decided", "the atoms decide everything", "quantum computer"];
function problems(text: string): string[] {
  const words = text.toLowerCase().split(/[^a-z]+/);
  const lower = text.toLowerCase();
  return [...BANNED.filter((w) => words.includes(w)), ...PHRASES.filter((p) => lower.includes(p))];
}

describe("the How_File checks", () => {
  it("accepts the committed files", () => {
    const d = good();
    expect(d.how.run_number).toBe(1);
    expect(d.fixture.points).toHaveLength(323);
    expect(d.fixture.walking_edges).toHaveLength(2096);
  });

  it("refuses a file whose totals differ from results.json", () => {
    const r = raw();
    r.how.plans.Hybrid.total += 1;
    r.how.plans.Hybrid.picks.push("cafe999");
    expect(checkHowData(r).ok).toBe(false);
    const r2 = raw();
    r2.results.runs.find((x: { map: string; seed: number }) => x.map === "Kadıköy, Istanbul" && x.seed === 1).picks.Hybrid += 1;
    const out = checkHowData(r2);
    expect(out.ok).toBe(false);
  });

  it("refuses a different share", () => {
    const r = raw();
    r.how.plans.Atoms_Alone.share = 50;
    const out = checkHowData(r);
    expect(out.ok).toBe(false);
    if (!out.ok) expect(out.reason).toMatch(/differ from results\.json/);
  });

  it("refuses picks that are not cafés of the fixture, a wrong shape and a missing results row", () => {
    const a = raw();
    a.how.plans.Coin_Flip_Rules.picks[0] = "nowhere";
    expect(checkHowData(a).ok).toBe(false);
    const b = raw();
    b.how.group.ids = ["nowhere"];
    expect(checkHowData(b).ok).toBe(false);
    const c = raw();
    delete c.how.group;
    expect(checkHowData(c).ok).toBe(false);
    const d = raw();
    d.results.runs = d.results.runs.filter((x: { map: string }) => x.map !== "Kadıköy, Istanbul");
    expect(checkHowData(d).ok).toBe(false);
    const e = raw();
    e.fixture.counts.walking_edges = 5;
    expect(checkHowData(e).ok).toBe(false);
  });

  it("the committed results.json is valid and holds the row the file equals", () => {
    expect(validateResults(results).ok).toBe(true);
  });
});

describe("the captions", () => {
  it("step 01 reads its numbers from the fixture", () => {
    expect(captionFor(1, good())).toBe("Kadıköy \u00b7 323 cafés \u00b7 2,096 pairs within a 150 m walk.");
  });

  it("steps 02 to 04 read the How_File, which equals results.json", () => {
    const d = good();
    const row = results.runs.find((x: { map: string; seed: number }) => x.map === "Kadıköy, Istanbul" && x.seed === 1);
    expect(captionFor(2, d)).toBe(
      `One group of ${how.group.ids.length} cafés from run #1, as atoms. The glow is how often each lit up in the simulation's shots.`,
    );
    expect(captionFor(3, d)).toBe(`Run #1 on the map: the ${row.picks.Hybrid} picks of atoms + rules. The four totals are in the box.`);
    const c4 = captionFor(4, d);
    expect(c4).toBe(
      `How many picks came from the atoms in run #1: atoms alone ${row.quantum_share.Atoms_Alone}%, atoms + rules ${row.quantum_share.Hybrid}%, annealing + rules ${row.quantum_share.Annealing_Rules}%, coin flip + rules ${row.quantum_share.Coin_Flip_Rules}%.`,
    );
    // The zero shares are shown, not dropped (honesty rule 4).
    expect(c4).toContain("annealing + rules 0%");
    expect(c4).toContain("coin flip + rules 0%");
  });

  it("lists the four plans in the Scoreboard's order", () => {
    const c4 = captionFor(4, good());
    const at = ["atoms alone", "atoms + rules", "annealing + rules", "coin flip + rules"].map((s) => c4.indexOf(s));
    expect(at.every((i) => i >= 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    expect(CARD_ORDER).toHaveLength(4);
  });

  it("the notice has no digits from the run", () => {
    expect(noticeFor("results.json: bad.")).not.toMatch(/\d/);
  });

  it("the step table and the run label are as designed", () => {
    expect(STEPS.map((s) => `${s.number} ${s.title}`)).toEqual(["01 Read the map", "02 Run the atoms", "03 Compare four plans", "04 Experiment in the lab"]);
    expect(RUN_LABEL).toBe("A REAL RUN \u00b7 #1");
    expect([1, 2, 3, 4].map(showsRunLabel)).toEqual([false, true, true, true]);
  });
});

describe("the tab keys", () => {
  it("arrows wrap, Home and End jump, other keys are ignored", () => {
    expect(tabTarget("ArrowDown", 0, 4)).toBe(1);
    expect(tabTarget("ArrowRight", 3, 4)).toBe(0);
    expect(tabTarget("ArrowUp", 0, 4)).toBe(3);
    expect(tabTarget("ArrowLeft", 2, 4)).toBe(1);
    expect(tabTarget("Home", 2, 4)).toBe(0);
    expect(tabTarget("End", 1, 4)).toBe(3);
    expect(tabTarget("Tab", 1, 4)).toBeNull();
    expect(tabTarget("a", 1, 4)).toBeNull();
  });

  it("always lands on a real tab", () => {
    fc.assert(
      fc.property(fc.constantFrom("ArrowRight", "ArrowLeft", "ArrowUp", "ArrowDown", "Home", "End"), fc.integer({ min: 0, max: 3 }), (k, i) => {
        const t = tabTarget(k, i, 4);
        expect(t).not.toBeNull();
        expect(t as number).toBeGreaterThanOrEqual(0);
        expect(t as number).toBeLessThan(4);
      }),
    );
  });
});

describe("words", () => {
  it("no banned word or phrase in any title, description, label or caption", () => {
    const d = good();
    const texts = [
      "How it works",
      "HOW IT WORKS",
      RUN_LABEL,
      ...STEPS.flatMap((s) => [s.title, s.description]),
      ...([1, 2, 3, 4] as const).map((n) => captionFor(n, d)),
      noticeFor("The results file could not be loaded."),
    ];
    for (const t of texts) expect(problems(t), t).toEqual([]);
    expect(texts.join(" ")).not.toContain("\u2022");
  });
});
