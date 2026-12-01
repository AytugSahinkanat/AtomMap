import { describe, expect, it } from "vitest";
import { flashLevel, pauseLabel, STEP_MS, HERO_EYEBROW, HERO_NOTE, HERO_TEAL, HERO_TITLE, heroButtons, heroMuted } from "./hero";

describe("hero texts (Requirement 29.2, 29.3)", () => {
  it("has the exact eyebrow, title, teal line and note", () => {
    expect(HERO_EYEBROW).toBe("AMAZON BRAKET LOCAL SIMULATOR · IN YOUR BROWSER");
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

describe("hero buttons (Requirement 29.3; pages spec 5.3)", () => {
  it("Start with a map is a link to #/maps", () => {
    expect(heroButtons("hall", false)[0]).toMatchObject({ id: "start", href: "#/maps" });
  });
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
