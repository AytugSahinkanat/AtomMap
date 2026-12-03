// Page-side tests of the code area (code spec, task 4.3; Requirements 6.7, 11.3, 11.6;
// Properties 5 and 6). The Python side has its tests in engine/tests/test_code_*.py.
import { describe, expect, it } from "vitest";
import fc from "fast-check";
import claimsJson from "../../../engine/src/atommap/code/claims.json";
import { bootLines, BOOT_ORDER, type BootStage, type StageMessage } from "./boot-lines";
import { indent, outdent, INDENT } from "./editor";
import { CLAIMS, GUIDES, resolveAnchors, ZERO_SENTENCE } from "./guides";
import { CARDS, cardById, hintButtonText } from "./challenge-card";
import { ITEMS } from "./items";
import * as MSG from "./messages";
import { CODE_STORE_KEY, emptyStore, loadStore, saveStore, type StoreLike } from "./store";
import { WORDS } from "./words";
import { formatRoute, parseRoute } from "../scenes/router";

const PY = import.meta.glob("../../../engine/src/atommap/code/items/*.py", { query: "?raw", import: "default", eager: true }) as Record<string, string>;
function codeOf(file: string): string {
  const key = Object.keys(PY).find((k) => k.endsWith(`/items/${file}`));
  if (!key) throw new Error(`no ${file}`);
  return PY[key].replace(/\r\n/g, "\n");
}

describe("the Guides point at real lines (Property 5)", () => {
  it("every anchor of every step matches exactly one line of its Item's starting code", () => {
    for (const item of ITEMS) {
      const lines = codeOf(item.file).split("\n");
      const steps = GUIDES[item.id];
      expect(steps, item.id).toBeDefined();
      for (const [i, s] of steps.entries()) {
        for (const a of s.lines) {
          const hits = lines.filter((l) => l.includes(a)).length;
          expect(hits, `${item.id} step ${i + 1}: ${a}`).toBe(1);
        }
        expect(resolveAnchors(codeOf(item.file), s.lines)).toHaveLength(s.lines.length);
      }
    }
  });
  it("an anchor that matches nothing (changed code) gives no highlight", () => {
    expect(resolveAnchors("x = 1\ny = 2", ["n, side = 6, 6e-6"])).toEqual([]);
    expect(resolveAnchors("a = 1\na = 1", ["a = 1"])).toEqual([]);
  });
  it("each Example's Guide has 3 to 8 steps, the claim step right after the step that asks to run, and ends with Try this", () => {
    for (const item of ITEMS.filter((i) => i.kind === "example")) {
      const steps = GUIDES[item.id];
      expect(steps.length, item.id).toBeGreaterThanOrEqual(3);
      expect(steps.length, item.id).toBeLessThanOrEqual(8);
      expect(steps[steps.length - 1].text.startsWith("Try this"), item.id).toBe(true);
      const at = steps.findIndex((s) => s.claim !== undefined);
      expect(at, item.id).toBeGreaterThan(0);
      expect(steps[at - 1].text, item.id).toMatch(/Press Run\./);
    }
  });
  it("the first step of the first visit says what this place is and asks to run first", () => {
    expect(GUIDES.ring[0].text).toBe(
      "This is the code area. Here you program the atoms yourself, in Python, and the simulation runs in your browser. Press Run first. Then change one number and run again.",
    );
  });
  it("two-atoms has the 2 * omega step with about 7.5 µm", () => {
    const last = GUIDES["two-atoms"][GUIDES["two-atoms"].length - 1];
    expect(last.text).toContain("end = 2 * omega");
    expect(last.text).toContain("7.5 µm");
  });
});

