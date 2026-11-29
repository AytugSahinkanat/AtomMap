// The Guides of the code area (code spec, Requirement 6; design "The Guide and the words").
//
// Each step names the code lines it talks about by short anchors: a piece of text that appears in
// exactly one line of the Item's starting code (a vitest checks that). The claims ("what you
// should see") are said word for word from engine/src/atommap/code/claims.json, where pytest checks
// their numbers on a native run.

import type { WordId } from "./words";

export interface GuideStep {
  text: string;
  /** Anchors: each a piece of exactly one code line, highlighted in the editor. */
  lines: string[];
  /** Words this step uses; each is explained the first time it shows up in a visit. */
  words?: WordId[];
  /** The id of the claim in claims.json that this step states word for word. */
  claim?: string;
}

/** The claim sentences, as in claims.json (vitest checks they are equal). */
export const CLAIMS: Readonly<Record<string, string>> = {
  ring: "six numbers between 0.3 and 0.7, and 0 shots where two neighbours both lit up",
  "two-atoms": "close to 0 % up to 6 µm, then close to 100 % from 7 µm",
  "two-atoms-try": "the switch moves out to between 7 and 8 µm",
  "your-graph": "every plan picked 3 points, the most possible on a ring of six",
};

export const GUIDES: Readonly<Record<string, readonly GuideStep[]>> = {
  ring: [
    {
      text: "This is the code area. Here you program the atoms yourself, in Python, and the simulation runs in your browser. Press Run first. Then change one number and run again.",
      lines: [],
    },
    {
      text: "These lines put 6 atoms on a ring, 6 µm apart. A µm is a thousandth of a millimetre; the positions are written in metres, so 6 µm is 6e-6.",
      lines: ["n, side = 6, 6e-6", "atoms.add((round("],
      words: ["atom"],
    },
    {
      text: "This is the laser. It shines for t = 4 µs with strength omega, and its detuning sweeps from -5 omega to +5 omega. That sweep makes lighting up pay off at the end.",
      lines: ["omega, t = 15.8e6, 4e-6", "amplitude=series(", "detuning=series("],
      words: ["pulse", "laser", "detuning"],
    },
    {
      text: "This line builds the program (the atoms and the pulse) and runs it 100 times. Each time is one shot: at the end every atom is lit or not. Press Run.",
      lines: ['result = LocalSimulator("braket_ahs").run('],
      words: ["program", "shot", "lit"],
    },
    {
      text: `What you should see: ${CLAIMS.ring}. Neighbours are 6 µm apart, closer than the 6.4 µm cut, so they never both light up: that is the blockade. So in each shot every second atom lights up, and each atom is lit in about half of the shots.`,
      lines: ['print("how often each atom lit up:"', 'print("shots where two neighbours both lit up:"'],
      words: ["blockade"],
      claim: "ring",
    },
    {
      text: "show_atoms draws the atoms on the right; the glow is how often each one lit up. The lines join atoms closer than the cut, which the code works out from how hard two lit atoms push each other.",
      lines: ["blockade = (C6 / (5 * omega))", "show_atoms(atoms, freq, blockade)"],
    },
    {
      text: "Try this: change side = 6e-6 to 7.5e-6, so the atoms are 7.5 µm apart, farther than the cut. Guess first: will two neighbours light up together now? Then run.",
      lines: ["n, side = 6, 6e-6"],
    },
  ],
  "two-atoms": [
    {
      text: "Two atoms, moved apart from 4 µm to 12 µm. For each distance the code runs 100 shots and counts how often both atoms light up at the end.",
      lines: ["for d in range(4, 13):", "atoms.add((d * 1e-6, 0))"],
      words: ["atom", "shot", "lit"],
    },
    {
      text: "end is the detuning the sweep ends at: 5 times the laser strength.",
      lines: ["end = 5 * omega"],
      words: ["detuning", "laser"],
    },
    {
      text: "Press Run. It runs 9 small simulations, one per distance.",
      lines: ["result = simulator.run(program, shots=100, steps=400)"],
    },
    {
      text: `What you should see: ${CLAIMS["two-atoms"]}. Close together, two lit atoms would push each other harder than the detuning at the end, so only one lights up. Farther apart the push is weaker than that, and both light up. The switch sits near 6.4 µm, where the push equals 5 omega.`,
      lines: ['print(f"{d} µm apart: both lit in'],
      words: ["blockade"],
      claim: "two-atoms",
    },
    {
      text: "This cut is not the 8.4 µm blockade radius you may read about. That one is where the push equals the laser strength. Our pulse ends at 5 times the laser strength, so the cut is closer: about 6.4 µm.",
      lines: [],
    },
    {
      text: `Try this: change end = 5 * omega to end = 2 * omega. Guess first where the switch goes, then run. You should see that ${CLAIMS["two-atoms-try"]}, near the 7.5 µm where the push equals 2 omega: a smaller detuning at the end is matched by a weaker push.`,
      lines: ["end = 5 * omega"],
      claim: "two-atoms-try",
    },
  ],
  "your-graph": [
    {
      text: "This example uses the AtomMap engine itself, the same one the maps use, on six points you choose.",
      lines: ["from atommap import api"],
    },
    {
      text: "The points are in metres. Two points closer than r = 40 m get a line and can't both be picked.",
      lines: ["points = [(0, 0), (30, 0)", "r = 40"],
    },
    {
      text: "api.run runs the four plans: atoms alone, atoms + rules (hybrid), annealing + rules and coin flip + rules. Each simulation it asks for runs here, in this browser. Press Run.",
      lines: ["reply = json.loads(api.run(json.dumps(request)))"],
    },
    {
      text: `What you should see: ${CLAIMS["your-graph"]}. The quantum share says how many of a plan's picks came from the atoms.`,
      lines: ['print(f"{name}: picked'],
      claim: "your-graph",
    },
    {
      text: "Try this: change r = 40 to r = 60, so more points get a line. Guess how many points each plan can pick now. Then run.",
      lines: ["r = 40"],
    },
  ],
};

/** The line numbers (1-based) of the anchors in a code text: each anchor in exactly one line. */
export function resolveAnchors(code: string, anchors: readonly string[]): number[] {
  const lines = code.replace(/\r\n/g, "\n").split("\n");
  const out: number[] = [];
  for (const a of anchors) {
    const hits = lines.flatMap((l, i) => (l.includes(a) ? [i + 1] : []));
    if (hits.length === 1) out.push(hits[0]);
  }
  return out;
}
