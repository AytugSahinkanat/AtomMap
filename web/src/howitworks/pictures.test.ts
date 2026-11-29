// How_It_Works pictures, inputs and words (experience spec, task 24.2; Requirements 32.3, 32.4).

import { describe, expect, it } from "vitest";
import howText from "../../public/how-it-works.json?raw";
import resultsText from "../../public/results.json?raw";
import fixtureText from "../../../fixtures/place_kadikoy.json?raw";
import { CARD_LABELS, CARD_ORDER } from "../scoreboard-model";
import { checkHowData, type HowData } from "./data";
import { BARS_H, BOARD_W, layoutFor, pictureInputs, toDrawable, TOP_INSET } from "./pictures";
import { MONO } from "./draw";

const results = JSON.parse(resultsText);
const row = results.runs.find((x: { map: string; seed: number }) => x.map === "Kadıköy, Istanbul" && x.seed === 1);

function good(): HowData {
  const r = checkHowData({ how: JSON.parse(howText), results: JSON.parse(resultsText), fixture: JSON.parse(fixtureText) });
  if (!r.ok) throw new Error(r.reason);
  return r.value;
}
const fx = () => {
  const d = toDrawable(good().fixture);
  if (!d) throw new Error("fixture not drawable");
  return d;
};

describe("which ids each step draws", () => {
  it("step 01 draws all 323 cafés, the streets and the 2,096 walking lines", () => {
    const i = pictureInputs(1, good().how, fx());
    expect(i.drawn).toHaveLength(323);
    expect(i.lit).toEqual([]);
    expect(i.edges && i.streets).toBe(true);
    expect(fx().edges).toHaveLength(2096);
  });

  it("step 02 lights exactly the group, keeps all 4, dims the rest, and zooms to the group", () => {
    const d = good();
    const i = pictureInputs(2, d.how, fx());
    expect(i.lit).toEqual(d.how.group.ids);
    expect(i.lit).toHaveLength(4);
    expect(i.zoomIds).toEqual(d.how.group.ids);
    expect(i.drawn).toHaveLength(323);
    expect(i.edges).toBe(false);
  });

  it("step 03 lights the picks of atoms + rules and lists the four plans in the Scoreboard's order", () => {
    const d = good();
    const i = pictureInputs(3, d.how, fx());
    expect(i.lit).toEqual(d.how.plans.Hybrid.picks);
    expect(i.lit).toHaveLength(row.picks.Hybrid);
    expect(i.rows.map((r) => r.key)).toEqual([...CARD_ORDER]);
    expect(i.rows.map((r) => r.label)).toEqual(CARD_ORDER.map((k) => CARD_LABELS[k]));
    expect(i.rows.map((r) => r.total)).toEqual(CARD_ORDER.map((k) => row.picks[k]));
  });

  it("step 04 draws the same picks and no board", () => {
    const d = good();
    const i = pictureInputs(4, d.how, fx());
    expect(i.lit).toEqual(d.how.plans.Hybrid.picks);
    expect(i.rows).toEqual([]);
  });

  it("every drawn and lit id is a café of the fixture", () => {
    const ids = new Set(fx().points.map((p) => p.id));
    for (const n of [1, 2, 3, 4] as const) {
      const i = pictureInputs(n, good().how, fx());
      expect(i.drawn.every((id) => ids.has(id))).toBe(true);
      expect(i.lit.every((id) => ids.has(id))).toBe(true);
    }
  });
});

describe("glow and bars come from the files", () => {
  it("the step 02 glow equals the How_File's frequencies, and only the group glows", () => {
    const d = good();
    const i = pictureInputs(2, d.how, fx());
    expect(Object.keys(i.glow).sort()).toEqual([...d.how.group.ids].sort());
    for (const id of d.how.group.ids) expect(i.glow[id]).toBe(d.how.group.freq[id]);
    for (const n of [1, 3, 4] as const) expect(pictureInputs(n, d.how, fx()).glow).toEqual({});
  });

  it("the share bars equal results.json, in the Scoreboard's order, zeros included", () => {
    const i = pictureInputs(4, good().how, fx());
    expect(i.bars.map((b) => b.key)).toEqual([...CARD_ORDER]);
    expect(i.bars.map((b) => b.share)).toEqual(CARD_ORDER.map((k) => row.quantum_share[k]));
    expect(i.bars.map((b) => b.text)).toEqual(CARD_ORDER.map((k) => `${row.quantum_share[k]}%`));
    for (const k of ["Annealing_Rules", "Coin_Flip_Rules"] as const) {
      const b = i.bars.find((x) => x.key === k);
      expect(b).toBeDefined();
      expect(b?.share).toBe(0);
      expect(b?.text).toBe("0%");
    }
  });
});

describe("layout and fonts", () => {
  it("keeps room for the run label and the board or bars", () => {
    expect(layoutFor(1, 700, 400).map).toEqual({ x: 0, y: 0, w: 700, h: 400 });
    expect(layoutFor(2, 700, 400).map.y).toBe(TOP_INSET);
    expect(layoutFor(3, 700, 400).map.w).toBe(700 - BOARD_W);
    const l4 = layoutFor(4, 700, 400);
    expect(l4.bars?.h).toBe(BARS_H);
    expect((l4.bars?.y ?? 0) + BARS_H).toBe(400);
  });

  it("canvas text is JetBrains Mono", () => {
    expect(MONO.startsWith('"JetBrains Mono"')).toBe(true);
  });
});

describe("words", () => {
  it("the picture texts have no winner word", () => {
    const BANNED = ["faster", "speed", "wins", "winner", "beats", "beat", "win", "won", "lose", "lost", "better", "worse", "best", "crown"];
    const i = pictureInputs(4, good().how, fx());
    const j = pictureInputs(3, good().how, fx());
    const texts = [...i.bars.flatMap((b) => [b.label, b.text]), ...j.rows.map((r) => r.label), "QUANTUM SHARE \u00b7 simulation"];
    for (const t of texts) {
      const words = t.toLowerCase().split(/[^a-z]+/);
      expect(BANNED.filter((w) => words.includes(w)), t).toEqual([]);
    }
  });
});
