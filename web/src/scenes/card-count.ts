// The count label on a map card's preview (look spec, Requirement 6.2): "323 cafés · 2,096 pairs".
// Both numbers come from the map the card loaded (its points and its edges), with a thousands separator.
import { placeOf } from "../settings";
import type { MapSlug } from "./router";

/** What the points of a map are called. Places and rule maps come from settings.ts; the three own maps are here. */
const OWN_NOUNS: Partial<Record<MapSlug, string>> = {
  hall: "access points",
  "your-map": "points",
  today: "points",
};
const SINGULAR: Record<string, string> = {
  "access points": "access point",
  cafés: "café",
  "bus stops": "bus stop",
  stations: "station",
  "planting spots": "planting spot",
  "billboard sites": "billboard site",
  points: "point",
};
const SLUG_NAME: Partial<Record<MapSlug, string>> = {
  kadikoy: "kadikoy",
  "sf-bus": "sf_bus_stops",
  "nyc-bike": "nyc_bike_share",
  "park-trees": "park_trees",
  billboards: "billboards",
};

export function nounOf(slug: MapSlug): string {
  const own = OWN_NOUNS[slug];
  if (own) return own;
  const name = SLUG_NAME[slug];
  return (name && placeOf(name)?.noun) || "points";
}
const num = (n: number): string => n.toLocaleString("en-US");

export function cardCountLabel(slug: MapSlug, points: number, pairs: number): string {
  const noun = nounOf(slug);
  const nounText = points === 1 ? (SINGULAR[noun] ?? noun) : noun;
  return `${num(points)} ${nounText} · ${num(pairs)} ${pairs === 1 ? "pair" : "pairs"}`;
}
