import { describe, expect, it, vi } from "vitest";
import { flashLevel, pauseLabel, STEP_MS, HERO_EYEBROW, HERO_NOTE, HERO_TEAL, HERO_TITLE, heroButtons, heroMuted, mapsFocusTarget, startWithMap } from "./hero";

describe("hero texts (Requirement 29.2, 29.3)", () => {
  it("has the exact eyebrow, title, teal line and note", () => {
    expect(HERO_EYEBROW).toBe("• AMAZON BRAKET LOCAL SIMULATOR · IN YOUR BROWSER");
    expect(HERO_TITLE).toBe("Pick as many points as you can on a real map.");
    expect(HERO_TEAL).toBe("Watch simulated atoms help with the hard part.");
    expect(HERO_NOTE).toBe("A simulation, no quantum hardware. Everything runs on your device and nothing is sent anywhere.");
  });
  it("lists park trees only when it is a Released_Map", () => {
    expect(heroMuted(false)).toBe(
      "Two close atoms can't both light up. Two close places can't both be picked. AtomMap uses the first rule to help with the second, on Wi-Fi halls, cafés, bus stops and your own maps.",
    );
    expect(heroMuted(false)).not.toContain("park trees");
    expect(heroMuted(true)).toContain("on Wi-Fi halls, cafés, bus stops, park trees and your own maps.");
  });
});

describe("hero buttons (Requirement 29.3)", () => {
  it("has no code link while CODE_AREA is off", () => {
    const b = heroButtons("hall", false);
    expect(b.map((x) => x.label)).toEqual(["Start with a map", "Open the lab"]);
    expect(b.some((x) => x.href?.startsWith("#/code"))).toBe(false);
  });
  it("adds the code link while it is on, and the lab link follows the map", () => {
    const b = heroButtons("kadikoy", true);
    expect(b.map((x) => x.label)).toEqual(["Start with a map", "Open the lab", "Write your own code"]);
    expect(b[0].kind).toBe("primary");
    expect(b[1].href).toBe("#/map/kadikoy/lab");
    expect(b[2].href).toBe("#/code");
  });
});

function fakeSection(found: Record<string, object | null>) {
  const calls: unknown[] = [];
  return {
    calls,
    scrollIntoView: (o?: unknown) => void calls.push(o),
    querySelector: (s: string) => (found[s] ?? null) as { focus(o?: FocusOptions): void } | null,
  };
}

describe("start with a map (Requirement 29.4)", () => {
  it("scrolls smoothly, then focuses the selected tab without scrolling", () => {
    const tab = { focus: vi.fn() };
    const card = { focus: vi.fn() };
    const s = fakeSection({ '[role="tab"][aria-selected="true"]': tab, ".map-card-open:not(:disabled)": card });
    startWithMap(s, false);
    expect(s.calls).toEqual([{ behavior: "smooth", block: "start" }]);
    expect(tab.focus).toHaveBeenCalledWith({ preventScroll: true });
    expect(card.focus).not.toHaveBeenCalled();
  });
  it("is instant with reduced motion and falls back to the first Map_Card button", () => {
    const card = { focus: vi.fn() };
    const s = fakeSection({ ".map-card-open:not(:disabled)": card });
    startWithMap(s, true);
    expect(s.calls).toEqual([{ behavior: "auto", block: "start" }]);
    expect(card.focus).toHaveBeenCalledWith({ preventScroll: true });
    expect(mapsFocusTarget(fakeSection({}))).toBeNull();
  });
  it("does nothing without a maps section", () => {
    expect(() => startWithMap(null, false)).not.toThrow();
  });
});

describe("Hero_Ring controls (Requirement 29.8)", () => {
  it("labels the pause button", () => {
    expect(pauseLabel(false, false, false)).toBe("Play the replay");
    expect(pauseLabel(true, true, false)).toBe("Pause the replay");
    expect(pauseLabel(true, false, false)).toBe("Play the replay");
    expect(pauseLabel(true, false, true)).toBe("Replay");
  });
  it("a flash lasts 250 ms and is one step in 400 ms at most", () => {
    expect(flashLevel(0)).toBe(1);
    expect(flashLevel(250)).toBe(0);
    expect(flashLevel(125)).toBeCloseTo(0.5);
    expect(STEP_MS).toBe(400);
  });
});
