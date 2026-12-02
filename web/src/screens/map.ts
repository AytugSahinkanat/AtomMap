// The shared map of Scenes 2 to 4 (experience spec): Map_Scene, Run_Scene and Results_Scene.
// One map element (canvases, accessible Point list) is made once and stays; the scenes only
// change what sits next to it: the side panel on the Map_Scene, the run bar and the Scoreboard
// on the Run_Scene, and the Tutor, the Scoreboard and the legend on the Results_Scene.
// It draws with the static, dynamic and a11y layers and sends the run request to the worker.
// It holds no MIS logic.

import { loadHero, loadPlace, loadWalls, type HeroFixture, type PlaceFixture } from "../data/fixtures";
import { buildStraightEdges } from "../edges/straight";
import type { Wall } from "../edges/walls";
import { nearestPoint } from "../render/hit";
import { createA11y, type A11yLayer } from "../render/a11y";
import { DynamicLayer } from "../render/dynamic-layer";
import { StaticLayer, toScreenX, toScreenY, toWorldX, toWorldY, type StaticScene } from "../render/static-layer";
import {
  DEFAULT_SEED,
  MAX_TEXT_BYTES,
  ALL_PLACES,
  PLACES,
  RULE_PLACES,
  placeOf,
  POINT_LIMIT,
  PLACE_R_M,
  RANDOM_BATCH,
  YOUR_MAP_AREA_M,
  YOUR_R_DEFAULT,
  YOUR_R_MAX,
  YOUR_R_MIN,
  placeTitle,
  type PlaceName,
} from "../settings";
import { detectKind, parseMapText, tooLargeReason } from "../data/custom-map";
import {
  addRandom,
  clearMap,
  clickAt,
  parseR,
  randomFor,
  replaceMap,
  R_MESSAGE,
  startingRing,
  type EditResult,
  type EditorState,
} from "../your-map/editor";
import { yourMapLabel } from "../your-map/label";
import { atomsNotNeeded, atomsNotNeededNote, fixtureMatches, mapCheck, ruleAnswerNote, type NotNeededReason } from "../data/map-checks";
import { buildAnswer, whichLine, type Answer, type AnswerInput, type MapWords } from "../answer";
import { createAnswerBox } from "./answer-box";
import { createGestures } from "../render/gestures";
import { BUTTON_FACTOR, FIT, MAX_K, panBy, sameZoom, zoomAt, zoomBetween, type Zoom } from "../render/zoom";
/** The buttons' zoom takes this long (no animation with reduced motion). */
const ZOOM_MS = 200;
/** Wheel: zoom factor exp(-deltaY * rate), about 1.16x per notch of 100 px. */
const WHEEL_RATE = 0.0015;
import { createLabView, type ShownRun } from "../lab/lab-view";
import { createLabMapSync } from "../lab/lab-map-sync";
import { BILLBOARDS_R_NOTE, labFirstLine, labLabel, SHOTS_DEFAULT, TOP_DEFAULT_PERCENT, type LabRun } from "../lab/lab-model";
import { icon as labIcon } from "../lab/icons";
import { historyRow, type HistoryRow } from "../lab/history";
import { downloadText, slugify } from "../export";
import { handPickReadout, handPickStats, youLine, type HandPickStats } from "../hand-pick";
import { randomRunNumber } from "../run-number";
import { recordToday, todayKey, todayMap, todaySeed, todayText } from "../daily/today";
import { state, subscribe, update } from "../state";
import { buildRequest, DEFAULT_PLACE, placeView, type MapChoice } from "./map-request";
import { buffer, doneCompetitors } from "../client";
import { focusInside } from "../focus";
import { createRunView, type RunView } from "./run";
import { createScoreboard } from "./scoreboard";
import { renderLegend } from "./legend";
import { deriveFacts, type TutorEvent } from "../tutor/facts";
import { buildIdle } from "../tutor/sentences";
import { createStrip } from "../tutor/strip";
import { downloadCsv, downloadGeoJson, type ExportInput } from "../export";
import { CARD_LABELS, type EngineName } from "../scoreboard-model";
import { stageSentence } from "./loading";
import { MAPS, getChips, mapEntry, setChips, setYourPointsSource } from "../scenes/maps";
import { createMapSwitcher } from "../scenes/map-switcher";
import type { MapSlug } from "../scenes/router";
import { atStart, unnamedLabel } from "../point-label";
import type { OpenSource } from "../scenes/map-switcher";
import { mapCaption } from "../scenes/map-caption";
import {
  backgroundFull,
  backgroundRadius,
  createSkipMachine,
  edgeAlpha,
  fillFrame,
  makeFrame,
  makePlan,
  openingDone,
  recordsFrames,
  shouldPlayOpening,
  type OpeningFrame,
  type OpeningPlan,
} from "../render/opening";

/** The scenes this map belongs to. */
export type FlowScene = "map" | "run" | "results" | "lab";

export const HOW_TO_READ = [
  "A dot is a place you could pick.",
  "A line means the two are too close, so only one of the two can be picked.",
  "Run it and watch the atoms.",
] as const;

/** Shown while the simulator loads (experience spec, Requirement 23.3). */
export const LOADING_HINT = "Try it by hand while the simulator gets ready.";
export const READY_ANNOUNCEMENT = "The simulator is ready.";

const SVG_NS = "http://www.w3.org/2000/svg";

/** Small line icons for the How_To_Read items, drawn in the palette (inline SVG). */
function howToIcon(kind: 0 | 1 | 2): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", "22");
  svg.setAttribute("height", "22");
  svg.setAttribute("aria-hidden", "true");
  svg.classList.add("how-icon");
  const add = (tag: string, attrs: Record<string, string>) => {
    const n = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    svg.append(n);
  };
  if (kind === 0) {
    add("circle", { cx: "12", cy: "12", r: "4.5", fill: "#8f8cb8" });
  } else if (kind === 1) {
    add("line", { x1: "6", y1: "15", x2: "18", y2: "9", stroke: "#8f8cb8", "stroke-width": "1.5" });
    add("circle", { cx: "6", cy: "15", r: "3.2", fill: "#8f8cb8" });
    add("circle", { cx: "18", cy: "9", r: "3.2", fill: "none", stroke: "#8f8cb8", "stroke-width": "1.5" });
  } else {
    add("circle", { cx: "12", cy: "12", r: "3", fill: "#5dcaa5" });
    add("ellipse", { cx: "12", cy: "12", rx: "9", ry: "3.6", fill: "none", stroke: "#5dcaa5", "stroke-width": "1.2" });
    add("ellipse", { cx: "12", cy: "12", rx: "9", ry: "3.6", fill: "none", stroke: "#7f77dd", "stroke-width": "1.2", transform: "rotate(60 12 12)" });
  }
  return svg;
}

/** Park_Trees fits its view to the park's outline, so the whole park shows. Other maps fit their Points. */
function ruleBounds(f: PlaceFixture): { minX: number; minY: number; maxX: number; maxY: number } | undefined {
  if (f.rule?.kind !== "park") return undefined;
  const rings = f.rule.backdrop.outline ?? [];
  const xs = [...rings.flatMap((ring) => ring.map((c) => c[0])), ...f.points.map((p) => p.x)];
  const ys = [...rings.flatMap((ring) => ring.map((c) => c[1])), ...f.points.map((p) => p.y)];
  if (xs.length === 0) return undefined;
  return { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) };
}

interface PlaceSelector {
  /** The picker (radios only), for the toolbar. */
  el: HTMLElement;
  /** Status, error and attribution lines, shown under the toolbar. */
  info: HTMLElement;
  select(name: PlaceName): Promise<void>;
}

function createPlaceSelector(): PlaceSelector {
  const fieldset = document.createElement("fieldset");
  fieldset.className = "place-selector";
  const legend = document.createElement("legend");
  legend.textContent = "Place";
  fieldset.append(legend);
  const info = document.createElement("div");
  info.className = "place-info";

  const status = document.createElement("p");
  status.className = "muted place-status";
  status.setAttribute("role", "status");

  const error = document.createElement("p");
  error.className = "error place-error";
  error.setAttribute("role", "alert");
  error.hidden = true;

  // One place only: show its name as text, no selector. The fieldset legend stays as the label.
  const placeText = document.createElement("span");
  placeText.className = "place-option";
  placeText.textContent = PLACES[0].label; // the loaded place's name, set in render()
  fieldset.append(placeText);
  // Attribution, cafe count and fetch date of the loaded place (Task 6.7).
  const attribution = document.createElement("p");
  attribution.className = "muted place-attribution";
  attribution.hidden = true;
  const copyright = document.createElement("span");
  const licenceLink = document.createElement("a");
  licenceLink.rel = "noopener noreferrer";
  licenceLink.target = "_blank";
  const countText = document.createElement("span");
  const dateText = document.createElement("span");
  attribution.append(copyright, " (", licenceLink, "). ", countText, ". ", dateText, ".");
  // The US maps: the story line of the fixture (Requirement 3.5).
  const story = document.createElement("p");
  story.className = "place-story";
  story.hidden = true;
  // The note of Requirement 13.4, from the committed Map_Check only.
  const note = document.createElement("p");
  note.className = "place-note";
  note.hidden = true;

  info.append(story, note, status, error, attribution);

  function renderAttribution(): void {
    const f = state.placeFixture;
    if (f === null) {
      attribution.hidden = true;
      return;
    }
    copyright.textContent = "© OpenStreetMap contributors";
    licenceLink.textContent = f.source.licence;
    licenceLink.href = /^https?:\/\//i.test(f.source.licence_url) ? f.source.licence_url : "";
    countText.textContent = `${f.counts.points} ${placeOf(f.name)?.noun ?? "points"}`;
    dateText.textContent = `Fetched ${f.source.fetched_at}`;
    attribution.hidden = false;
  }

  function render(): void {
    renderAttribution();
    const f = state.placeFixture;
    placeText.textContent = placeTitle(f?.name ?? state.placeName ?? PLACES[0].name);
    story.textContent = f?.story ?? "";
    story.hidden = !f?.story;
    const reason: NotNeededReason | null =
      f?.name === "sf_bus_stops" ? "stops"
        : f?.name === "nyc_bike_share" ? "stations"
          : f?.name === "billboards" ? "billboards"
            : f?.name === "park_trees" ? "park"
              : null;
    const showNote = f !== null && reason !== null && atomsNotNeeded(mapCheck(f.name));
    note.textContent = showNote && reason ? atomsNotNeededNote(reason) : "";
    note.hidden = !showNote;
    status.textContent = state.placeLoading ? "Loading the map…" : "";
    error.hidden = state.placeError === null;
    error.textContent = state.placeError ?? "";
  }

  async function select(name: PlaceName): Promise<void> {
    // Clear the previous result and show the loading state. Both places stay selectable.
    update({
      placeName: name,
      placeFixture: null,
      placeLoading: true,
      placeError: null,
      result: null,
    });
    render();
    try {
      const fixture = await loadPlace(name);
      if (state.placeName !== name) return; // a newer choice won
      // A US map runs only on the data its Map_Check was made with (Requirements 13.5, 13.6).
      if (name !== "kadikoy" && !fixtureMatches(mapCheck(name), fixture)) {
        update({ placeLoading: false, placeError: "This map's check is for another version of its data, so the map is not offered." });
        render();
        return;
      }
      update({ placeFixture: fixture, placeLoading: false });
    } catch (e) {
      if (state.placeName !== name) return;
      update({
        placeLoading: false,
        placeError: e instanceof Error ? e.message : String(e),
      });
    }
    render();
  }

  render();
  return { el: fieldset, info, select };
}

