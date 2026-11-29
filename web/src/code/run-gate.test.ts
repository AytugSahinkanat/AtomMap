import { describe, expect, it } from "vitest";
import { errorView } from "./error-view";
import { createRunGate } from "./run-gate";

describe("a Run pressed while Python starts", () => {
  it("is kept with the code of that moment, and starts once on ready", () => {
    const g = createRunGate();
    expect(g.press(false, { code: "print(1)", item: "ring" })).toBe("waiting");
    expect(g.isWaiting()).toBe(true);
    expect(g.takeOnReady()).toEqual({ code: "print(1)", item: "ring" });
    expect(g.takeOnReady()).toBeNull(); // no double start
    expect(g.isWaiting()).toBe(false);
  });
  it("a second press does not replace the kept Run", () => {
    const g = createRunGate();
    g.press(false, { code: "a", item: null });
    g.press(false, { code: "b", item: null });
    expect(g.takeOnReady()?.code).toBe("a");
  });
  it("Stop (or leaving, or Python off) cancels it", () => {
    const g = createRunGate();
    g.press(false, { code: "a", item: null });
    expect(g.cancel()).toBe(true);
    expect(g.takeOnReady()).toBeNull();
    expect(g.cancel()).toBe(false);
  });
  it("when Python is ready, the press starts at once and keeps nothing", () => {
    const g = createRunGate();
    expect(g.press(true, { code: "a", item: null })).toBe("start");
    expect(g.isWaiting()).toBe(false);
  });
});

describe("the error box", () => {
  it("a LimitError shows the sentence and the line, and hides the original", () => {
    const v = errorView("Too many shots.", 4, "", false);
    expect(v).toMatchObject({ sentence: "Too many shots.", where: "Line 4", whereHidden: false, originalHidden: true });
  });
  it("another error keeps its original line", () => {
    const v = errorView("Line 2 divides by zero.", 2, "ZeroDivisionError: division by zero", false);
    expect(v.originalHidden).toBe(false);
    expect(v.original).toBe("ZeroDivisionError: division by zero");
  });
});
