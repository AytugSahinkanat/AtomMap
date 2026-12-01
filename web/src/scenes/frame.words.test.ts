// The word test of the frame (look spec, task 9): every new text of the round (announcement, footer, Top_Bar link,
// "Your path", count labels) uses neutral words only: no speed claim, no winner word, no "quantum computer" (the
// word is "simulation"), no brand name in a map text, and the honesty lines say what they must.
import { describe, expect, it } from "vitest";
import { BANNED_YOU_WORDS } from "../hand-pick";
import { ANNOUNCE_LINK, NEW_CHIP, announcementShort, announcementText } from "./announcement";
import { cardCountLabel } from "./card-count";
import { FOOTER_BRAND_TEXT, FOOTER_CREDIT, FOOTER_NOTE, footerColumns } from "./footer";
import { OUTSIDE_LINKS, TOP_SOURCE_LABEL } from "./links";
import { MAP_SLUGS } from "./router";
import { CHOOSE_QUESTION } from "./choose";

const BANNED_WORDS = [
  ...new Set([
    ...BANNED_YOU_WORDS,
    "faster", "quicker", "speed", "speedup", "wins", "winner", "winners", "winning", "beats", "beat", "win", "won", "lose", "lost",
    "better", "worse", "best", "champion", "crown", "outperform", "outperforms", "outperformed", "outruns", "outpaces",
  ]),
];
const BANNED_PHRASES = [
  "quantum computer", "quantum advantage", "quantum supremacy", "speed-up", "speed up", "speedup", "outperform", "faster than", "times faster",
  "the atoms chose", "the atoms decided", "the atoms decide everything",
];
const BRANDS = [/\bciti\s*bike\b/i, /\blyft\b/i, /\bmuni\b/i, /\bsfmta\b/i, /\bbay\s*wheels\b/i, /\bmotivate\b/i, /\bstarbucks\b/i, /\buber\b/i, /\bgoogle\b/i];
function problems(text: string): string[] {
  const words = text.toLowerCase().split(/[^\p{L}]+/u);
  const lower = text.toLowerCase();
  return [
    ...BANNED_WORDS.filter((w) => words.includes(w)),
    ...BANNED_PHRASES.filter((p) => lower.includes(p)),
    ...BRANDS.filter((b) => b.test(text)).map(String),
  ];
}

const HOME = { lastMap: null };
const texts = (): string[] => [
  NEW_CHIP,
  announcementText(),
  announcementShort(),
  ANNOUNCE_LINK,
  TOP_SOURCE_LABEL,
  FOOTER_BRAND_TEXT,
  FOOTER_NOTE,
  FOOTER_CREDIT,
  CHOOSE_QUESTION,
  "Your path",
  ...OUTSIDE_LINKS.map((l) => l.label),
  ...footerColumns(HOME, () => true, true).flatMap((c) => [c.title, ...c.links.map((l) => l.label)]),
  ...MAP_SLUGS.flatMap((s) => [cardCountLabel(s, 1, 0), cardCountLabel(s, 323, 2096), cardCountLabel(s, 70, 1)]),
];

describe("the texts of the frame use neutral words and no brand name", () => {
  it("has no banned word, no banned phrase and no brand", () => {
    for (const t of texts()) expect(problems(t), t).toEqual([]);
  });
  it("the checker itself finds a banned word, a phrase and a brand", () => {
    expect(problems("This plan wins")).toEqual(["wins"]);
    expect(problems("a quantum computer helps")).toEqual(["quantum computer"]);
    expect(problems("a Lyft dock")).not.toEqual([]);
    expect(problems("community stations")).toEqual([]);
  });
  it("says simulation, shows no speed claim, and names no person", () => {
    expect(FOOTER_NOTE).toContain("A simulation, no quantum hardware.");
    expect(FOOTER_BRAND_TEXT).toContain("Simulated atoms help with the hard part.");
    for (const t of texts()) expect(t).not.toMatch(/quantum computer|\bfaster\b|\bspeed/i);
    expect(FOOTER_CREDIT).not.toMatch(/Aytug|Sahinkanat/i);
    expect(FOOTER_BRAND_TEXT).not.toMatch(/Aytug|Sahinkanat/i);
  });
  it("the paper link names the authors, the journal and the year of the citation", () => {
    const m = OUTSIDE_LINKS.find((l) => l.id === "method")!;
    expect(m.label).toBe("The method: qReduMIS, Schuetz et al. (Phys. Rev. Research, 2026) ↗");
  });
});