export interface MapScreenDeps {
  /** Send a run request to the worker. */
  start(payload: StartPayload): void;
  /** The Run_Screen finished with a result (state transition to the scoreboard). */
  onFinished(result: unknown): void;
  /** Stop the run in the worker (the back button during a run). The worker is replaced by a new one. */
  cancel?(): void;
  /** True while a scene transition runs: a Map_Switcher link is then ignored. */
  locked?(): boolean;
  /** Called right before the scene changes, while the old parts are still on screen. */
  sceneWillChange?(from: FlowScene, to: FlowScene): void;
  /** Called right after the scene changed. */
  sceneDidChange?(to: FlowScene): void;
  /** "Open the lab" was pressed (main.ts routes to the lab). */
  /** A Lab_Run finished with the values of an experiment card unchanged (Home_Store). */
  onExperiment?(id: string): void;
  openLab?(): void;
  /** "Leave the lab" or Escape (main.ts routes back). */
  leaveLab?(): void;
}

export interface MapScreen {
  el: HTMLElement;
  /** Run_Screen controller. main.ts forwards worker events to it. */
  run: RunView;
  /** Back to the map controls after a run (error or scoreboard back button). */
  showMap(): void;
  /** One Competitor finished (client `onCompetitorDone`). Fills in its card. */
  competitorDone(competitor: string): void;
  /** Show this map on the Map_Scene, with its chips from the Choose_Scene. No transition of its own. */
  select(slug: MapSlug): void;
  /** The map shown now. */
  readonly slug: MapSlug;
  /** The scene shown now. */
  readonly scene: FlowScene;
  /** The back button during a run: drop the run and show the Map_Scene. */
  stopRun(): void;
  /** The heading of the scene shown now (focus goes there when a scene opens). */
  heading(): HTMLElement;
  /** The parts of a scene that come in (and go out) when the scene changes. The map stays. */
  parts(scene: FlowScene): HTMLElement[];
  /** The map box, the target of the container transform. */
  readonly mapBox: HTMLElement;
  /**
   * The map `slug` is open and its transition has ended: play the Map_Opening when it is the first
   * time in this visit and the map came from a card or the Map_Switcher (Requirement 35.4).
   */
  playOpening(slug: MapSlug, source: OpenSource): void;
  /** Lay the map out again (after it was put into the page). */
  relayout(): void;
  /** Open the lab over the scene on screen (no transition of its own). */
  enterLab(): void;
  /** Leave the lab; returns the scene it went to. */
  exitLab(to?: "map"): "results" | "map";
  /** The Results_Scene's "Open the lab" button (focused when the lab closes). */
  readonly openLabButton: HTMLElement;
}

type Mode = "channel_plan" | "place" | "your_map" | "daily";

/** The Engine, the Scoreboard, the legend and the Tutor know two modes. Your map and the Daily_Map run as Place. */
function engineModeOf(m: Mode): "channel_plan" | "place" {
  return m === "channel_plan" ? "channel_plan" : "place";
}

export const YOUR_MAP_HINT = "Click to add or remove points.";
export const YOUR_PICK_HINT = "Click a point to pick or unpick it.";

function radioGroup(
  legendText: string,
  name: string,
  options: readonly { value: string; label: string }[],
  initial: string,
  onChange: (value: string) => void,
): { el: HTMLFieldSetElement; setValue(v: string): void } {
  const fieldset = document.createElement("fieldset");
  fieldset.className = "place-selector";
  const legend = document.createElement("legend");
  legend.textContent = legendText;
  fieldset.append(legend);
  const inputs: HTMLInputElement[] = [];
  for (const o of options) {
    const label = document.createElement("label");
    label.className = "place-option";
    const input = document.createElement("input");
    input.type = "radio";
    input.name = name;
    input.value = o.value;
    input.checked = o.value === initial;
    input.addEventListener("change", () => {
      if (input.checked) onChange(o.value);
    });
    inputs.push(input);
    label.append(input, " ", o.label);
    fieldset.append(label);
  }
  return {
    el: fieldset,
    setValue(v) {
      for (const i of inputs) i.checked = i.value === v;
    },
  };
}

