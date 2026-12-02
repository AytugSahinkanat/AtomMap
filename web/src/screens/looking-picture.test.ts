// "Looking at the map": when it shows, and what its style promises. The picture itself is checked in the
// browser by scripts/smoke.mjs (no DOM library here).
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { LOOKING_HEIGHT, LOOKING_WIDTH, lookingVisible } from "./looking-picture";

const css = new TextDecoder().decode(readFileSync(new URL("../style.css", import.meta.url)));

describe("lookingVisible", () => {
  it("shows while the simulator or the map data is getting ready", () => {
    expect(lookingVisible({ simulatorReady: false, mapDataLoading: false })).toBe(true);
    expect(lookingVisible({ simulatorReady: false, mapDataLoading: true })).toBe(true);
    expect(lookingVisible({ simulatorReady: true, mapDataLoading: true })).toBe(true);
  });
  it("is gone when everything is ready", () => {
    expect(lookingVisible({ simulatorReady: true, mapDataLoading: false })).toBe(false);
  });
});

describe("looking picture style", () => {
  it("is 120 x 72", () => {
    expect([LOOKING_WIDTH, LOOKING_HEIGHT]).toEqual([120, 72]);
    expect(css).toMatch(/\.looking \{[^}]*width: 120px;[^}]*height: 72px;/);
  });
  it("glides in one slow loop of 3 s, and stands still with reduced motion", () => {
    expect(css).toMatch(/\.looking-glass \{ animation: looking-glide 3s ease-in-out infinite; \}/);
    const reduced = css.slice(css.lastIndexOf("@media (prefers-reduced-motion: reduce)"));
    expect(reduced).toMatch(/\.looking-glass \{ animation: none; \}/);
  });
  it("has no flashing, no glow and no image file", () => {
    const block = css.slice(css.indexOf('"Looking at the map"'));
    expect(block).not.toMatch(/blur|drop-shadow|box-shadow|url\(|opacity: *[01]; *\}\s*\n\s*(50|100)%/);
  });
});