describe("the Challenge Guides and cards", () => {
  const challenges = ITEMS.filter((i) => i.kind === "challenge");
  it("there are three Challenges, each with a card and a Guide of 3 to 8 steps", () => {
    expect(challenges.map((c) => c.id)).toEqual(["ring-of-seven", "tangled-eight", "no-safe-first-pick"]);
    for (const c of challenges) {
      const card = cardById(c.id)!;
      expect(card.title, c.id).toBe(c.title);
      expect(GUIDES[c.id].length, c.id).toBeGreaterThanOrEqual(3);
      expect(GUIDES[c.id].length, c.id).toBeLessThanOrEqual(8);
    }
  });
  it("each card has a goal, what counts as solved and two different hints", () => {
    expect(CARDS).toHaveLength(3);
    for (const c of CARDS) {
      expect(c.goal.length, c.id).toBeGreaterThan(10);
      expect(c.solved_when, c.id).toContain("simulation ran");
      expect(c.hints).toHaveLength(2);
      expect(c.hints[0]).not.toBe(c.hints[1]);
    }
  });
  it("only No safe first pick says that it takes longer, once, with the measured time", () => {
    for (const c of challenges) {
      const hits = GUIDES[c.id].filter((s) => s.text.includes("takes longer"));
      if (c.id === "no-safe-first-pick") {
        expect(hits, c.id).toHaveLength(1);
        expect(hits[0].text).toContain("26 to 32 s on our test laptop");
        expect(hits[0].text).toContain("Press Run.");
      } else expect(hits, c.id).toHaveLength(0);
    }
  });
  it("the hints open one at a time", () => {
    expect(hintButtonText(0)).toBe("Show hint 1");
    expect(hintButtonText(1)).toBe("Show hint 2");
    expect(hintButtonText(2)).toBeNull();
  });
  it("the first step that shows atom numbers says that Python counts from 0, and no other step does", () => {
    for (const c of challenges) {
      const steps = GUIDES[c.id];
      const first = steps.findIndex((s) => s.showsNumbers);
      expect(first, c.id).toBeGreaterThan(-1);
      expect(steps[first].text, c.id).toContain(ZERO_SENTENCE);
      steps.forEach((s, i) => {
        if (i !== first) expect(s.text, `${c.id} step ${i + 1}`).not.toContain("counts from 0");
      });
      // No step before the first one shows an atom number (a digit after "atom" or "point").
      for (const s of steps.slice(0, first)) expect(s.text, c.id).not.toMatch(/\b(atom|point) \d/i);
    }
  });
  it("every Guide with atom numbers says that Python counts from 0 in its first such step only; two-atoms shows none", () => {
    for (const [id, steps] of Object.entries(GUIDES)) {
      const first = steps.findIndex((s) => s.showsNumbers);
      if (id === "two-atoms") {
        expect(first, id).toBe(-1);
        steps.forEach((s) => expect(s.text, id).not.toContain(ZERO_SENTENCE));
        continue;
      }
      expect(first, id).toBeGreaterThan(-1);
      steps.forEach((s, i) => {
        if (i === first) expect(s.text, id).toContain(ZERO_SENTENCE);
        else expect(s.text, `${id} step ${i + 1}`).not.toContain("counts from 0");
      });
    }
  });
  it("every Challenge Guide ends with the step about picks and submit, after the step that asks to run", () => {
    for (const c of challenges) {
      const steps = GUIDES[c.id];
      const run = steps.findIndex((s) => /Press Run\./.test(s.text));
      expect(run, c.id).toBeGreaterThan(-1);
      expect(steps[run + 1].claim, c.id).toBe(c.id);
      expect(steps[steps.length - 1].lines).toContain("submit(picks)");
    }
  });
});

describe("the Claims are the ones pytest checks", () => {
  const json = claimsJson as unknown as Record<string, { text?: string }>;
  it("CLAIMS equals the texts in claims.json", () => {
    const fromJson = Object.fromEntries(Object.entries(json).filter(([k]) => !k.startsWith("_")).map(([k, v]) => [k, v.text]));
    expect(CLAIMS).toEqual(fromJson);
  });
  it("every claim step says its claim word for word, and every claim is said", () => {
    const said = new Set<string>();
    for (const steps of Object.values(GUIDES)) {
      for (const s of steps) {
        if (!s.claim) continue;
        expect(CLAIMS[s.claim], s.claim).toBeDefined();
        expect(s.text).toContain(CLAIMS[s.claim]);
        said.add(s.claim);
      }
    }
    expect([...said].sort()).toEqual(Object.keys(CLAIMS).sort());
  });
});

