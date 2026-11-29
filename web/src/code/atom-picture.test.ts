// Tests of the Atom_Picture geometry (code spec, task 6.1; Requirement 5.2).
import { describe, expect, it } from "vitest";
import { closePairs, layoutAtoms, linesLabel, pictureDescription, PICTURE_H, PICTURE_W } from "./atom-picture";

describe("layoutAtoms", () => {
  it("has nothing for no atoms", () => {
    expect(layoutAtoms([], null, 6)).toEqual({ atoms: [], pairs: [], scale: 0 });
  });

  it("puts one atom in the middle, with no scale", () => {
    const l = layoutAtoms([[3, -2]], [0.5], 6);
    expect(l.scale).toBe(0);
    expect(l.atoms[0].x).toBeCloseTo(PICTURE_W / 2);
    expect(l.atoms[0].y).toBeCloseTo(PICTURE_H / 2);
    expect(l.atoms[0].glow).toBe(0.5);
    expect(l.pairs).toEqual([]);
  });

  it("keeps every atom inside the box and the same scale on both axes", () => {
    const pos: [number, number][] = [[0, 0], [10, 0], [0, 4], [10, 4]];
    const l = layoutAtoms(pos, null, null);
    for (const a of l.atoms) {
      expect(a.x).toBeGreaterThanOrEqual(0);
      expect(a.x).toBeLessThanOrEqual(PICTURE_W);
      expect(a.y).toBeGreaterThanOrEqual(0);
      expect(a.y).toBeLessThanOrEqual(PICTURE_H);
    }
    expect(l.atoms[1].x - l.atoms[0].x).toBeCloseTo(10 * l.scale);
    expect(l.atoms[0].y - l.atoms[2].y).toBeCloseTo(4 * l.scale); // y points up
  });

  it("has no glow when freq is null, and clamps a value outside 0 to 1", () => {
    expect(layoutAtoms([[0, 0], [1, 0]], null, null).atoms.map((a) => a.glow)).toEqual([null, null]);
    expect(layoutAtoms([[0, 0], [1, 0], [2, 0]], [1.4, -0.2], null).atoms.map((a) => a.glow)).toEqual([1, 0, null]);
  });
});

describe("closePairs", () => {
  const pos: [number, number][] = [[0, 0], [6, 0], [12, 0]];
  it("draws no lines when the blockade is null", () => {
    expect(closePairs(pos, null)).toEqual([]);
    expect(layoutAtoms(pos, null, null).pairs).toEqual([]);
  });
  it("does not draw a pair at exactly the blockade distance", () => {
    expect(closePairs(pos, 6)).toEqual([]);
  });
  it("draws a pair just under the distance", () => {
    expect(closePairs(pos, 6.001)).toEqual([[0, 1], [1, 2]]);
  });
  it("joins every close pair, not only neighbours", () => {
    expect(closePairs(pos, 12.5)).toEqual([[0, 1], [0, 2], [1, 2]]);
  });
  it("is empty for zero, negative or odd distances", () => {
    expect(closePairs(pos, 0)).toEqual([]);
    expect(closePairs(pos, -3)).toEqual([]);
    expect(closePairs(pos, Number.NaN)).toEqual([]);
  });
});

describe("the words", () => {
  it("label the lines with the distance", () => {
    expect(linesLabel(6.398)).toBe("lines: closer than 6.4 µm");
    expect(linesLabel(null)).toBeNull();
  });
  it("describe atoms, lines and glow", () => {
    expect(pictureDescription(0, 0, false, null)).toBe("No atoms to draw.");
    expect(pictureDescription(1, 0, false, null)).toContain("1 atom drawn");
    expect(pictureDescription(6, 6, true, 6.4)).toContain("6 lines between atoms closer than 6.4 µm");
  });
});
