// labWayIn: the order of the covered step of the lab entrance (lab-entrance-first-fix, task 3.1).
// Fakes only; each one pushes its name into a log. Requirements 2.1 to 2.6.
import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { labWayIn, type LabWayInDeps } from "./lab-way-in";
import { MAP_SLUGS, type MapSlug } from "../scenes/router";
import { noteSwitcherChoice, takeOpenSource } from "../scenes/map-switcher";

type Top = "none" | "page" | "code" | "flow";

function makeDeps(log: string[], over: Partial<LabWayInDeps> = {}): LabWayInDeps {
  return {
    leaveCode: () => log.push("leaveCode"),
    selectMap: (s) => log.push(`selectMap(${s})`),
    clearHost: () => log.push("clearHost"),
    mount: () => log.push("mount"),
    setTop: (t) => log.push(`setTop(${t})`),
    setChrome: (on) => log.push(`setChrome(${on})`),
    takeOpenSource: (s, c) => log.push(`takeOpenSource(${s},${c})`),
    enterLab: () => log.push("enterLab"),
    setStep: (s) => log.push(`setStep(${s})`),
    ...over,
  };
}

const expected = (slug: MapSlug): string[] => [
  "leaveCode",
  `selectMap(${slug})`,
  "clearHost",
  "mount",
  "setTop(flow)",
  "setChrome(false)",
  `takeOpenSource(${slug},false)`,
  "enterLab",
  "setStep(null)",
];

/** A fake playEntrance: records the start, waits a tick, then covers. */
async function fakeEntrance(log: string[], onCovered: () => void, reduced: boolean): Promise<void> {
  if (reduced) {
    onCovered();
    return;
  }
  log.push("entrance-start");
  await Promise.resolve();
  log.push("covered");
  onCovered();
}

describe("labWayIn", () => {
  it("runs the steps in order", () => {
    const log: string[] = [];
    labWayIn(makeDeps(log), "kadikoy")();
    expect(log).toEqual(expected("kadikoy"));
    expect(log.indexOf("enterLab")).toBeGreaterThan(log.indexOf("mount"));
    expect(log.indexOf("enterLab")).toBeGreaterThan(log.indexOf("setTop(flow)"));
  });

  it("does nothing before the cover", async () => {
    const log: string[] = [];
    const run = fakeEntrance(log, labWayIn(makeDeps(log), "hall"), false);
    expect(log).toEqual(["entrance-start"]);
    await run;
    const before = log.slice(0, log.indexOf("covered"));
    for (const name of ["selectMap", "mount", "enterLab", "playOpening"]) {
      expect(before.some((e) => e.startsWith(name))).toBe(false);
    }
    expect(log.slice(log.indexOf("covered") + 1)).toEqual(expected("hall"));
  });

  it("with reduced motion gives the same order and no playEnter", async () => {
    const log: string[] = [];
    await fakeEntrance(log, labWayIn(makeDeps(log), "hall"), true);
    expect(log).toEqual(expected("hall"));
    expect(log).not.toContain("playEnter");
  });

  it("plays no opening and takes the open source once", () => {
    const log: string[] = [];
    labWayIn(makeDeps(log, { setStep: (s) => log.push(`setStep(${s})`) }), "sf-bus")();
    expect(log).not.toContain("playOpening");
    expect(log.filter((e) => e.startsWith("takeOpenSource"))).toEqual(["takeOpenSource(sf-bus,false)"]);
    expect(log).not.toContain("setStep(map)");
  });

  it("consumes a pending switcher note", () => {
    noteSwitcherChoice("hall");
    labWayIn(makeDeps([], { takeOpenSource }), "hall")();
    expect(takeOpenSource("hall", false)).toBe("address");
  });

  it("property: nothing before the cover, one select and mount after, same order for any top", async () => {
    await fc.assert(
      fc.asyncProperty(fc.constantFrom(...MAP_SLUGS), fc.constantFrom<Top>("none", "page", "code", "flow"), async (slug, top) => {
        const log: string[] = [];
        // Only leaveCode reads the old top; it is the one fake that depends on it.
        const deps = makeDeps(log, {
          leaveCode: () => {
            void top;
            log.push("leaveCode");
          },
        });
        await fakeEntrance(log, labWayIn(deps, slug), false);
        const c = log.indexOf("covered");
        const before = log.slice(0, c);
        const after = log.slice(c + 1);
        expect(before.some((e) => e.startsWith("selectMap") || e === "mount")).toBe(false);
        expect(after.filter((e) => e.startsWith("selectMap")).length).toBe(1);
        expect(after.filter((e) => e === "mount").length).toBe(1);
        expect(after.slice(-2)).toEqual(["enterLab", "setStep(null)"]);
        expect(after).toEqual(expected(slug));
      }),
    );
  });
});
