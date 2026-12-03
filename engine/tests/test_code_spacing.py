"""Two atoms closer than 4 µm: a plain note instead of Braket's raw warning (QA finding 8).

The 4 µm comes from steering/physics.md ("Atoms are at least 4 µm apart"), layout.MIN_SPACING_UM and
Braket's local simulator (rydberg.constants.MIN_DISTANCE = 4e-6). The simulation still runs.
"""
from __future__ import annotations

import warnings

import pytest

from atommap.code import limits, run_user_code
from atommap.code.limits import MIN_SPACING_M
from atommap.layout import MIN_SPACING_UM

PROGRAM = """
from braket.ahs.atom_arrangement import AtomArrangement
from braket.ahs.driving_field import DrivingField
from braket.ahs.analog_hamiltonian_simulation import AnalogHamiltonianSimulation
from braket.timings.time_series import TimeSeries
from braket.devices import LocalSimulator
def series(points):
    s = TimeSeries()
    for time, value in points:
        s.put(time, value)
    return s
drive = DrivingField(
    amplitude=series([(0, 0), (0.25e-6, 15.8e6), (0.75e-6, 15.8e6), (1e-6, 0)]),
    detuning=series([(0, -79e6), (1e-6, 79e6)]),
    phase=series([(0, 0), (1e-6, 0)]),
)
atoms = AtomArrangement()
atoms.add((0, 0))
atoms.add(({gap}, 0))
result = LocalSimulator("braket_ahs").run(AnalogHamiltonianSimulation(register=atoms, hamiltonian=drive), shots=10, steps=50).result()
print(len(result.measurements), "shots")
"""


def run(gap: str, capsys: pytest.CaptureFixture[str]) -> tuple[dict, str, list[warnings.WarningMessage]]:
    with warnings.catch_warnings(record=True) as caught:
        warnings.simplefilter("always")
        result = run_user_code(PROGRAM.format(gap=gap), None, lambda m: None)
    limits.uninstall()
    return result, capsys.readouterr().out, caught


def test_the_number_is_the_one_of_the_layout_rule_and_braket() -> None:
    from braket.analog_hamiltonian_simulator.rydberg.constants import MIN_DISTANCE

    assert MIN_SPACING_M == MIN_DISTANCE == MIN_SPACING_UM * 1e-6


def test_atoms_1_um_apart_give_the_plain_note_and_still_run(capsys: pytest.CaptureFixture[str]) -> None:
    result, out, caught = run("1e-6", capsys)
    assert result["ok"] is True
    assert result["counts"] == {"simulations": 1, "shots": 10}
    assert out.splitlines() == [
        "Atoms closer than 4 µm: Braket's simulator checks for this, because real neutral-atom devices "
        "typically need at least 4 µm between atoms. The simulation still runs.",
        "10 shots",
    ]
    assert not [w for w in caught if "too close" in str(w.message)]  # no raw Braket warning with its path


@pytest.mark.parametrize("gap", ["4e-6", "6.4e-6"])
def test_atoms_4_um_or_more_apart_get_no_note(gap: str, capsys: pytest.CaptureFixture[str]) -> None:
    result, out, caught = run(gap, capsys)
    assert result["ok"] is True
    assert out.splitlines() == ["10 shots"]
    assert not caught or all("too close" not in str(w.message) for w in caught)


def test_the_note_comes_once_per_run(capsys: pytest.CaptureFixture[str]) -> None:
    again = "result = LocalSimulator('braket_ahs').run(AnalogHamiltonianSimulation(register=atoms, hamiltonian=drive), shots=10, steps=50).result()\n"
    result = run_user_code(PROGRAM.format(gap="1e-6") + again, None, lambda m: None)
    limits.uninstall()
    out = capsys.readouterr().out
    assert result["ok"] is True
    assert result["counts"]["simulations"] == 2
    assert out.count("Atoms closer than 4 µm") == 1