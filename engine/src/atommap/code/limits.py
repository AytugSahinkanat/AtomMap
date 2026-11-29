"""The Limits of the code area and the Limit_Wrapper (code spec, Requirement 3; design "Limits").

The Limits were measured in the browser (design): a simulation over them would freeze a tab for
minutes. The wrapper replaces ``LocalSimulator.run`` for a Run, refuses an AHS program over a Limit
before the simulator starts, with a plain sentence that says what to change, and counts the
simulations and shots (Run_Counts) for the challenge check. It also covers the Engine's own
simulator call (``atommap.api.run``), which goes through ``LocalSimulator.run`` too.

The Limits protect visitors from a program that freezes the tab. They are not a security boundary:
the code is the visitor's own and runs only in their own browser.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

MAX_ATOMS = 10
MAX_SHOTS = 1000
MAX_STEPS = 1000
MAX_PULSE_S = 4e-6
MAX_LINES = 2000
#: Braket's local AHS simulator: steps when the call gives none.
DEFAULT_STEPS = 1000

LIMITS = {
    "atoms": MAX_ATOMS,
    "shots": MAX_SHOTS,
    "steps": MAX_STEPS,
    "pulse_us": MAX_PULSE_S * 1e6,
    "lines": MAX_LINES,
}


class LimitError(Exception):
    """A program over a Limit. ``sentence`` is the plain sentence shown to the visitor."""

    def __init__(self, sentence: str):
        super().__init__(sentence)
        self.sentence = sentence


@dataclass
class RunCounts:
    """What ran in one Run: the simulations and their shots."""

    simulations: int = 0
    shots: int = 0

    def as_dict(self) -> dict[str, int]:
        return {"simulations": self.simulations, "shots": self.shots}


def _plural(n: int, one: str, many: str) -> str:
    return f"{n:,} {one if n == 1 else many}"


def _filled_atoms(program: Any) -> int:
    from braket.ahs.atom_arrangement import SiteType

    return sum(1 for site in program.register if site.site_type == SiteType.FILLED)


def pulse_length_s(program: Any) -> float:
    """The last time point of every time series in the program's Hamiltonian, in seconds."""
    hamiltonian = program.hamiltonian
    terms = getattr(hamiltonian, "terms", None) or [hamiltonian]
    end = 0.0
    for term in terms:
        for name in ("amplitude", "detuning", "phase", "magnitude"):
            field = getattr(term, name, None)
            series = getattr(field, "time_series", None)
            if series is None:
                continue
            times = series.times()
            if times:
                end = max(end, float(max(times)))
    return end


def check_program(program: Any, shots: Any, steps: Any) -> None:
    """Raise LimitError when the AHS program, its shots or its steps pass a Limit."""
    atoms = _filled_atoms(program)
    if atoms > MAX_ATOMS:
        raise LimitError(
            f"This program has {atoms} atoms. The browser can simulate up to {MAX_ATOMS}. "
            f"Remove {_plural(atoms - MAX_ATOMS, 'atom', 'atoms')}."
        )
    if shots is None or shots == 0:
        raise LimitError("Give the number of shots, for example run(program, shots=100).")
    if not isinstance(shots, int) or isinstance(shots, bool) or shots < 0:
        raise LimitError(f"shots must be a whole number from 1 to {MAX_SHOTS:,}, not {shots!r}.")
    if shots > MAX_SHOTS:
        raise LimitError(
            f"This run asks for {shots:,} shots. The browser can do up to {MAX_SHOTS:,} per simulation. "
            f"Make shots smaller."
        )
    if not isinstance(steps, int) or isinstance(steps, bool) or steps < 1:
        raise LimitError(f"steps must be a whole number from 1 to {MAX_STEPS:,}, not {steps!r}.")
    if steps > MAX_STEPS:
        raise LimitError(
            f"This run asks for {steps:,} steps. The browser can do up to {MAX_STEPS:,}. Make steps smaller."
        )
    pulse = pulse_length_s(program)
    if pulse > MAX_PULSE_S * (1 + 1e-9):
        raise LimitError(
            f"This pulse is {pulse * 1e6:g} µs long. The browser can simulate up to {MAX_PULSE_S * 1e6:g} µs. "
            "Make t smaller."
        )


_ORIGINAL: dict[str, Any] = {}


def install(counts: RunCounts) -> None:
    """Wrap LocalSimulator.run and run_batch for one Run. Called again before every Run."""
    from braket.ahs.analog_hamiltonian_simulation import AnalogHamiltonianSimulation
    from braket.devices import LocalSimulator

    if "run" not in _ORIGINAL:
        _ORIGINAL["run"] = LocalSimulator.run
        _ORIGINAL["run_batch"] = LocalSimulator.run_batch
    original = _ORIGINAL["run"]

    def run(self, task_specification, shots=None, *args, **kwargs):
        if isinstance(task_specification, AnalogHamiltonianSimulation):
            steps = kwargs.get("steps", DEFAULT_STEPS)
            check_program(task_specification, shots, steps)
            counts.simulations += 1
            counts.shots += shots
        return original(self, task_specification, shots, *args, **kwargs)

    def run_batch(self, *args, **kwargs):
        raise LimitError("Use run(...) here, one program at a time.")

    LocalSimulator.run = run
    LocalSimulator.run_batch = run_batch


def uninstall() -> None:
    """Put the real methods back (tests)."""
    from braket.devices import LocalSimulator

    if _ORIGINAL:
        LocalSimulator.run = _ORIGINAL["run"]
        LocalSimulator.run_batch = _ORIGINAL["run_batch"]