export function createMapScreen(deps: MapScreenDeps): MapScreen {
  let running = false;
  const el = document.createElement("main");
  el.className = "screen map scene mapflow";
  /** The scene shown now. */
  let sceneNow: FlowScene = "map";
  let currentSlug: MapSlug = "hall";
  // The heading of the Run_Scene and the Results_Scene. The Map_Scene has its own, in the side panel.
  const flowHeading = document.createElement("h1");
  flowHeading.className = "visually-hidden";
  flowHeading.tabIndex = -1;
  // On the Results_Scene its text is the Map_Switcher button; on the Run_Scene and in the Lab plain text.
  const flowSwitcher = createMapSwitcher({ heading: flowHeading, entries: () => MAPS, locked: () => deps.locked?.() ?? false });

  // ---- controls ----
  let mode: Mode = "channel_plan";
  let wallsOn = false; // off by default: the first run matches the measured hero numbers
  let walking = true;
  let placeRequested = false;

  // The distance setting of the map. The same choice as the card's chips on the Choose_Scene.
  const wallsGroup = radioGroup(
    "Walls",
    "walls",
    [
      { value: "off", label: "Walls off" },
      { value: "on", label: "Walls on" },
    ],
    "off",
    (v) => {
      wallsOn = v === "on";
      setChips("hall", { walls: wallsOn });
      onMapOrToggleChanged();
    },
  );
  const distanceGroup = radioGroup(
    "Distance",
    "distance",
    [
      { value: "walking", label: "Walking" },
      { value: "straight", label: "Straight line" },
    ],
    "walking",
    (v) => {
      walking = v === "walking";
      setChips(currentSlug, { walking });
      onMapOrToggleChanged();
    },
  );
  const placeSelector = createPlaceSelector();

  // ---- Your map: editor controls (ui requirement 8) ----
  /** The points of Your map. Made the first time it is chosen, then kept. */
  let yourState: EditorState | null = null;
  /** Bumped on every edit, so the scene key changes and the map is redrawn. */
  let yourVersion = 0;
  /** The last valid r, used for the picture and the run. */
  let yourR = YOUR_R_DEFAULT;
  let yourRInvalid = false;
  let randomPresses = 0;
  /** Message for the corner of the map (an editor refusal or the r message). */
  let yourNote: string | null = null;

  const yourGroup = document.createElement("fieldset");
  yourGroup.className = "place-selector your-group";
  yourGroup.hidden = true;
  const yourLegend = document.createElement("legend");
  yourLegend.textContent = "Your map";
  const rLabel = document.createElement("label");
  rLabel.className = "seed-label";
  rLabel.textContent = "r (metres) ";
  const rInput = document.createElement("input");
  rInput.type = "number";
  rInput.min = String(YOUR_R_MIN);
  rInput.max = String(YOUR_R_MAX);
  rInput.step = "any";
  rInput.inputMode = "decimal";
  rInput.value = String(YOUR_R_DEFAULT);
  rLabel.append(rInput);
  const clearButton = document.createElement("button");
  clearButton.type = "button";
  clearButton.textContent = "Clear";
  const randomButton = document.createElement("button");
  randomButton.type = "button";
  randomButton.textContent = "Add random points";
  yourGroup.append(yourLegend, rLabel, clearButton, randomButton);

  // ---- Hand_Pick (experience spec, Requirement 9) ----
  /** One pick per map and distance setting, kept until cleared or the page is reloaded. */
  const handPicks = new Map<string, Set<string>>();
  /** Your map: a click edits the points (false) or the Hand_Pick (true). */
  let yourPickMode = false;
  const clickGroup = radioGroup(
    "A click on a point",
    "your-click",
    [
      { value: "edit", label: "Edit points" },
      { value: "pick", label: "Pick points" },
    ],
    "edit",
    (v) => {
      yourPickMode = v === "pick";
      updateYourUi();
      refreshHand();
    },
  );
  clickGroup.el.hidden = true;
  const handBox = document.createElement("div");
  handBox.className = "hand-pick";
  const handCount = document.createElement("p");
  handCount.className = "hand-pick-count num";
  const handHint = document.createElement("p");
  handHint.className = "muted hand-pick-hint";
  handHint.setAttribute("role", "status");
  const handClear = document.createElement("button");
  handClear.type = "button";
  handClear.textContent = "Clear my picks";
  handBox.append(handCount, handClear, handHint);

  const runButton = document.createElement("button");
  runButton.type = "button";
  runButton.textContent = "Run";

  const runHint = document.createElement("span");
  runHint.className = "muted run-hint";
  runHint.textContent = "Add at least one point to run.";
  runHint.hidden = true;

  // Loading in the background (experience spec, Requirement 23): the run button waits for the
  // simulator and shows how far it is. Everything else on the scene works meanwhile.
  const loadBox = document.createElement("div");
  loadBox.className = "run-loading";
  const loadBar = document.createElement("div");
  loadBar.className = "bar run-loading-bar";
  loadBar.setAttribute("role", "progressbar");
  loadBar.setAttribute("aria-label", "Simulator loading");
  loadBar.setAttribute("aria-valuemin", "0");
  loadBar.setAttribute("aria-valuemax", "100");
  const loadFill = document.createElement("div");
  loadFill.className = "bar-fill";
  loadBar.append(loadFill);
  const loadStageLine = document.createElement("p");
  loadStageLine.className = "muted run-loading-stage";
  const loadHint = document.createElement("p");
  loadHint.className = "run-loading-hint";
  loadHint.textContent = LOADING_HINT;
  const loadErrorLine = document.createElement("p");
  loadErrorLine.className = "error run-loading-error";
  loadErrorLine.setAttribute("role", "alert");
  loadErrorLine.hidden = true;
  loadBox.append(loadBar, loadStageLine, loadHint, loadErrorLine);
  let announcedReady = false;

  const message = document.createElement("p");
  message.className = "error";
  message.setAttribute("role", "alert");
  message.hidden = true;


  // ---- map area ----
  const wrap = document.createElement("div");
  wrap.className = "map-wrap";
  const staticCanvas = document.createElement("canvas");
  const dynamicCanvas = document.createElement("canvas");
  // Corner credit for the Kadikoy map, on screen whenever that map is (idle, run, finished). Not in the canvas.
  const osmCredit = document.createElement("span");
  osmCredit.className = "map-credit";
  osmCredit.textContent = "© OpenStreetMap contributors";
  osmCredit.hidden = true;
  // Your map: the hint (or the latest editor message) in the top left corner, so it adds no height.
  const mapHint = document.createElement("span");
  mapHint.className = "map-hint";
  mapHint.setAttribute("role", "status");
  mapHint.textContent = YOUR_MAP_HINT;
  mapHint.hidden = true;
  wrap.append(staticCanvas, dynamicCanvas, osmCredit, mapHint);
  const staticLayer = new StaticLayer(staticCanvas);
  const dynamicLayer = new DynamicLayer(dynamicCanvas);
  const reducedQuery = window.matchMedia?.("(prefers-reduced-motion: reduce)");
  dynamicLayer.setReducedMotion(reducedQuery?.matches ?? false);

  let indexById = new Map<string, number>();
  /** Screen positions (x,y pairs, CSS px, canvas space) of the Points, for the hit test. */
  let pointXY: number[] = [];
  const a11y: A11yLayer = createA11y(wrap, {
    onActivate: (id) => {
      // Enter or Space on the Map_Scene: pick or unpick (Requirement 9.1).
      if (handOpen()) {
        toggleHand(id);
        return;
      }
      // Why this point: only after a finished run (the strip ignores it for non-Hybrid plans).
      if (finishedShown) {
        strip.showWhy(id);
        answerWhich(id);
      }
    },
    onFocusChange: (id) => {
      dynamicLayer.setFocus(id === null ? -1 : (indexById.get(id) ?? -1));
      dynamicLayer.draw();
    },
  });

  // Tutor strip: its first line is the label (before a run) or the finished line (after a run).
  const strip = createStrip({
    onRing: (ids) => {
      currentRingIds = ids;
      applyRing();
      dynamicLayer.draw();
    },
  });
  /** Ids the strip wants ringed now. layout() re-applies them, because setPoints clears the ring. */
  let currentRingIds: string[] = [];
  function applyRing(): void {
    const idx: number[] = [];
    for (const id of currentRingIds) {
      const i = indexById.get(id);
      if (i !== undefined) idx.push(i);
    }
    dynamicLayer.setRing(idx);
  }
  let labelText = "";
  let finishedShown = false;
  /** The plan on the map after a finished run, and the result it is drawn from. */
  let selectedPlan: EngineName = "Hybrid";
  let finishedResult: unknown = null;

  // Why this point: click or tap on a Point after a finished run. A click on
  // no Point leaves the answer. leaveWhy does nothing when no answer is shown.
  function handleTap(px: number, py: number): void {
    // Your map, in the editor state: a click on a Point removes it, a click on an empty spot adds one.
    // The Hand_Pick: a click on a Point picks or unpicks it (Requirement 9.1).
    if (handOpen()) {
      const hit = nearestPoint(pointXY, px, py, 12);
      const hitId = hit >= 0 ? scene?.points[hit]?.id : undefined;
      if (hitId !== undefined) toggleHand(hitId);
      return;
    }
    if (mode === "your_map" && editorOpen()) {
      if (yourState === null || scene === null) return;
      const hit = nearestPoint(pointXY, px, py, 12);
      const hitId = hit >= 0 ? (scene.points[hit]?.id ?? null) : null;
      const view = staticLayer.view;
      applyEdit(clickAt(yourState, toWorldX(view, px), toWorldY(view, py), hitId, POINT_LIMIT));
      return;
    }
    if (!finishedShown) return;
    const i = nearestPoint(pointXY, px, py, 12);
    if (i < 0) {
      strip.leaveWhy();
      answerWhich(null);
      return;
    }
    const id = scene?.points[i]?.id;
    if (id !== undefined) {
      strip.showWhy(id);
      answerWhich(id);
    }
  }

  // ---- map zoom (experience spec, Requirement 25) ----
  // A press acts on release (a short press is a tap, a longer move pans); the wheel and a pinch zoom.
  const gestures = createGestures();
  /** The flow scene the zoom belongs to: a new scene goes back to the fit view. */
  let zoomScene: FlowScene | null = null;
  let zoomAnim = 0;
  const zoomBar = document.createElement("div");
  zoomBar.className = "map-zoom";
  zoomBar.setAttribute("role", "group");
  zoomBar.setAttribute("aria-label", "Map zoom");
  const zoomButton = (text: string, label: string, onClick: () => void): HTMLButtonElement => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = text;
    b.setAttribute("aria-label", label);
    b.addEventListener("click", onClick);
    zoomBar.append(b);
    return b;
  };
  const zoomInBtn = zoomButton("+", "Zoom in", () => zoomByButton(BUTTON_FACTOR));
  const zoomOutBtn = zoomButton("\u2212", "Zoom out", () => zoomByButton(1 / BUTTON_FACTOR));
  const zoomFitBtn = zoomButton("Fit", "Fit the whole map", () => animateZoom(() => FIT));
  wrap.append(zoomBar);

  /** Move every Point of the map to its place in the view now. Per-Point state stays. */
  function placePoints(): void {
    if (scene === null) return;
    const view = staticLayer.view;
    const xy: number[] = [];
    const screen = scene.points.map((p) => {
      const sx = toScreenX(view, p.x);
      const sy = toScreenY(view, p.y);
      xy.push(sx, sy);
      return { id: p.id, x: sx, y: sy };
    });
    pointXY = xy;
    dynamicLayer.movePoints(xy);
    a11y.setPositions(screen);
  }
  /** The buttons, the cursor and touch-action follow the zoom. */
  function syncZoomUi(): void {
    const k = staticLayer.zoom.k;
    zoomInBtn.disabled = k >= MAX_K;
    zoomOutBtn.disabled = k <= 1;
    zoomFitBtn.disabled = k <= 1;
    // At 1x one finger scrolls the page; zoomed in it pans the map.
    wrap.classList.toggle("is-zoomed", k > 1);
  }
  function applyZoom(z: Zoom): void {
    if (!staticLayer.setZoom(z)) return;
    placePoints();
    dynamicLayer.draw(true);
    syncZoomUi();
  }
  function stopZoomAnim(): void {
    if (zoomAnim) cancelAnimationFrame(zoomAnim);
    zoomAnim = 0;
  }
  /** Animate to a target zoom (200 ms ease-out), or jump with reduced motion (Requirement 25.8). */
  function animateZoom(target: (from: Zoom) => Zoom, step?: (from: Zoom, t: number) => Zoom): void {
    stopZoomAnim();
    const from = staticLayer.zoom;
    const to = target(from);
    const { w, h } = staticLayer.size;
    if (reducedQuery?.matches) {
      applyZoom(to);
      return;
    }
    const t0 = performance.now();
    const frame = (now: number) => {
      const t = Math.min(1, (now - t0) / ZOOM_MS);
      applyZoom(t >= 1 ? to : step ? step(from, t) : zoomBetween(from, to, t, w, h));
      zoomAnim = t < 1 ? requestAnimationFrame(frame) : 0;
    };
    zoomAnim = requestAnimationFrame(frame);
  }
  /** "+" and "−": around the centre of the map, so the centre stays still. */
  function zoomByButton(factor: number): void {
    const { w, h } = staticLayer.size;
    const at = (z: Zoom, f: number) => zoomAt(z, f, w / 2, h / 2, w, h);
    animateZoom((z) => at(z, factor), (z, t) => at(z, Math.pow(factor, 1 - Math.pow(1 - t, 3))));
  }
  /** Back to the fit view at once (a new Scene; Requirement 25.5). */
  function resetZoom(): void {
    stopZoomAnim();
    applyZoom(FIT);
    syncZoomUi();
  }
  const canvasXY = (e: PointerEvent | WheelEvent): [number, number] => {
    const box = dynamicCanvas.getBoundingClientRect();
    return [e.clientX - box.left, e.clientY - box.top];
  };
  dynamicCanvas.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    stopZoomAnim();
    const [x, y] = canvasXY(e);
    gestures.down(e.pointerId, x, y, staticLayer.zoom.k > 1);
    // Zoomed in, the map keeps the pointer for the pan. At 1x a touch stays free to scroll the page.
    if (e.pointerType !== "touch" || staticLayer.zoom.k > 1) dynamicCanvas.setPointerCapture?.(e.pointerId);
  });
  dynamicCanvas.addEventListener("pointermove", (e) => {
    const [x, y] = canvasXY(e);
    const a = gestures.move(e.pointerId, x, y);
    const { w, h } = staticLayer.size;
    if (a.kind === "pan") applyZoom(panBy(staticLayer.zoom, a.dx, a.dy, w, h));
    else if (a.kind === "pinch") applyZoom(panBy(zoomAt(staticLayer.zoom, a.factor, a.x, a.y, w, h), a.dx, a.dy, w, h));
    wrap.classList.toggle("is-panning", gestures.active);
  });
  dynamicCanvas.addEventListener("pointerup", (e) => {
    const [x, y] = canvasXY(e);
    const a = gestures.up(e.pointerId, x, y);
    wrap.classList.toggle("is-panning", gestures.active);
    if (a.kind === "tap") handleTap(a.x, a.y);
  });
  for (const type of ["pointercancel", "lostpointercapture"] as const) {
    dynamicCanvas.addEventListener(type, (e) => {
      gestures.cancel(e.pointerId);
      wrap.classList.toggle("is-panning", gestures.active);
    });
  }
  dynamicCanvas.addEventListener(
    "wheel",
    (e) => {
      const { w, h } = staticLayer.size;
      const [x, y] = canvasXY(e);
      const lines = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? h : 1;
      const next = zoomAt(staticLayer.zoom, Math.exp(-e.deltaY * lines * WHEEL_RATE), x, y, w, h);
      // Zooming out at 1x (or in at 8x) changes nothing: then the page scrolls as before.
      if (sameZoom(next, staticLayer.zoom)) return;
      e.preventDefault();
      stopZoomAnim();
      applyZoom(next);
    },
    { passive: false },
  );  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && el.isConnected && sceneNow === "lab") {
      // Escape leaves the lab (Requirement 15.5), unless it only closes an open list or a which line.
      e.preventDefault();
      deps.leaveLab?.();
      return;
    }
    if (e.key !== "Escape" || !el.isConnected || !finishedShown) return;
    strip.leaveWhy();
    answerWhich(null);
  });
  /** Request edges of the run on screen, for the Facts. */
  let runEdges: [string, string][] = [];

  // The Map_Scene shows no Tutor paragraph (experience spec, Requirement 3.3): the map's label
  // sits in the side panel, and the Tutor appears on the Results_Scene.
  function refreshIdle(): void {
    if (running || finishedShown) return;
    strip.hide();
    layout();
  }
  function setLabel(text: string): void {
    labelText = text;
    labelLine.textContent = text;
    refreshIdle();
  }

  // ---- side panel of the Map_Scene ----
  const side = document.createElement("aside");
  side.className = "map-side";
  side.setAttribute("aria-label", "Map settings and run");
  const sideTitle = document.createElement("h1");
  sideTitle.className = "map-side-title";
  sideTitle.tabIndex = -1;
  const sideSwitcher = createMapSwitcher({ heading: sideTitle, entries: () => MAPS, locked: () => deps.locked?.() ?? false });
  sideSwitcher.setEnabled(true);
  const labelLine = document.createElement("p");
  labelLine.className = "map-label";
  const chipRow = document.createElement("div");
  chipRow.className = "map-side-chips";
  chipRow.append(wallsGroup.el, distanceGroup.el, yourGroup, clickGroup.el);
  const howTo = document.createElement("ul");
  howTo.className = "how-to";
  howTo.setAttribute("aria-label", "How to read the map");
  HOW_TO_READ.forEach((text, i) => {
    const li = document.createElement("li");
    const span = document.createElement("span");
    span.textContent = text;
    li.append(howToIcon(i as 0 | 1 | 2), span);
    howTo.append(li);
  });
  const runRow = document.createElement("div");
  runRow.className = "run-row";
  runRow.append(runButton, runHint);
  side.append(sideTitle, labelLine, chipRow, placeSelector.info, howTo, handBox, runRow, loadBox);

  const noData = document.createElement("p");
  noData.className = "error no-data";
  noData.setAttribute("role", "status");
  noData.hidden = true;

  // Scoreboard panel next to the map. It opens when a run starts and fills in
  // card by card. Its seed input and run-again button work only after the run.
  const scoreboard = createScoreboard({
    // The same map and settings: a Lab_Run is repeated with its lab settings, and stays labelled.
    onRepeat: () => startRun(runSeed, runLab ?? undefined),
    onRunAgain: () => startRun(newRunNumber(), runLab ?? undefined),
    onBack: () => showMap(true),
    announce: (m) => a11y.announce(m),
    onSelectPlan: (plan) => showPlan(plan),
    onExport: (kind, plan) => exportPlan(kind, plan),
  });

  /** The map's name in file names. */
  function exportMapName(): string {
    return mode === "your_map" ? "your-map"
      : mode === "daily" ? `today-${todayKey()}`
        : mode === "place" ? (placeOf(state.placeName ?? DEFAULT_PLACE)?.slug ?? DEFAULT_PLACE) : "hero";
  }

  /** Download the plan selected now. Returns a plain message instead of throwing. */
  function exportPlan(kind: "csv" | "geojson", plan: EngineName): string | null {
    if (!finishedShown || finishedResult === null || scene === null) return "There is no finished run to export yet.";
    const input: ExportInput = {
      result: finishedResult,
      plan,
      mode: engineModeOf(mode),
      map: exportMapName(),
      seed: runSeed,
      lab: runLab ? { shots: runLab.shots, top_share: runLab.top_share, r: runLab.r, label: labLabel(runLab) } : null,
      points: scene.points.map((p) => {
        const q = p as { id: string; x: number; y: number; lon?: number; lat?: number };
        return { id: q.id, x: q.x, y: q.y, lon: q.lon, lat: q.lat };
      }),
    };
    try {
      if (kind === "csv") downloadCsv(input);
      else downloadGeoJson(input);
      return null;
    } catch (e) {
      return e instanceof Error ? e.message : "The export did not work.";
    }
  }
  const legendBox = document.createElement("div");
  legendBox.className = "map-legend-box";
  legendBox.hidden = true;
  const mapCol = document.createElement("div");
  mapCol.className = "map-col";
  // Under the map (room there at 1366x768): the one-run note, the citation and the run-again form.
  const under = document.createElement('div');
  under.className = 'map-under';
  for (const q of ['.score-note-one', '.score-cite', '.score-again']) {
    const node = scoreboard.el.querySelector(q);
    if (node) under.append(node);
  }
  mapCol.append(wrap, under);
  // The Answer_Box (Requirement 24): under the map, above "One run proves nothing." The map's height
  // already counts the room under it, so the box makes the map shorter and the scene still fits.
  /** The answer of the finished run on screen, and what it was built from (for the which line). */
  let runAnswer: Answer | null = null;
  let runAnswerInput: AnswerInput | null = null;
  /** The Valid_Picks of the Hand_Pick when the run started (null without one). */
  let runHandValid: string[] | null = null;
  /** "Show them on the map" drew the Hand_Pick on the final map. */
  let answerHandShown = false;
  const answerBox = createAnswerBox({
    onShow: (a) => {
      if (a.source?.kind === "plan") {
        answerHandShown = false;
        scoreboard.selectPlan(a.source.plan);
      } else if (a.source?.kind === "hand") {
        answerHandShown = true;
        refreshHand();
      }
    },
    onResize: () => {
      layout();
      // On a laptop screen the map is at its smallest on some maps: then the open list gives up the
      // rest of the room, so the page still fits the window (Requirement 24.12).
      if (window.innerWidth > 960 && sceneNow === "results") {
        answerBox.fitList(document.documentElement.scrollHeight - window.innerHeight);
      }
    },
  });
  under.prepend(answerBox.el);
  /** The words of the map for the answer (Requirement 24.1). */
  function answerWords(): MapWords {
    if (mode === "channel_plan") return { noun: "access points", pair: "", near: "" };
    const straight = (r: number, noun: string): MapWords => ({ noun, pair: `closer than ${r} m`, near: `closer than ${r} m to` });
    if (mode === "your_map" || mode === "daily") return straight(mapR(), "points");
    const f = state.placeFixture;
    const r = mapR();
    // Billboards: the pairs follow the law along the carriageway, not r as a distance or a walk.
    if (f?.name === "billboards") return { noun: "billboard sites", pair: "closer than 500 feet along the road", near: "closer than 500 feet along the road to" };
    if (f?.name === "park_trees") return straight(r, "planting spots");
    const noun = f?.name === "sf_bus_stops" ? "bus stops" : f?.name === "nyc_bike_share" ? "stations" : "cafés";
    return walking ? { noun, pair: `within a ${r} m walk`, near: `within a ${r} m walk of` } : straight(r, noun);
  }
  /** Names instead of ids on place maps. */
  function answerNames(): Map<string, string> | undefined {
    if (mode !== "place" || state.placeFixture === null) return undefined;
    const m = new Map<string, string>();
    if (state.placeFixture.rule !== undefined) return undefined; // spots and sites have no names: the answer uses their ids
    const unnamedNoun = state.placeFixture.name === "sf_bus_stops" ? "bus stop" : state.placeFixture.name === "nyc_bike_share" ? "station" : "café";
    for (const p of state.placeFixture.points) m.set(p.id, p.name ? p.name : unnamedLabel(unnamedNoun, p.id));
    return m;
  }
  /** A click or Enter on a Point after a finished run: the box names its neighbours in the answer. */
  function answerWhich(id: string | null): void {
    if (id === null || runAnswer === null || runAnswerInput === null) {
      answerBox.setWhich(null);
      return;
    }
    const w = whichLine(runAnswer, runAnswerInput, id);
    answerBox.setWhich(w?.text ?? null);
    // The Tutor rings for the Hybrid; the box rings only while another plan is on the map.
    if (w && selectedPlan !== "Hybrid") {
      currentRingIds = w.ring;
      applyRing();
      dynamicLayer.draw();
    }
  }
  // The legend sits in the scoreboard column, under the cards.
  scoreboard.el.querySelector('.score-cards')?.after(legendBox);
  // The You_Line (Requirement 10): under the cards, outside them, in muted text and with no box.
  const youLineEl = document.createElement("p");
  youLineEl.className = "you-line muted num";
  youLineEl.hidden = true;
  legendBox.before(youLineEl);
  /** The You_Line of the run on screen, from the Hand_Pick when the run started; null when there was none. */
  let runYouLine: string | null = null;
  const mapRow = document.createElement("div");
  mapRow.className = "map-row";
  mapRow.append(mapCol, side, scoreboard.el);

  // ---- the lab (experience spec, Requirements 15 to 18) ----
  /**
   * The lab settings of the run on screen (or in progress), or null for a normal run. Set when a
   * run starts, so a Lab_Run is labelled from its first moment (Requirement 18). Its r also draws
   * the map's lines, so the map always shows the edges of the run on screen.
   */
  let runLab: LabRun | null = null;
  /** The scene the lab was opened from (it goes back there). */
  const labView = createLabView({
    onRun: (v) => {
      if (running || run.active) return;
      startRun(v.seed, { shots: v.shots, top_share: v.top_share, r: v.r });
    },
    onLeave: () => deps.leaveLab?.(),
    onDownloadLog: () => {
      if (runLog === null || !finishedShown || running) return "There is no finished run to save yet.";
      const name = `atommap-${slugify(exportMapName()) || "map"}-run${String(runSeed).replace("-", "m")}${runLab ? "-lab" : ""}-log.json`;
      downloadText(name, JSON.stringify(runLog, null, 2) + "\n", "application/json");
      return `Saved ${name}.`;
    },
  });
  /** The exact JSON text sent to the worker for the run on screen (Copy request), and its log. */
  let runRequestText: string | null = null;
  let runLog: { request: unknown; events: unknown[]; result: unknown } | null = null;
  /** Lab_History: the Lab_Runs of this visit (Requirement 16.4). */
  const labHistory: HistoryRow[] = [];
  mapRow.prepend(labView.left);
  mapRow.append(labView.right);
  /** The run shown in the lab's readouts, from the finished run on screen. */
  function shownRun(): ShownRun | null {
    if (!finishedShown || finishedResult === null) return null;
    const competitors = (finishedResult as { competitors?: Record<string, unknown> } | null)?.competitors ?? {};
    return { runNumber: runSeed, r: mapR(), settings: runLab ? { shots: runLab.shots, top_share: runLab.top_share } : null, competitors };
  }
  function refreshLab(): void {
    if (sceneNow !== "lab") return;
    labView.setRunNumber(running ? runSeed : finishedShown ? runSeed : null);
    labView.showReadouts(running ? null : shownRun(), running ? runSeed : null);
    labView.setTools({ request: !running && finishedShown ? runRequestText : null, log: !running && finishedShown && runLog !== null });
    labView.setHistory(labHistory);
  }
  /** The lab's own parts move into place while it is open: the run bar and the histogram. */
  function placeLabParts(on: boolean): void {
    if (on) {
      labView.runSlot.append(run.el);
      labView.atomsSlot.append(run.histogramEl);
    } else {
      if (run.el.parentElement === labView.runSlot) mapRow.before(run.el);
      if (run.histogramEl.parentElement === labView.atomsSlot) legendBox.after(run.histogramEl);
    }
    document.documentElement.classList.toggle("lab-open", on);
  }
  /** The "Open the lab" button of the Results_Scene (Requirement 15.1). */
  const openLabButton = document.createElement("button");
  openLabButton.type = "button";
  openLabButton.className = "open-lab";
  openLabButton.append(labIcon("flask"), document.createTextNode("Open the lab"));
  openLabButton.addEventListener("click", () => deps.openLab?.());
  under.querySelector(".score-again")?.append(openLabButton);
  // The Lab_Label sits right under the cards.
  {
    const labLine = scoreboard.el.querySelector(".score-lab");
    if (labLine) scoreboard.el.querySelector(".score-cards")?.after(labLine);
  }
  /** Seed and mode of the run on screen (for the scoreboard). */
  let runSeed = DEFAULT_SEED;
  /**
   * Hybrid card choice: its numbers show once Hybrid has finished AND the
   * playback has drained every Hybrid event, so the card never spoils the
   * animation. `hybridEnd` is the buffer length when Hybrid's competitor_done
   * arrived (all Hybrid events are before it).
   */
  let hybridEnd: number | null = null;

  /** Finished Competitors that may be shown now. */
  function visibleCompetitors(): Record<string, unknown> {
    const out: Record<string, unknown> = { ...doneCompetitors };
    const hybridShown = hybridEnd !== null && run.cursor >= hybridEnd;
    if (!hybridShown) delete out.Hybrid;
    return out;
  }

  function refreshScoreboard(): void {
    if (!scoreboard.el.hidden && running) scoreboard.update(visibleCompetitors());
  }

  const run = createRunView({
    buffer,
    reducedMotion: () => reducedQuery?.matches ?? false,
    onFinished: (result) => {
      const inLab = sceneNow === "lab";
      if (!inLab) deps.sceneWillChange?.(sceneNow, "results");
      running = false;
      const competitors = (result as { competitors?: Record<string, unknown> } | null)?.competitors ?? {};
      scoreboard.finish(competitors);
      selectedPlan = "Hybrid";
      finishedResult = result;
      legendBox.replaceChildren(renderLegend(engineModeOf(mode)));
      legendBox.hidden = false;
      youLineEl.textContent = runYouLine ?? "";
      youLineEl.hidden = runYouLine === null;
      // The Answer_Box: from the run's own sets, checked against the request edges (Requirement 24).
      runAnswerInput = {
        mode: engineModeOf(mode),
        words: answerWords(),
        ids: scene?.points.map((p) => p.id) ?? [],
        names: answerNames(),
        edges: runEdges,
        competitors,
        hand: runHandValid,
        labLabel: runLab ? labLabel(runLab) : null,
      };
      runAnswer = buildAnswer(runAnswerInput);
      // Rule_Maps only (rule-maps spec, 8.4): the US maps' Answer_Box stays as it was.
      const ruleNote = mode === "place" && state.placeFixture ? ruleAnswerNote(state.placeFixture.name) : null;
      answerBox.show(runAnswer, runAnswerInput.names, ruleNote);
      finishedShown = true;
      updateYourUi();
      strip.showFinished(
        runLab ? labFirstLine(runLab) : "The run is finished. These results are a simulation.",
        deriveFacts({
          mode: engineModeOf(mode),
          seed: runSeed,
          ids: scene?.points.map((p) => p.id) ?? [],
          edges: runEdges,
          events: buffer as unknown as TutorEvent[],
          result: { competitors, meta: (result as { meta?: Record<string, unknown> } | null)?.meta },
        }),
        "Hybrid",
        false, // the scene change moves the focus to the Results_Scene heading
        answerNames(), // place maps: the same names as the Answer_Box
      );
      runLog = { request: runRequestText === null ? null : JSON.parse(runRequestText), events: buffer.slice(), result };
      if (runLab !== null) labHistory.push(historyRow(runSeed, runLab, competitors));
      // In the lab the run stays in the lab: its readouts fill in, no scene change.
      if (!inLab) sceneNow = "results";
      setFlowHeading();
      updateRunButton();
      layout(); // the run bar collapsed: use the room for the map; the final state is redrawn by resync()
      refreshLab();
      // Keyboard focus stays in the lab: on "Run again" (it was disabled during the run).
      if (inLab && labView.holdsFocus()) labView.focusRun();
      deps.onFinished(result);
      if (runLab !== null) {
        const id = labView.setUpExperiment();
        if (id !== null) deps.onExperiment?.(id);
      }
      if (!inLab) deps.sceneDidChange?.("results");
    },
    onProgress: () => refreshScoreboard(),
    onBack: () => showMap(true),
    onStopped: () => {
      // A run error: the Run_Scene stays, with the message and its back button.
      running = false;
      updateRunButton();
      scoreboard.hide();
    },
  });

  // The Shot_Histogram sits under the cards, while the run plays.
  legendBox.after(run.histogramEl);

  function setFlowHeading(): void {
    const title = mapEntry(currentSlug)?.title ?? "Map";
    if (sceneNow === "results") {
      // The map's name is the Map_Switcher button, at the top of the results panel (Requirement 34.1).
      flowHeading.className = "map-side-title results-title";
      if (flowHeading.parentNode !== scoreboard.el) scoreboard.el.prepend(flowHeading);
      flowSwitcher.setMap(currentSlug, `Results: ${title}`);
      flowSwitcher.setEnabled(true);
    } else {
      // Run_Scene and Lab: plain text, no menu (Requirement 34.3).
      flowHeading.className = "visually-hidden";
      if (flowHeading.parentNode !== el) el.insertBefore(flowHeading, strip.el);
      flowSwitcher.setEnabled(false, `Run: ${title}`);
    }
    // The lab has its own heading in its top bar.
    flowHeading.hidden = sceneNow === "map" || sceneNow === "lab";
    placeLabParts(sceneNow === "lab");
    // The results controls (seed, run again, back, exports) belong to the Results_Scene only.
    el.dataset.scene = sceneNow;
    // Every Scene change goes back to the fit view (Requirement 25.5).
    if (zoomScene !== sceneNow) {
      zoomScene = sceneNow;
      resetZoom();
    }
  }

  el.append(labView.bar, flowHeading, strip.el, message, noData, run.el, mapRow);

  /**
   * Back to the Map_Scene. `silent`: the map itself changes (select), and the stage animates the
   * whole switch, so no scene change of its own is reported.
   */
  function showMap(_fromBack = false, silent = false): void {
    const from = sceneNow;
    if (!silent && from !== "map") deps.sceneWillChange?.(from, "map");
    run.hide();
    running = false;
    finishedShown = false;
    finishedResult = null;
    selectedPlan = "Hybrid";
    scoreboard.hide();
    legendBox.hidden = true;
    youLineEl.hidden = true;
    answerBox.hide();
    runAnswer = null;
    runAnswerInput = null;
    answerHandShown = false;
    side.hidden = false;
    sceneNow = "map";
    // The Map_Scene shows the map with its own r again.
    if (runLab !== null) {
      runLab = null;
      render();
    }
    setFlowHeading();
    updateYourUi();
    update({ screen: "map" });
    refreshIdle();
    updateRunButton();
    layout();
    refreshHand();
    if (!silent && from !== "map") deps.sceneDidChange?.("map");
  }

  // ---- data and scene ----
  let hero: HeroFixture | null = null;
  let walls: Wall[] = [];
  let loadError: string | null = null;

  /** Same object until the map or a toggle changes. */
  let scene: StaticScene | null = null;
  let choice: MapChoice | null = null;
  let sceneKey = "";
  let lastW = 0;

  function showMessage(text: string | null): void {
    const changed = message.hidden !== (text === null);
    message.hidden = text === null;
    message.textContent = text ?? "";
    // The message row changes the room left for the map, so the page stays inside the viewport.
    if (changed) layout();
  }

  // ---- Your map: state, editing and the Map_Text ----
  function ensureYourState(): EditorState {
    // The first choice in a visit starts with a ring of 8 points, so Run works at once and the atoms are needed.
    // Clear leaves the map empty.
    if (yourState === null) yourState = startingRing();
    return yourState;
  }

  /** The drawing area joined with the bounding box of the points (a pasted map can be larger than the area). */
  function yourBounds(pts: readonly { x: number; y: number }[]): { minX: number; minY: number; maxX: number; maxY: number } {
    const b: { minX: number; minY: number; maxX: number; maxY: number } = {
      minX: 0,
      minY: 0,
      maxX: YOUR_MAP_AREA_M.width,
      maxY: YOUR_MAP_AREA_M.height,
    };
    for (const p of pts) {
      b.minX = Math.min(b.minX, p.x);
      b.maxX = Math.max(b.maxX, p.x);
      b.minY = Math.min(b.minY, p.y);
      b.maxY = Math.max(b.maxY, p.y);
    }
    return b;
  }

  const yourKey = (): string => `your:${yourVersion}`;

  /** The editor takes clicks only when no run is shown. */
  function editorOpen(): boolean {
    return mode === "your_map" && !running && !finishedShown && !run.active;
  }

  // ---- Hand_Pick ----
  /** The map and its distance setting: each has its own Hand_Pick (Requirement 9.5). */
  function handKey(): string {
    if (mode === "your_map") return `your:${yourR}`;
    if (mode === "daily") return `daily:${todaySeed()}`;
    if (mode === "channel_plan") return `hall:${wallsOn ? "walls" : "open"}`;
    return `place:${state.placeFixture?.name ?? ""}:${walking ? "walking" : "straight"}`;
  }
  function handSet(): Set<string> {
    const k = handKey();
    let s = handPicks.get(k);
    if (s === undefined) {
      s = new Set();
      handPicks.set(k, s);
    }
    return s;
  }
  /** Clicks and Enter or Space go to the Hand_Pick: the Map_Scene, and on Your map only in "Pick points". */
  function handOpen(): boolean {
    return sceneNow === "map" && !running && !finishedShown && !run.active && scene !== null && (mode !== "your_map" || yourPickMode);
  }
  /** The stats of the Hand_Pick on the map shown now, from the edges the run request uses (Requirement 9.7). */
  function handStats(): HandPickStats | null {
    if (scene === null) return null;
    return handPickStats(scene.points.map((p) => p.id), scene.edges, handSet());
  }
  function toggleHand(id: string): void {
    const s = handSet();
    if (s.has(id)) s.delete(id);
    else s.add(id);
    // Today's map: the pick marks today as played and keeps the larger count (Requirements 12.1, 12.2).
    if (mode === "daily") recordToday(handStats()?.valid ?? 0);
    refreshHand();
  }
  /** Readout, the clear button and the marks on the map. The marks show on the Map_Scene only. */
  function refreshHand(): void {
    const st = handStats();
    const onMap = sceneNow === "map" && st !== null;
    handBox.hidden = !onMap || (mode === "your_map" && !yourPickMode && handSet().size === 0);
    if (st !== null) {
      const r = handPickReadout(st);
      handCount.textContent = r.count;
      handHint.textContent = handSet().size === 0 ? "Click points to pick them by hand." : r.hint;
      handClear.disabled = handSet().size === 0;
    }
    if (answerHandShown && finishedShown && runAnswer?.source?.kind === "hand") {
      // "Show them on the map" with a Hand_Pick answer: its Valid_Picks as diamonds on the final map.
      const idx = runAnswer.rounds.flatMap((r) => r.ids).map((id) => indexById.get(id)).filter((i): i is number => i !== undefined);
      dynamicLayer.setHandPick(idx);
    } else if (!onMap || st === null || scene === null) {
      dynamicLayer.setHandPick(null);
    } else {
      const s = handSet();
      const picked: number[] = [];
      for (const id of s) {
        const i = indexById.get(id);
        if (i !== undefined) picked.push(i);
      }
      const clash = new Set<number>();
      const clashEdges: [number, number][] = [];
      for (const [a, b] of st.clashes) {
        const i = indexById.get(a);
        const j = indexById.get(b);
        if (i === undefined || j === undefined) continue;
        clash.add(i);
        clash.add(j);
        clashEdges.push([i, j]);
      }
      dynamicLayer.setHandPick(picked, [...clash], clashEdges);
    }
    dynamicLayer.draw();
  }
  handClear.addEventListener("click", () => {
    handSet().clear();
    refreshHand();
  });

  /** One edit of the points: keep the new state, show its message, redraw. */
  function applyEdit(r: EditResult): void {
    if (r.state !== yourState) {
      yourState = r.state;
      yourVersion++;
    }
    yourNote = yourRInvalid ? R_MESSAGE : r.message;
    render();
  }

  function setTextStatus(text: string, isError: boolean): void {
    textStatus.textContent = text;
    textStatus.classList.toggle("is-error", isError);
  }

  /** Use the text of the box or a file. A bad text changes nothing but the message. */
  function applyMapText(text: string, fileName?: string): void {
    const parsed = parseMapText(text, detectKind(text, fileName), POINT_LIMIT);
    if (!parsed.ok) {
      setTextStatus(parsed.reason, true);
      return;
    }
    yourState = replaceMap(parsed.points);
    yourVersion++;
    yourNote = yourRInvalid ? R_MESSAGE : null;
    const n = parsed.points.length;
    setTextStatus(`Loaded ${n} ${n === 1 ? "point" : "points"}.`, false);
    render();
  }

  // The Map_Text panel sits in the column on the right of the map, where the Scoreboard opens during a run.
  // Folded by default so the Map_Scene fits one laptop screen; the summary is a keyboard control.
  const textPanel = document.createElement("details");
  textPanel.className = "maptext-panel";
  textPanel.hidden = true;
  const textTitle = document.createElement("summary");
  textTitle.textContent = "Points as text (CSV or GeoJSON)";
  const textArea = document.createElement("textarea");
  textArea.id = "maptext-box";
  textArea.rows = 4;
  textArea.spellcheck = false;
  textArea.placeholder = "id,x,y\na,10,20\nb,35.5,12";
  const textAreaLabel = document.createElement("label");
  textAreaLabel.htmlFor = textArea.id;
  textAreaLabel.textContent = "Paste points as CSV: id,x,y in metres";
  const fileLabel = document.createElement("label");
  fileLabel.className = "maptext-file";
  fileLabel.textContent = "or choose a CSV or GeoJSON file ";
  const fileInput = document.createElement("input");
  fileInput.type = "file";
  fileInput.accept = ".csv,.geojson,.json,text/csv,application/geo+json,application/json";
  fileLabel.append(fileInput);
  const useButton = document.createElement("button");
  useButton.type = "button";
  useButton.textContent = "Use these points";
  const textStatus = document.createElement("p");
  textStatus.className = "maptext-status";
  textStatus.setAttribute("role", "status");
  textPanel.append(textTitle, textAreaLabel, textArea, fileLabel, useButton, textStatus);
  // Your map: the Map_Text panel is part of the Map_Scene side panel.
  side.append(textPanel);

  useButton.addEventListener("click", () => applyMapText(textArea.value));
  fileInput.addEventListener("change", () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    if (file.size > MAX_TEXT_BYTES) {
      setTextStatus(tooLargeReason().replace("The text", "The file"), true);
      fileInput.value = "";
      return;
    }
    file.text().then(
      (text) => {
        textArea.value = text;
        applyMapText(text, file.name);
        fileInput.value = ""; // so the same file can be chosen again
      },
      () => {
        setTextStatus("The file could not be read.", true);
        fileInput.value = "";
      },
    );
  });

  clearButton.addEventListener("click", () => {
    if (yourState === null || !editorOpen()) return;
    applyEdit({ state: clearMap(yourState), message: null });
  });
  randomButton.addEventListener("click", () => {
    if (yourState === null || !editorOpen()) return;
    randomPresses++;
    applyEdit(addRandom(yourState, RANDOM_BATCH, randomFor(randomPresses), POINT_LIMIT));
  });
  rInput.addEventListener("input", () => {
    const r = parseR(rInput.value);
    if (r.ok) {
      yourR = r.value;
      yourRInvalid = false;
      yourNote = null;
      yourVersion++; // the edges change
      setChips("your-map", { r: yourR });
    } else {
      yourRInvalid = true;
      yourNote = r.error;
    }
    if (mode === "your_map") render();
  });

  /** Show or hide the parts that belong to Your map only. */
  function updateYourUi(): void {
    const yours = mode === "your_map";
    if (yours) ensureYourState();
    const open = editorOpen();
    yourGroup.hidden = !yours;
    clickGroup.el.hidden = !(yours && open);
    for (const b of [clearButton, randomButton, rInput, useButton, fileInput, textArea]) b.disabled = !open;
    textPanel.hidden = !(yours && open);
    // While the Map_Caption shows, the hint waits (Requirement 35.2).
    mapHint.hidden = !(yours && open) || captionShown;
    mapHint.textContent = yourNote ?? (yourPickMode ? YOUR_PICK_HINT : YOUR_MAP_HINT);
    mapHint.classList.toggle("is-error", yourNote !== null);
    runHint.hidden = !(yours && open && (yourState?.points.length ?? 0) === 0);
  }

  /** The r of the map without lab changes. */
  function baseR(): number {
    if (mode === "your_map") return yourR;
    if (mode === "daily") return todayMap().r;
    if (mode === "channel_plan") return hero?.graph.r ?? 20;
    return state.placeFixture?.r ?? PLACE_R_M;
  }
  /** The r of the map on screen: a Lab_Run's r while it is on screen, else the map's own r. */
  function mapR(): number {
    return runLab?.r ?? baseR();
  }
  function rKeyOf(lab: LabRun | null): string {
    return lab === null ? "" : `|r${lab.r}`;
  }
  function rKey(): string {
    return rKeyOf(runLab);
  }

  const ALWAYS_LOADED = {}; // Your map and today's map have no data to wait for
  /** What the lab shows about the map on screen. Read at call time: the data may arrive after the lab opens. */
  const labMapSync = createLabMapSync({
    data: () => (mode === "place" ? state.placeFixture : mode === "channel_plan" ? hero : ALWAYS_LOADED),
    details: () => ({
      title: mapEntry(currentSlug)?.title ?? "Map",
      r: mapR(),
      readOnly: mode === "place" && walking,
      ...(mode === "place" && state.placeFixture?.rule?.kind === "billboards" ? { note: BILLBOARDS_R_NOTE } : {}),
    }),
    setMap: (d) => labView.setMap(d.title, { value: d.r, readOnly: d.readOnly, ...(d.note !== undefined ? { note: d.note } : {}) }),
    setR: (r) => labView.setR(r),
    inLab: () => sceneNow === "lab",
    mayChangeR: () => runLab === null,
  });
  // ---- the lab: open and leave (main.ts plays the entrance and the transitions) ----
  function enterLab(): void {
    if (sceneNow === "lab" || sceneNow === "run") return;
    endOpening(true);
    sceneNow = "lab";
    setFlowHeading();
    // Billboards' lines follow the law, so r is read-only with its own note; Park_Trees takes a Lab r.
    labMapSync.enter();
    // The instruments start from the run on screen (or the defaults with a new number).
    labView.setControls({
      seed: finishedShown ? runSeed : newRunNumber(),
      r: mapR(),
      shots: runLab?.shots ?? SHOTS_DEFAULT,
      top_share: runLab?.top_share ?? TOP_DEFAULT_PERCENT / 100,
    });
    refreshLab();
    updateRunButton();
    lastW = 0;
    layout();
  }
  /** Leave the lab: to the Results_Scene with the run on screen, or to the Map_Scene without one. */
  function exitLab(to?: "map"): "results" | "map" {
    if (sceneNow !== "lab") return sceneNow === "results" ? "results" : "map";
    const busy = running || run.active;
    if (busy) deps.cancel?.(); // a Lab_Run in progress stops (the worker is replaced)
    if (to === "map" || busy || !finishedShown) {
      showMap(false, true);
      return "map";
    }
    sceneNow = "results";
    setFlowHeading();
    updateRunButton();
    lastW = 0;
    layout();
    return "results";
  }

  function rebuildScene(): void {    scene = null;
    choice = null;
    sceneKey = "";
    if (mode === "your_map") {
      const pts = ensureYourState().points;
      const r = mapR();
      choice = { mode, points: pts, r };
      // The request builds this same edge list, so what is drawn is what is sent.
      const edges = buildStraightEdges(pts, r);
      scene = {
        points: pts,
        edges,
        bounds: yourBounds(pts),
        edgesStrong: true,
        frame: { width: YOUR_MAP_AREA_M.width, height: YOUR_MAP_AREA_M.height },
      };
      sceneKey = yourKey() + rKey();
      setLabel(yourMapLabel(pts.length));
    } else if (mode === "daily") {
      // Today's map: one Round, straight line, the edges sent with the request (as Your map).
      const m = todayMap();
      const r = mapR();
      choice = { mode: "your_map", points: m.points, r };
      scene = {
        points: m.points,
        edges: r === m.r ? m.edges : buildStraightEdges(m.points, r),
        bounds: { minX: 0, minY: 0, maxX: m.area.width, maxY: m.area.height },
        edgesStrong: true,
        frame: { width: m.area.width, height: m.area.height },
      };
      sceneKey = `daily:${m.seed}` + rKey();
      setLabel(`Today's map, ${m.points.length} points, the same for everyone today. Results are a simulation.`);
    } else if (mode === "channel_plan") {
      if (hero === null) return;
      const edgesChoice: MapChoice = { mode, points: hero.points, walls, wallsOn, r: mapR() };
      choice = edgesChoice;
      const edges = buildRequest(edgesChoice, 0).graph.edges ?? [];
      scene = { points: hero.points, edges, walls: wallsOn ? walls : [] };
      sceneKey = `channel:${wallsOn}` + rKey();
      setLabel(`Wifi hall, ${hero.points.length} access points. Results are a simulation.`);
    } else {
      const f = state.placeFixture;
      if (f === null) return;
      if (f.rule !== undefined && f.edges !== undefined) {
        // A Rule_Map: one round and the edge list as shown, which is also the list sent. Park_Trees
        // takes a Lab r (its edges are made again); Billboards keeps the fixture's edges and its r.
        const park = f.rule.kind === "park";
        const r = park ? mapR() : f.r;
        const edges = park && r !== f.r ? buildStraightEdges(f.points, r) : f.edges;
        choice = { mode: "rule_map", points: f.points, edges, r };
        scene = { points: f.points, edges, streets: f.streets, backdrop: f.rule.backdrop, bounds: ruleBounds(f) };
        sceneKey = `place:${f.name}:${walking}` + rKey();
        setLabel(`${placeTitle(f.name)}, ${f.points.length} ${placeOf(f.name)?.noun ?? "points"}. Results are a simulation.`);
        return;
      }
      const r = walking ? f.r : mapR(); // walking distances were measured for the fixture's r
      choice = { mode, points: f.points, walkingEdges: f.walking_edges, walking, r };
      const edges = walking ? f.walking_edges : buildStraightEdges(f.points, r);
      scene = { points: f.points, edges, streets: f.streets };
      sceneKey = `place:${f.name}:${walking}` + rKey();
      setLabel(`${placeTitle(f.name)}, ${f.points.length} ${placeOf(f.name)?.noun ?? "points"}. Results are a simulation.`);
    }
  }

  /** Draw one Competitor of the finished result on the layer: rounds, 5 GHz only, uncovered points. No animation. */
  function paintPlan(plan: EngineName): void {
    const comp = (finishedResult as { competitors?: Record<string, any> } | null)?.competitors?.[plan];
    if (comp === undefined || comp === null || typeof comp !== "object" || "error" in comp) return;
    // Who made each pick (atoms: filled shape; anything else: outlined with a padlock).
    const source = new Map<string, string>();
    for (const e of Array.isArray(comp.decision_log) ? comp.decision_log : []) {
      if (e?.action !== "pick" || !Array.isArray(e.points)) continue;
      for (const id of e.points) source.set(String(id), String(e.source));
    }
    dynamicLayer.reset();
    dynamicLayer.setFinalView(true);
    const picked = new Set<number>();
    for (const r of Array.isArray(comp.rounds) ? comp.rounds : []) {
      const channel = typeof r?.channel === "number" ? r.channel : 1;
      for (const id of Array.isArray(r?.picks) ? r.picks : []) {
        const i = indexById.get(String(id));
        if (i === undefined) continue;
        picked.add(i);
        const src = source.get(String(id));
        if (src === "atoms") dynamicLayer.lock(i, channel, false, false);
        else dynamicLayer.lock(i, channel, true, false, src !== undefined && src !== "rule");
      }
    }
    for (let i = 0; i < (scene?.points.length ?? 0); i++) if (!picked.has(i)) dynamicLayer.setFiveGhzOnly(i);
    const gaps = Array.isArray(comp.stats?.gaps) ? comp.stats.gaps : [];
    dynamicLayer.setGaps(gaps.map((id: unknown) => indexById.get(String(id)) ?? -1));
    dynamicLayer.finishTweens();
    dynamicLayer.draw();
  }

  /** The visitor chose a plan on the scoreboard: redraw the map, no new run. */
  function showPlan(plan: EngineName): void {
    if (!finishedShown || plan === selectedPlan) return;
    selectedPlan = plan;
    if (answerHandShown) {
      answerHandShown = false;
      refreshHand();
    }
    if (plan === "Hybrid") {
      run.redrawFinal();
      dynamicLayer.draw();
    } else {
      paintPlan(plan);
    }
    legendBox.replaceChildren(renderLegend(engineModeOf(mode), plan === "Atoms_Alone"));
    strip.setPlan(plan); // the Tutor: Steps for Hybrid, one sentence otherwise
    a11y.announce(`The map shows the plan: ${CARD_LABELS[plan]}.`);
  }

  /**
   * A place map whose data is still loading keeps its box on screen as an empty plate, at the height a
   * map normally gets, so a Map_Card's Container_Transform has a box to grow into. The data draws into it
   * when it arrives. (The canvases stay hidden meanwhile, so nothing of an earlier map shows.)
   */
  function sizeLoadingBox(): void {
    const top = wrap.getBoundingClientRect().top;
    const h = top > 0 ? window.innerHeight - top - 40 - under.offsetHeight : window.innerHeight - 250;
    wrap.style.height = `${Math.round(Math.max(240, Math.min(640, h)))}px`;
  }
  function layout(): void {
    if (scene === null) {
      if (wrap.classList.contains("is-loading")) sizeLoadingBox();
      return;
    }    const width = Math.max(240, Math.round(wrap.clientWidth || 640));
    // Your map fits its bounds (the area and the points), so an empty map still has a size.
    const b = scene.bounds;
    const xs = scene.points.map((p) => p.x);
    const ys = scene.points.map((p) => p.y);
    const spanX = (b ? b.maxX - b.minX : Math.max(...xs) - Math.min(...xs)) || 1;
    const spanY = (b ? b.maxY - b.minY : Math.max(...ys) - Math.min(...ys)) || 1;
    // Keep the map and the toolbar on one laptop screen (about 1366x768).
    // Space below the map's top edge, minus a small bottom margin. Falls back to a fixed offset before the first paint.
    const top = wrap.hidden ? 0 : wrap.getBoundingClientRect().top;
    // The map is at least 240 px high, or 160 px while the visitor reads the answer's list.
    const minH = sceneNow === "results" && answerBox.listOpen ? 160 : 240;
    // In the lab on a wide screen the map and the two columns use the whole height (the map is
    // drawn to fit inside, keeping its shape).
    const labTall = sceneNow === "lab" && window.innerWidth > 960 && top > 0;
    const maxH = labTall
      ? Math.max(minH, window.innerHeight - top - 12)
      : Math.max(minH, Math.min(640, top > 0 ? window.innerHeight - top - 40 - under.offsetHeight : window.innerHeight - 250));
    const height = labTall ? Math.round(maxH) : Math.round(Math.min(maxH, Math.max(minH, (width * spanY) / spanX)));
    el.style.setProperty("--lab-h", labTall ? `${height}px` : "auto");
    wrap.style.height = `${height}px`;
    const dpr = window.devicePixelRatio || 1;
    const redrew = staticLayer.update(scene, width, height, dpr);
    // A new map, toggle or size draws normally: the Map_Opening ends there.
    if (redrew && openingRun !== null) endOpening(true);
    if (redrew || width !== lastW) {
      lastW = width;
      dynamicLayer.resize(width, height, dpr);
      const view = staticLayer.view;
      const xy: number[] = [];
      const screen = scene.points.map((p) => {
        const sx = toScreenX(view, p.x);
        const sy = toScreenY(view, p.y);
        xy.push(sx, sy);
        return { id: p.id, x: sx, y: sy };
      });
      dynamicLayer.setPoints(xy);
      pointXY = xy;
      indexById = new Map(scene.points.map((p, i) => [p.id, i]));
      a11y.setPoints(screen);
      // Screen readers hear the same names as the Tutor and the Answer_Box (place maps), else the id.
      const names = answerNames();
      for (const p of scene.points) a11y.setPointText(p.id, atStart(names?.get(p.id) ?? p.id));
      dynamicLayer.draw(true);
      syncZoomUi(); // a new size went back to the fit view
      run.resync(); // the final map survives a new size (finished panel opens)
      if (finishedShown && selectedPlan !== "Hybrid") paintPlan(selectedPlan); // resync drew the Hybrid map
      applyRing(); // setPoints and resync may have cleared the Tutor ring
      refreshHand(); // setPoints cleared the Hand_Pick marks too
    }
    tryStartOpening();
  }

  function render(): void {
    wallsGroup.el.hidden = mode !== "channel_plan";
    // A Rule_Map has no walking or straight-line toggle: its rule is its own (rule-maps spec, 4.1 and 8.1).
    distanceGroup.el.hidden = mode !== "place" || RULE_PLACES.some((p) => p.slug === currentSlug);
    placeSelector.info.hidden = mode !== "place";
    updateYourUi();

    // Place mode opens on Kadikoy. Nothing loaded and nothing loading: try once per visit.
    if (mode === "place" && state.placeFixture === null && !state.placeLoading && !placeRequested) {
      placeRequested = true;
      void placeSelector.select(state.placeName ?? DEFAULT_PLACE);
    }
    if (mode !== "place") placeRequested = false;

    let next: string | null = null;
    if (mode === "channel_plan") {
      next = loadError;
    } else {
      next = state.placeError;
    }
    // Place errors are shown by the selector itself.
    showMessage(mode === "channel_plan" ? next : null);

    const key =
      mode === "your_map"
        ? yourKey() + rKey()
        : mode === "daily"
          ? `daily:${todaySeed()}` + rKey()
          : mode === "channel_plan"
            ? `channel:${wallsOn}` + rKey()
            : `place:${state.placeFixture?.name}:${walking}` + rKey();
    const ready = mode === "your_map" || mode === "daily" ? true : mode === "channel_plan" ? hero !== null : state.placeFixture !== null;
    if (!ready) {
      scene = null;
      choice = null;
      sceneKey = "";
      setLabel(mode === "place" ? "" : "Loading the wifi hall…");
    } else if (scene === null || key !== sceneKey) {
      rebuildScene();
      a11y.setMapLabel(
        mode === "your_map"
          ? "Your map"
          : mode === "daily"
            ? "Today's map"
          : mode === "channel_plan"
            ? "Wifi hall"
            : state.placeFixture
              ? placeTitle(state.placeFixture.name)
              : "Place",
        scene?.points.length ?? 0,
        mode === "your_map" ? "your map" : mode === "channel_plan" ? "channel plan" : "place",
      );
      lastW = 0; // force the dynamic layer to take the new points
    }
    // Place mode: a map only for a valid place. Never the hall, never an empty canvas.
    if (mode === "place") {
      const view = placeView(state);
      noData.hidden = view.kind === "ready";
      noData.textContent = view.text;
      wrap.hidden = view.kind !== "ready" && view.kind !== "loading";
      wrap.classList.toggle("is-loading", view.kind === "loading");
      if (view.kind === "loading") sizeLoadingBox();
      osmCredit.hidden = view.kind !== "ready";
    } else {
      osmCredit.hidden = true;
      noData.hidden = true;
      wrap.classList.remove("is-loading");
      wrap.hidden = mode === "your_map" || mode === "daily" ? false : hero === null;
    }
    updateRunButton();
    layout();
    refreshHand(); // a new distance setting shows its own Hand_Pick
  }

  /** The run button and the loading status next to it (experience spec, Requirement 23). */
  function updateRunButton(): void {
    const yourEmpty = mode === "your_map" && (yourState?.points.length ?? 0) === 0;
    const ready = state.ready;
    const failed = !ready && state.loadError !== null;
    runButton.disabled = !ready || choice === null || running || yourEmpty || (mode === "your_map" && yourRInvalid);
    const pct = Math.round(Math.min(100, Math.max(0, state.loadPercent)));
    runButton.textContent = ready
      ? "Run"
      : failed
        ? "The simulator could not load"
        : `Getting the simulator ready… ${pct}%`;
    // The map's own data (a place fixture, the hall) may still load when the simulator is ready.
    const dataLoading = mode === "place" ? state.placeFixture === null && state.placeError === null : mode === "channel_plan" ? hero === null && loadError === null : false;
    loadBox.hidden = ready && !dataLoading;
    loadBar.hidden = ready || failed;
    loadFill.style.width = `${pct}%`;
    loadBar.setAttribute("aria-valuenow", String(pct));
    loadStageLine.hidden = failed;
    loadStageLine.textContent = ready ? "Loading the map…" : stageSentence(state.loadStage);
    loadHint.hidden = failed || ready;
    loadErrorLine.hidden = !failed;
    loadErrorLine.textContent = state.loadError ?? "";
    // The lab's run button follows the same state, and says why it waits.
    labView.setRunButton({
      enabled: ready && choice !== null && !running && !run.active && !yourEmpty,
      text: running ? "Running…" : ready ? (labHistory.length > 0 ? "Run again" : "Run") : failed ? "The simulator could not load" : `Getting the simulator ready… ${pct}%`,
    });
    if (!ready) announcedReady = false; // a new worker after a stopped run: announce again
    if (ready && !announcedReady) {
      announcedReady = true;
      a11y.announce(READY_ANNOUNCEMENT);
    }
  }

  function onMapOrToggleChanged(): void {
    render();
  }

  // Place selection (and its loading) updates the shared state, and so does the simulator loading.
  subscribe(() => {
    if (mode === "place") render();
    else updateRunButton();
    labMapSync.changed();
  });

  // ---- run ----
  function startRun(seedValue: number, lab?: LabRun): void {
    if (run.active || running) return;
    if (choice === null || scene === null || !state.ready) return;
    endOpening(true);
    const inLab = sceneNow === "lab";
    // The lab settings belong to this run from its start. A new r redraws the lines first, so the
    // request and the map use the same edges.
    const labRun = lab ?? null;
    if (rKeyOf(labRun) !== rKey() || runLab !== labRun) {
      runLab = labRun;
      render();
      if (choice === null || scene === null) return;
    }
    // Your map: three plain refusals, none of them starts a run.
    if (mode === "your_map") {
      const n = scene.points.length;
      const refusal =
        yourRInvalid && runLab === null
          ? `${R_MESSAGE} No run was started.`
          : n === 0
            ? "Add at least one point to run."
            : n > POINT_LIMIT
              ? `This map has ${n} points. The limit is ${POINT_LIMIT}, so nothing was run.`
              : null;
      if (refusal !== null) {
        showMessage(refusal);
        return;
      }
    }
    if (!inLab) deps.sceneWillChange?.(sceneNow, "run");
    showMessage(null);
    const ids = scene.points.map((p) => p.id);
    dynamicLayer.setFocus(-1);
    side.hidden = true;
    running = true;
    if (!inLab) sceneNow = "run";
    setFlowHeading();
    updateYourUi();
    runButton.disabled = true;
    runSeed = seedValue;
    hybridEnd = null;
    finishedShown = false;
    finishedResult = null;
    selectedPlan = "Hybrid";
    runEdges = scene.edges.map((e): [string, string] => [e[0], e[1]]);
    // The You_Line uses the Hand_Pick of this map and distance setting, as it is when the run starts.
    const hand = handSet().size > 0 ? handStats() : null;
    runYouLine = hand === null ? null : youLine(hand);
    const clashIds = new Set((hand?.clashes ?? []).flat());
    runHandValid = hand === null ? null : [...handSet()].filter((id) => !clashIds.has(id));
    runAnswer = null;
    runAnswerInput = null;
    answerHandShown = false;
    answerBox.hide();
    youLineEl.hidden = true;
    refreshHand(); // the marks go: the run shows the atoms
    strip.hide();
    legendBox.hidden = true;
    update({ screen: "run", result: null });
    // The panel opens now, all cards "Computing…". Opening it narrows the map,
    // so lay the map out before the first event arrives.
    scoreboard.begin(runSeed, engineModeOf(mode), { daily: mode === "daily", labLabel: runLab ? labLabel(runLab) : null });
    if (mode === "daily") recordToday(0); // a run marks today as played (Requirement 12.2)
    // Blockade_Halos (radius r/2) only where the edges follow straight-line distance.
    const haloR =
      mode === "channel_plan" ? (wallsOn ? null : mapR()) : mode === "place" && walking ? null : mapR();
    const at = new Map(ids.map((id, i) => [id, i] as const));
    const edgePairs: [number, number][] = [];
    for (const [a, b] of scene.edges) {
      const i = at.get(a);
      const j = at.get(b);
      if (i !== undefined && j !== undefined) edgePairs.push([i, j]);
    }
    run.begin({
      layer: dynamicLayer,
      ids,
      announce: (m) => a11y.announce(m),
      haloPx: () => (haloR === null ? null : (haloR / 2) * staticLayer.view.scale),
      edgePairs,
    });
    layout(); // after the run bar is shown, so the map height accounts for it
    refreshLab();
    updateRunButton();
    // A Lab_Run sends its settings; every other run sends none (the measured defaults).
    const payload = runLab ? buildRequest(choice, seedValue, { shots: runLab.shots, top_share: runLab.top_share }) : buildRequest(choice, seedValue);
    // The worker sends JSON.stringify(payload) to the engine: Copy request gives exactly that text.
    runRequestText = JSON.stringify(payload);
    runLog = null;
    deps.start(payload);
    if (!inLab) deps.sceneDidChange?.("run");
  }

  // ---- the Map_Opening (experience spec, Requirement 35) ----
  // Two offscreen layers (background, edges) are drawn once; each frame is two drawImage calls on
  // the static canvas, and the dynamic layer draws only the Points and rings that have started.
  // The end and a skip run the normal draw, so the end is the map without the Map_Opening.
  /** The maps opened in this visit (in memory only). */
  const opened = new Set<MapSlug>();
  const skip = createSkipMachine();
  const caption = document.createElement("p");
  caption.className = "map-caption glass";
  caption.hidden = true;
  wrap.append(caption);
  /** While the Map_Caption shows, the Your_Map hint waits. */
  let captionShown = false;
  let captionTimer = 0;
  /** A Map_Opening was asked for and waits for the map to be drawn. */
  let pendingOpening = false;
  let openingRun: {
    raf: number;
    t0: number | null;
    last: number | null;
    plan: OpeningPlan;
    frame: OpeningFrame;
    hasBackground: boolean;
    record: number[] | null;
  } | null = null;

  function hideCaption(): void {
    window.clearTimeout(captionTimer);
    caption.hidden = true;
    caption.classList.remove("is-leaving");
    if (captionShown) {
      captionShown = false;
      updateYourUi();
    }
  }
  /** The caption fades out (a CSS transition), or goes at once. */
  function leaveCaption(instant: boolean): void {
    if (!captionShown) return;
    if (instant) {
      hideCaption();
      return;
    }
    caption.classList.add("is-leaving");
    window.clearTimeout(captionTimer);
    captionTimer = window.setTimeout(hideCaption, 350);
  }

  /** End the Map_Opening (its end, a skip, or the app moving on): the normal draw. */
  function endOpening(instantCaption = false): void {
    pendingOpening = false;
    const o = openingRun;
    if (o === null) {
      if (instantCaption) leaveCaption(true);
      return;
    }
    openingRun = null;
    cancelAnimationFrame(o.raf);
    skip.stop();
    staticLayer.openingEnd();
    dynamicLayer.setOpening(null);
    dynamicLayer.draw(true);
    wrap.dataset.opening = "done";
    refreshHand();
    leaveCaption(instantCaption);
  }

  function openingStep(now: number): void {
    const o = openingRun;
    if (o === null) return;
    if (!el.isConnected) {
      endOpening(true);
      return;
    }
    o.t0 ??= now;
    if (o.last !== null && o.record !== null) o.record.push(now - o.last);
    o.last = now;
    const t = (now - o.t0) / 1000;
    if (openingDone(t)) {
      endOpening();
      return;
    }
    const { plan } = o;
    staticLayer.openingFrame({
      radius: !o.hasBackground || backgroundFull(t) ? null : backgroundRadius(plan, t),
      cx: plan.cx,
      cy: plan.cy,
      edgeAlpha: edgeAlpha(t),
    });
    fillFrame(plan, t, o.frame);
    dynamicLayer.setOpening(o.frame);
    dynamicLayer.draw(true);
    o.raf = requestAnimationFrame(openingStep);
  }

  /** Start a waiting Map_Opening as soon as the map is drawn. */
  function tryStartOpening(): void {
    if (!pendingOpening || openingRun !== null || scene === null || wrap.hidden || sceneNow !== "map" || !el.isConnected) return;
    if (staticLayer.size.w < 2 || staticLayer.size.h < 2) return;
    pendingOpening = false;
    // The zoom stays at the fit view during the Map_Opening (Requirement 35.7).
    if (staticLayer.zoom.k > 1) resetZoom();
    if (!staticLayer.openingBegin()) return;
    const { w, h } = staticLayer.size;
    const view = staticLayer.view;
    // The midpoints of the street segments and walls, so the circle reaches them.
    const mids: number[] = [];
    for (const line of scene.streets ?? []) {
      for (let i = 1; i < line.length; i++) {
        mids.push(toScreenX(view, (line[i - 1][0] + line[i][0]) / 2), toScreenY(view, (line[i - 1][1] + line[i][1]) / 2));
      }
    }
    for (const wl of scene.walls ?? []) mids.push(toScreenX(view, (wl.x1 + wl.x2) / 2), toScreenY(view, (wl.y1 + wl.y2) / 2));
    const plan = makePlan(pointXY, mids, w / 2, h / 2);
    const entry = mapEntry(currentSlug);
    if (entry !== undefined) {
      const noun = ALL_PLACES.find((p) => p.slug === currentSlug)?.noun ?? "points";
      caption.textContent = mapCaption(entry, { walking }, { points: scene.points.length, edges: scene.edges.length, r: mapR(), noun });
      window.clearTimeout(captionTimer);
      caption.classList.remove("is-leaving");
      caption.hidden = false;
      captionShown = true;
      updateYourUi();
    }
    const win = window as unknown as { __recordOpeningFrames?: boolean; __openingFrames?: number[] };
    const record = recordsFrames(window.location.search, win.__recordOpeningFrames) ? [] : null;
    if (record !== null) win.__openingFrames = record;
    openingRun = {
      raf: 0,
      t0: null,
      last: null,
      plan,
      frame: makeFrame(scene.points.length),
      hasBackground: mids.length > 0,
      record,
    };
    wrap.dataset.opening = "playing";
    skip.start();
    openingRun.raf = requestAnimationFrame(openingStep);
    // The first frame is the empty start, drawn now so the full map never shows before it.
    staticLayer.openingFrame({ radius: openingRun.hasBackground ? 0 : null, cx: plan.cx, cy: plan.cy, edgeAlpha: 0 });
    fillFrame(plan, 0, openingRun.frame);
    dynamicLayer.setOpening(openingRun.frame);
    dynamicLayer.draw(true);
  }

  // Skip: a press on the map box (capture phase) or a key (not Tab or Shift) ends it; the press's
  // pointerup and click are swallowed, so no Point is picked, and the key does nothing else.
  const stopEvent = (e: Event): void => {
    e.preventDefault();
    e.stopImmediatePropagation();
  };
  wrap.addEventListener(
    "pointerdown",
    (e) => {
      if (skip.pointerDown(e.pointerId, performance.now()) === "skip") {
        stopEvent(e);
        endOpening();
      }
    },
    true,
  );
  wrap.addEventListener(
    "pointerup",
    (e) => {
      if (skip.pointerUp(e.pointerId, performance.now()) === "swallow") stopEvent(e);
    },
    true,
  );
  wrap.addEventListener(
    "click",
    (e) => {
      if (skip.click(performance.now()) === "swallow") stopEvent(e);
    },
    true,
  );
  // A wheel on the map is a gesture: it skips (the zoom stays at the fit view). The page may still scroll.
  wrap.addEventListener(
    "wheel",
    (e) => {
      if (skip.gesture() === "skip") {
        e.stopPropagation();
        endOpening();
      }
    },
    { capture: true, passive: true },
  );
  document.addEventListener(
    "keydown",
    (e) => {
      if (skip.key(e.key) === "skip") {
        stopEvent(e);
        endOpening();
      }
    },
    true,
  );

  // ---- the scenes ----
  setYourPointsSource(() => ensureYourState().points);

  function select(slug: MapSlug): void {
    const entry = mapEntry(slug);
    if (!entry) return;
    endOpening(true);
    if (running) deps.cancel?.();
    currentSlug = slug;
    const c = getChips(slug);
    if (slug === "hall") {
      mode = "channel_plan";
      wallsOn = c.walls;
      wallsGroup.setValue(wallsOn ? "on" : "off");
    } else if (slug === "today") {
      mode = "daily";
    } else if (slug === "your-map") {
      mode = "your_map";
      if (c.r !== yourR) {
        yourR = c.r;
        yourRInvalid = false;
        yourNote = null;
        yourVersion++; // new edges
      }
      if (!yourRInvalid) rInput.value = String(yourR);
    } else {
      mode = "place";
      walking = c.walking;
      distanceGroup.setValue(walking ? "walking" : "straight");
      // Each place card opens its own fixture (Kadıköy or a US map).
      const place = ALL_PLACES.find((q) => q.slug === slug);
      if (place && state.placeName !== place.name) {
        placeRequested = true;
        void placeSelector.select(place.name);
      }
    }
    sideSwitcher.setMap(slug, slug === "today" ? `Today's map, ${todayText()}` : entry.title);
    showMap(false, true);
    render();
  }

  function parts(s: FlowScene): HTMLElement[] {
    if (s === "map") return [sideTitle, labelLine, chipRow, placeSelector.info, howTo, handBox, runRow, loadBox, textPanel];
    if (s === "run") return [run.el, scoreboard.el];
    if (s === "lab") return [labView.bar, labView.left, wrap, labView.right];
    return [run.el, scoreboard.el, strip.el, under];
  }

  // The Run_Number (Requirement 5): chosen by the browser, or the Daily_Seed on Today's map.
  const newRunNumber = (): number => (mode === "daily" ? todaySeed() : randomRunNumber());
  runButton.addEventListener("click", () => {
    if (run.active || running) return;
    startRun(newRunNumber());
  });

  const ro = new ResizeObserver(() => {
    if (Math.round(wrap.clientWidth) !== lastW) layout();
  });
  ro.observe(wrap);
  // The map height depends on the window height, which the wrap observer does not see
  // (it only fires when the wrap itself changes size). Compare both inner sizes.
  let lastInnerW = window.innerWidth;
  let lastInnerH = window.innerHeight;
  window.addEventListener("resize", () => {
    if (!el.isConnected) return;
    if (window.innerWidth === lastInnerW && window.innerHeight === lastInnerH) return;
    lastInnerW = window.innerWidth;
    lastInnerH = window.innerHeight;
    layout();
  });
  reducedQuery?.addEventListener?.("change", (e) => dynamicLayer.setReducedMotion(e.matches));

  // ---- first load of the Hero_Map ----
  render();
  Promise.all([loadHero(), loadWalls()]).then(
    ([hf, wf]) => {
      hero = hf;
      walls = wf.walls;
      render();
      labMapSync.changed();
    },
    (e: unknown) => {
      loadError = e instanceof Error ? e.message : String(e);
      render();
    },
  );

  return {
    el,
    run,
    showMap,
    competitorDone(competitor) {
      if (!running) return;
      if (competitor === "Hybrid") hybridEnd = buffer.length;
      refreshScoreboard();
    },
    select,
    get slug() {
      return currentSlug;
    },
    get scene() {
      return sceneNow;
    },
    stopRun() {
      if (sceneNow !== "run") return;
      if (running) deps.cancel?.();
      showMap(true);
    },
    heading: () => (sceneNow === "map" ? sideTitle : sceneNow === "lab" ? labView.heading : flowHeading),
    enterLab,
    exitLab,
    openLabButton,
    parts,
    mapBox: wrap,
    playOpening(slug, source) {
      // Every map opening is noted; the Map_Opening plays only for a card or the switcher, the first
      // time, with motion allowed. A route from an address adds the slug without playing.
      const play = shouldPlayOpening(opened, slug, source, reducedQuery?.matches ?? false);
      if (!play || slug !== currentSlug || sceneNow !== "map") return;
      pendingOpening = true;
      tryStartOpening();
    },
    relayout() {
      lastW = 0;
      layout();
    },
  };
}