describe("the Boot_Terminal shows only what happened (Property 6)", () => {
  const stage = fc.constantFrom<BootStage>(...BOOT_ORDER);
  const msg = fc.record({
    type: fc.constantFrom<"stage_start" | "stage_done">("stage_start", "stage_done"),
    stage,
    ms: fc.integer({ min: 0, max: 60_000 }),
    detail: fc.string({ maxLength: 20 }),
    at: fc.integer({ min: 0, max: 100_000 }),
  });
  it("nothing without a message", () => {
    expect(bootLines([], 1234)).toEqual([]);
  });
  it("a line only after its stage_start, ok only after its stage_done, with that message's ms", () => {
    fc.assert(
      fc.property(fc.array(msg, { maxLength: 12 }), fc.integer({ min: 0, max: 200_000 }), (raw, now) => {
        const messages: StageMessage[] = raw.map((m) => ({ ...m }));
        const lines = bootLines(messages, now);
        for (const l of lines) {
          const start = messages.find((m) => m.type === "stage_start" && m.stage === l.stage);
          if (!start) return false;
          const done = messages.find((m) => m.type === "stage_done" && m.stage === l.stage);
          if (l.state === "ok") {
            if (!done || l.ms !== done.ms) return false;
          } else if (done || l.ms !== Math.max(0, now - start.at)) {
            return false;
          }
        }
        const started = new Set(messages.filter((m) => m.type === "stage_start").map((m) => m.stage));
        if (lines.length !== started.size) return false;
        // In the stage order.
        const order = lines.map((l) => BOOT_ORDER.indexOf(l.stage));
        return order.every((v, i) => i === 0 || v > order[i - 1]);
      }),
    );
  });
});

describe("the Code_Store", () => {
  function memory(): StoreLike & { data: Map<string, string> } {
    const data = new Map<string, string>();
    return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
  }
  it("keeps the code, the step, the visit flag and the last Item", () => {
    const m = memory();
    const s = emptyStore();
    s.code.ring = "print(1)";
    s.step.ring = 3;
    s.visited = true;
    s.last = "ring";
    saveStore(m, s);
    expect(loadStore(m)).toEqual(s);
  });
  it("works without storage, with a storage that throws, and with wrong data", () => {
    expect(loadStore(null)).toEqual(emptyStore());
    expect(() => saveStore(null, emptyStore())).not.toThrow();
    const throwing: StoreLike = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("full");
      },
    };
    expect(loadStore(throwing)).toEqual(emptyStore());
    expect(() => saveStore(throwing, emptyStore())).not.toThrow();
    for (const bad of ["not json", "null", "[]", '{"v":2}', '{"v":1,"code":{"a":1},"step":{},"solved":[],"visited":false,"last":null}', '{"v":1,"code":{},"step":{"a":-1},"solved":[],"visited":false,"last":null}']) {
      const m = memory();
      m.data.set(CODE_STORE_KEY, bad);
      expect(loadStore(m), bad).toEqual(emptyStore());
    }
  });
});

describe("the code routes", () => {
  it("#/code and #/code/<id> while the code area is on", () => {
    expect(parseRoute("#/code", true)).toEqual({ scene: "code", item: null });
    expect(parseRoute("#/code/", true)).toEqual({ scene: "code", item: null });
    expect(parseRoute("#/code/two-atoms", true)).toEqual({ scene: "code", item: "two-atoms" });
    expect(formatRoute({ scene: "code", item: "ring" })).toBe("#/code/ring");
    expect(formatRoute({ scene: "code", item: null })).toBe("#/code");
    for (const h of ["#/code/<script>", "#/code/a/b", "#/codex", "#/code/RING"]) expect(parseRoute(h, true), h).toEqual({ scene: "home" });
  });
  it("is the Home_Page while the code area is off", () => {
    expect(parseRoute("#/code", false)).toEqual({ scene: "home" });
    expect(parseRoute("#/code/ring", false)).toEqual({ scene: "home" });
  });
});

