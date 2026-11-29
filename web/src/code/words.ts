// The Words_List of the code area (code spec, Requirement 6.5): short plain definitions of the
// physics words, shown inline the first time a Guide step uses one, and in a list that can be
// opened at any time.

import { IDEAL_SIMULATION_NOTE } from "../scoreboard-model";
export type WordId = "atom" | "lit" | "blockade" | "shot" | "laser" | "detuning" | "pulse" | "program" | "python-on";

export interface Word {
  id: WordId;
  term: string;
  text: string;
}

export const WORDS: readonly Word[] = [
  {
    id: "atom",
    term: "Atom",
    text: "One rubidium atom, held in place by a tightly focused laser. Here it is simulated: the computer works out what real atoms would do.",
  },
  {
    id: "lit",
    term: "Lighting up",
    text: "An atom that the laser has pushed into its Rydberg state: a very large, excited state. At the end of a shot each atom is either lit (Rydberg) or not.",
  },
  {
    id: "blockade",
    term: "Blockade",
    text:
      "Two lit atoms push each other away, harder the closer they are. When that push is too strong, they can't both light up: the Rydberg blockade. " +
      "8.4 µm is the blockade radius for our laser strength, where the push equals the laser strength; the maps' engine tells the simulator to use it directly (blockade_radius=...). " +
      "Without that, the real cut depends on the pulse: about 6.4 µm for ours, where the push equals the detuning at the end of the pulse.",
  },
  {
    id: "shot",
    term: "Shot",
    text: `One run of the pulse and one look at the atoms at the end: which ones are lit. A simulation does many shots, and they differ, because each look is a random draw from the final state's probabilities, so you count how often each atom lit up. ${IDEAL_SIMULATION_NOTE}`,
  },
  {
    id: "laser",
    term: "Laser strength",
    text: "How hard the laser drives each atom, called the Rabi frequency, written omega. Ours is 15.8 million radians per second.",
  },
  {
    id: "detuning",
    term: "Detuning",
    text: "How far the laser's colour is from the colour that lights the atom. Swept from -5 omega to +5 omega, it first keeps the atoms dark and then makes lighting up pay off.",
  },
  {
    id: "pulse",
    term: "Pulse",
    text: "The laser's whole plan over time: its strength, its detuning and its phase, here 4 µs long (four millionths of a second).",
  },
  {
    id: "program",
    term: "AHS program",
    text: "An analog Hamiltonian simulation program: the atoms' places plus the pulse. Braket's LocalSimulator(\"braket_ahs\") runs it on this device.",
  },
  {
    id: "python-on",
    term: "Python stays on",
    text: "Between runs Python keeps the modules it has imported, so they are not loaded again. Names your code defines are gone at the next run. A change your code makes to a module lasts until you stop Python. Stop, or the Python button, starts Python fresh.",
  },
];

export function wordById(id: WordId): Word {
  const w = WORDS.find((x) => x.id === id);
  if (!w) throw new Error(`unknown word ${id}`);
  return w;
}
