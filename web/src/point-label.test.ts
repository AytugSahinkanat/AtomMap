import { describe, expect, it } from "vitest";
import { atStart, unnamedLabel } from "./point-label";
import { buildWhy } from "./tutor/sentences";
import { answerGroups, answerList, whichLine, type Answer } from "./answer";
import { IDEAL_SIMULATION_NOTE } from "./scoreboard-model";
import { WORDS } from "./code/words";

const label = unnamedLabel("café", "cafe191");

describe("points with no name on the map", () => {
  it("says so in plain words and keeps the id", () => {
    expect(label).toBe("a café with no name on the map (cafe191)");
  });
  it("capitalises only that label at the start of a sentence", () => {
    expect(atStart(label)).toBe("A café with no name on the map (cafe191)");
    expect(atStart("baylan pastanesi")).toBe("baylan pastanesi");
    expect(atStart("cafe191")).toBe("cafe191");
  });
  it("is used in the why sentence", () => {
    const s = buildWhy({ id: label, mode: "place", clashes: 6, rounds: [], ring: [] } as never).sentences;
    expect(s[0]).toBe("A café with no name on the map (cafe191) clashes with 6 other points.");
  });
  it("is used in the answer list and the which line", () => {
    const answer = { source: "Hybrid", count: 1, rounds: [{ channel: null, ids: ["c1"] }] } as unknown as Answer;
    const names = new Map([["c1", label], ["c2", "Mado"]]);
    expect(answerGroups(answer, names)[0].items).toEqual(["A café with no name on the map (cafe191)"]);
    expect(answerList(answer, names)).toEqual(["A café with no name on the map (cafe191)"]);
    const w = whichLine(answer, { mode: "place", words: { noun: "cafés", pair: "", near: "closer than 150 m to" }, ids: ["c1", "c2"], names, edges: [["c1", "c2"]] } as never, "c2");
    expect(w?.text).toBe("Mado is closer than 150 m to a café with no name on the map (cafe191).");
  });
});

describe("the simulation is ideal", () => {
  it("is said in the shot word", () => {
    expect(WORDS.find((w) => w.id === "shot")?.text).toContain(IDEAL_SIMULATION_NOTE);
  });
  it("has the wording the readme uses", () => {
    expect(IDEAL_SIMULATION_NOTE).toBe("The simulation is ideal: no noise, no atoms that drop out, no readout errors. Real devices have all three, so their shots are messier.");
  });
});
