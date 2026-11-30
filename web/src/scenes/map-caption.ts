// The Map_Caption (experience spec, Requirement 35.2): the Glass caption of the Map_Opening.
// Made from the map data shown, never typed in. Pure.

import type { MapSlug } from "./router";

/** The numbers of the map as drawn: its Points, its edges and its distance rule in metres. */
export interface CaptionData {
  points: number;
  edges: number;
  r: number;
  /** What the Points are on a place map ("cafés", "bus stops", "stations"). */
  noun: string;
}

/** Thousands separators with a comma, whatever the visitor's language ("2,096"). */
export function formatCount(n: number): string {
  return n.toLocaleString("en-US", { maximumFractionDigits: 6 });
}

/**
 * "Kadıköy · 323 cafés · 2,096 pairs within a 150 m walk". The wifi hall has no r in its caption
 * (its rule is "too close to share a channel"). `walking` is the distance chip of a place map.
 */
export function mapCaption(entry: { slug: MapSlug; shortName: string }, chips: { walking: boolean }, data: CaptionData): string {
  const n = formatCount(data.points);
  const e = formatCount(data.edges);
  const r = formatCount(data.r);
  if (entry.slug === "hall") return `${entry.shortName} · ${n} access points · ${e} pairs too close to share a channel`;
  if (entry.slug === "your-map" || entry.slug === "today") return `${entry.shortName} · ${n} points · ${e} pairs closer than ${r} m`;
  // Billboards: its pairs follow the law along the carriageway (500 feet), not a distance r or a walk.
  if (entry.slug === "billboards") return `${entry.shortName} · ${n} ${data.noun} · ${e} pairs closer than 500 feet along the road`;
  return chips.walking
    ? `${entry.shortName} · ${n} ${data.noun} · ${e} pairs within a ${r} m walk`
    : `${entry.shortName} · ${n} ${data.noun} · ${e} pairs closer than ${r} m`;
}
