// The Map_Group tabs of the maps section (experience spec, Requirement 33.1, 33.2): the pure parts.
// Which groups are shown, which tab is selected, and what an arrow key does. The DOM is in choose.ts.

import type { HomeTab } from "../home/store";
import type { MapEntry } from "./maps";

export const GROUPS: readonly { id: HomeTab; label: string }[] = [
  { id: "places", label: "Real places" },
  { id: "rules", label: "Rules from real life" },
  { id: "own", label: "Your own" },
];

/** The groups that have at least one Released_Map, in the fixed order. A group with none is not shown. */
export function shownGroups(entries: readonly Pick<MapEntry, "group">[]): HomeTab[] {
  return GROUPS.filter((g) => entries.some((e) => e.group === g.id)).map((g) => g.id);
}

/** The stored tab when it is a shown group, else the first shown group (null when none is shown). */
export function effectiveTab(stored: HomeTab | null, shown: readonly HomeTab[]): HomeTab | null {
  return stored !== null && shown.includes(stored) ? stored : (shown[0] ?? null);
}

/** The index a key moves to in a tab bar of `n` tabs (roving tabindex), or null when the key is not a tab key. */
export function tabKeyTarget(key: string, index: number, n: number): number | null {
  if (n <= 0) return null;
  switch (key) {
    case "ArrowRight":
    case "ArrowDown":
      return (index + 1) % n;
    case "ArrowLeft":
    case "ArrowUp":
      return (index - 1 + n) % n;
    case "Home":
      return 0;
    case "End":
      return n - 1;
    default:
      return null;
  }
}
