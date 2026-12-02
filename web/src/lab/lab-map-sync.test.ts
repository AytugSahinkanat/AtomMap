// The lab's map details are set from the loaded map, not before (lab entrance fix, round 2).
import { describe, expect, it } from "vitest";
import { createLabMapSync, type LabMapDetails } from "./lab-map-sync";
import { BILLBOARDS_R_NOTE } from "./lab-model";

/** A fake map screen: data null until `load`, details read from it at call time, like map.ts does. */
function make(kind: "billboards" | "kadikoy", over: { inLab?: boolean; mayChangeR?: boolean } = {}) {
  let data: object | null = null;
  const log: string[] = [];
  let shown: LabMapDetails | null = null;
  let rField: number | null = null;
  const sync = createLabMapSync({
    data: () => data,
    details: () =>
      kind === "billboards"
        ? { title: "Billboards", r: data ? 152.4 : 150, readOnly: true, ...(data ? { note: BILLBOARDS_R_NOTE } : {}) }
        : { title: "Kadıköy", r: 150, readOnly: true },
    setMap: (d) => {
      shown = d;
      log.push(`setMap(${d.r},${d.note ? "note" : "walking"})`);
    },
    setR: (r) => {
      rField = r;
      log.push(`setR(${r})`);
    },
    inLab: () => over.inLab ?? true,
    mayChangeR: () => over.mayChangeR ?? true,
  });
  return { sync, log, load: () => { data = {}; }, shown: () => shown, rField: () => rField };
}

describe("createLabMapSync", () => {
  it("lab opened before the data: the details are set again from the loaded map", () => {
    const m = make("billboards");
    m.sync.enter(); // covered step: the fixture is still null
    expect(m.shown()?.note).toBeUndefined();
    m.load();
    m.sync.changed(); // the data arrives
    expect(m.shown()?.note).toBe(BILLBOARDS_R_NOTE);
    expect(m.shown()?.readOnly).toBe(true);
    expect(m.rField()).toBe(152.4);
    expect(m.log).toEqual(["setMap(150,walking)", "setMap(152.4,note)", "setR(152.4)"]);
  });
  it("data already there when the lab opens: set once, nothing more on later changes", () => {
    const m = make("billboards");
    m.load();
    m.sync.enter();
    m.sync.changed();
    m.sync.changed();
    expect(m.log).toEqual(["setMap(152.4,note)"]);
  });
  it("acts once per data, so progress ticks never overwrite what the user typed", () => {
    const m = make("kadikoy");
    m.sync.enter();
    m.load();
    m.sync.changed();
    m.sync.changed();
    expect(m.log.filter((l) => l.startsWith("setR"))).toHaveLength(1);
  });
  it("does nothing while the data has not arrived or outside the lab", () => {
    const a = make("kadikoy");
    a.sync.enter();
    a.sync.changed();
    expect(a.log).toEqual(["setMap(150,walking)"]);
    const b = make("kadikoy", { inLab: false });
    b.sync.enter();
    b.load();
    b.sync.changed();
    expect(b.log).toEqual(["setMap(150,walking)"]);
  });
  it("leaves the r field alone when a run on screen owns it", () => {
    const m = make("billboards", { mayChangeR: false });
    m.sync.enter();
    m.load();
    m.sync.changed();
    expect(m.log).toEqual(["setMap(150,walking)", "setMap(152.4,note)"]);
  });
});