describe("the Editor's keys", () => {
  it("Tab inserts 4 spaces at the cursor", () => {
    expect(indent("ab", 1, 1)).toEqual({ text: `a${INDENT}b`, start: 5, end: 5 });
  });
  it("Tab indents every selected line, Shift+Tab takes up to 4 spaces back", () => {
    const text = "a\nb\nc";
    const e = indent(text, 0, 3);
    expect(e.text).toBe(`${INDENT}a\n${INDENT}b\nc`);
    expect(outdent(e.text, e.start, e.end).text).toBe(text);
    expect(outdent("  x", 3, 3)).toEqual({ text: "x", start: 1, end: 1 });
    expect(outdent("      x", 7, 7).text).toBe("  x");
  });
});

describe("the messages", () => {
  const limits = { atoms: 10, shots: 1000, steps: 1000, pulse_us: 4e-6 * 1e6, lines: 2000, line_chars: 20000 };
  it("say the Limits from the worker in plain words", () => {
    expect(MSG.limitsLine(limits)).toBe("limits: 10 atoms, 1,000 shots, 1,000 steps, 4 µs per simulation");
    expect(MSG.limitsNote(limits)).toContain("On our test laptop a 10-atom simulation took 5 to 33 s in the browser, depending on where the atoms are.");
    expect(MSG.cutText(2000)).toBe("Output cut after 2,000 lines.");
    expect(MSG.lineCutText(20000)).toBe("Line cut after 20,000 characters.");
  });
  it("count simulations and shots", () => {
    expect(MSG.countsText({ simulations: 1, shots: 100 })).toBe("Atoms used: 1 simulation, 100 shots.");
    expect(MSG.countsText({ simulations: 9, shots: 900 })).toBe("Atoms used: 9 simulations, 900 shots.");
    expect(MSG.countsText({ simulations: 0, shots: 0 })).toBe("Atoms used: no simulation in this run.");
  });
  it("show the real elapsed time, no percent", () => {
    expect(MSG.runningText(9)).toBe("Running, 9 s.");
    expect(MSG.startingText(3)).toBe("Python is starting, 3 s (about 10 to 20 s on our test laptop).");
    expect(MSG.atomsText([[0, 0], [6, 0]], [0.5, 0.5], 6.398)).toBe("show_atoms: 2 atoms; how often each lit up: 0.50, 0.50; lines: closer than 6.4 µm.");
  });
});

// The app's word rules (Requirement 6.7), as in src/words.test.ts, plus "AI".
const BANNED = ["faster", "speed", "wins", "winner", "beats", "beat", "win", "won", "lose", "lost", "better", "worse", "best", "ai"];
const PHRASES = ["the atoms chose", "the atoms decided", "the atoms decide everything", "quantum computer", "connecting to"];
function problems(text: string): string[] {
  const words = text.toLowerCase().split(/[^a-z]+/);
  const lower = text.toLowerCase();
  return [...BANNED.filter((w) => words.includes(w)), ...PHRASES.filter((p) => lower.includes(p))];
}

describe("every text of the code area follows the word rules", () => {
  it("the Guides, the Words_List, the Items and the messages", () => {
    const limits = { atoms: 10, shots: 1000, steps: 1000, pulse_us: 4, lines: 2000, line_chars: 20000 };
    const texts = [
      ...Object.values(GUIDES).flatMap((steps) => steps.map((s) => s.text)),
      ...WORDS.flatMap((w) => [w.term, w.text]),
      ...ITEMS.flatMap((i) => [i.title, i.blurb]),
      ...CARDS.flatMap((c) => [c.title, c.goal, c.solved_when, ...c.hints]),
      ...Object.values(MSG.POWER),
      MSG.TERMINAL_HEADER, MSG.TERMINAL_AMBER, MSG.SKIP_HINT, MSG.WAITING, MSG.READY, MSG.STOPPED, MSG.EMPTY_RUN,
      MSG.RESET_CONFIRM, MSG.EDITOR_HELP, MSG.BOOT_FAILED, MSG.TRY_AGAIN,
      MSG.limitsLine(limits), MSG.limitsNote(limits), MSG.startingText(5, true), MSG.runningText(5),
      MSG.doneText(6400, true, { simulations: 1, shots: 100 }), MSG.doneText(100, false, { simulations: 0, shots: 0 }),
    ];
    for (const t of texts) expect(problems(t), t).toEqual([]);
  });
});
