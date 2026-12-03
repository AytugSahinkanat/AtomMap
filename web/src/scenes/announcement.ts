// The announcement bar above the Top_Bar (look spec, Requirement 2.4 and 2.5): on the Content_Pages only, and
// only while both Rule_Maps are listed (the rule of their cards: RULE_MAPS on and a passing Rule_Map_Check).
// The count word is computed from the list of rule maps, never typed.
import { RULE_PLACES } from "../settings";
import { mapDisplayName } from "../data/measured-summary";
import type { MapSlug } from "./router";

/** The rule maps the bar speaks of. */
export const RULE_SLUGS: readonly MapSlug[] = ["park-trees", "billboards"];
const WORDS = ["Zero", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"];
export function numberWord(n: number): string {
  return WORDS[n] ?? String(n);
}

export const NEW_CHIP = "NEW";
export const MAPS_HREF = "#/maps";
export const ANNOUNCE_LINK = "Open the maps →";
/** The maps' own names, lower case ("park trees"): the fixture name of each slug, in words. */
export function ruleMapNames(slugs: readonly MapSlug[] = RULE_SLUGS): string[] {
  return slugs.map((s) => {
    const p = RULE_PLACES.find((r) => r.slug === s);
    if (!p) throw new Error(`no rule map ${s}`);
    return mapDisplayName(p.name).toLowerCase();
  });
}
/** "a", "a and b", "a, b and c". */
export function joinNames(names: readonly string[]): string {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}
/** The long text, for wide screens. */
export function announcementText(n: number = RULE_SLUGS.length): string {
  return `${numberWord(n)} maps whose spacing follows a law or published guidelines: ${joinNames(ruleMapNames())}`;
}
/** The short text, for phones (640 px or less). */
export function announcementShort(n: number = RULE_SLUGS.length): string {
  return `${numberWord(n)} new rule maps`;
}

/** True when every rule map is listed. */
export function announcementShown(isListed: (slug: MapSlug) => boolean): boolean {
  return RULE_SLUGS.every((s) => isListed(s));
}

export interface Announcement {
  el: HTMLElement;
  /** Show it on a Content_Page (when the maps are listed), hide it elsewhere. */
  setShown(on: boolean): void;
}

export function createAnnouncement(opts: { isListed: (slug: MapSlug) => boolean }): Announcement {
  const el = document.createElement("div");
  el.className = "announce";
  el.hidden = true;
  const chip = document.createElement("span");
  chip.className = "announce-chip";
  chip.textContent = NEW_CHIP;
  const long = document.createElement("span");
  long.className = "announce-text announce-long";
  long.textContent = announcementText();
  const short = document.createElement("span");
  short.className = "announce-text announce-short";
  short.textContent = announcementShort();
  const link = document.createElement("a");
  link.className = "announce-link";
  link.href = MAPS_HREF;
  link.textContent = ANNOUNCE_LINK;
  el.append(chip, long, short, link);
  return {
    el,
    setShown(on) {
      el.hidden = !(on && announcementShown(opts.isListed));
    },
  };
}
