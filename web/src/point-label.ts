// Points that have no name on the map (20 of the 323 Kadıköy cafés have none in OpenStreetMap). The
// words say so plainly and keep the id, instead of showing a bare id like "cafe191". The label is
// written for the middle of a sentence ("a café with no name on the map (cafe191)"); `atStart`
// capitalises it when it starts a sentence or a list item. Any other label is left as it is.
/** The label of a place point that has no name, e.g. "a café with no name on the map (cafe191)". */
export function unnamedLabel(noun: string, id: string): string {
  return `a ${noun} with no name on the map (${id})`;
}
const UNNAMED = /^a [^()]+ with no name on the map \(/;
/** The label for the start of a sentence or a list item. */
export function atStart(label: string): string {
  return UNNAMED.test(label) ? label.charAt(0).toUpperCase() + label.slice(1) : label;
}
