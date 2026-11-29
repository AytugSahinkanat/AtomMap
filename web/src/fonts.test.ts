// The self-hosted fonts (experience spec, task 28.1; Requirements 36, 38.1): the files are the ones
// in fonts.json (sha256), both licences are there, and style.css loads only weights 400 and 500
// from this origin.
import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import fontsText from "../public/fonts/fonts.json?raw";


const css = new TextDecoder().decode(readFileSync(new URL("./style.css", import.meta.url)));
const DIR = new URL("../public/fonts/", import.meta.url);
const fonts = JSON.parse(fontsText) as {
  packages: { package: string; version: string; licenseFile: string; files: Record<string, string> }[];
};
const entries = fonts.packages.flatMap((p) => Object.entries(p.files));

describe("fonts.json", () => {
  it("lists two packages and eight files: latin and latin-ext, 400 and 500", () => {
    expect(fonts.packages.map((p) => `${p.package}@${p.version}`)).toEqual(["@fontsource/space-grotesk@5.3.0", "@fontsource/jetbrains-mono@5.3.0"]);
    expect(entries).toHaveLength(8);
    for (const [name] of entries) expect(name).toMatch(/^(space-grotesk|jetbrains-mono)-(latin|latin-ext)-(400|500)-normal\.woff2$/);
  });
  it("every file exists and has the sha256 written in fonts.json", () => {
    for (const [name, sha] of entries) {
      expect(existsSync(new URL(name, DIR)), name).toBe(true);
      expect(createHash("sha256").update(readFileSync(new URL(name, DIR))).digest("hex"), name).toBe(sha);
    }
  });
  it("both LICENSE files are there and are not empty", () => {
    expect(fonts.packages.map((p) => p.licenseFile)).toEqual(["LICENSE-space-grotesk.txt", "LICENSE-jetbrains-mono.txt"]);
    for (const p of fonts.packages) {
      expect(existsSync(new URL(p.licenseFile, DIR)), p.licenseFile).toBe(true);
      expect(readFileSync(new URL(p.licenseFile, DIR)).length).toBeGreaterThan(100);
    }
  });
});

describe("style.css @font-face", () => {
  const faces = css.match(/@font-face\s*\{[^}]*\}/g) ?? [];
  it("has one rule for each of the eight files, only weights 400 and 500", () => {
    expect(faces).toHaveLength(8);
    for (const f of faces) {
      expect(f).toMatch(/font-weight:\s*(400|500)\s*;/);
      expect(f).toMatch(/font-display:\s*swap/);
    }
    const urls = faces.map((f) => /url\(([^)]+)\)/.exec(f)?.[1].replace(/['"]/g, "") ?? "");
    expect(urls.map((u) => u.split("/").pop()).sort()).toEqual(entries.map(([n]) => n).sort());
  });
  it("loads every font from this origin: no scheme, no host, no protocol-relative url", () => {
    for (const f of faces) {
      for (const m of f.matchAll(/url\(([^)]+)\)/g)) {
        const u = m[1].replace(/['"]/g, "").trim();
        expect(u, u).toMatch(/^(\/|\.\/|\.\.\/)?fonts\//);
        expect(u).not.toMatch(/^[a-z][a-z0-9+.-]*:/i);
        expect(u.startsWith("//")).toBe(false);
      }
    }
  });
  it("imports nothing and names no other host in any font rule or @import", () => {
    expect(css).not.toMatch(/@import/);
    expect(css).not.toMatch(/fonts\.(googleapis|gstatic)\.com/);
    expect(faces.join("\n")).not.toMatch(/https?:|\/\/[a-z]/i);
  });
});
