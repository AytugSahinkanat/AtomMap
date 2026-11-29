"""The Limit_Wrapper (code spec, Requirement 3; Property 3), with a fake simulator underneath.

The real simulator is replaced by a fake that records its calls, so these tests are fast: they
check that a program over a Limit is refused before the simulator is called, that run_batch is
refused, and that the Run_Counts count exactly what ran.
"""

from __future__ import annotations

import pytest
from hypothesis import given, settings, strategies as st

from braket.ahs.analog_hamiltonian_simulation import AnalogHamiltonianSimulation
from braket.ahs.atom_arrangement import AtomArrangement
from braket.ahs.driving_field import DrivingField
from braket.devices import LocalSimulator
from braket.timings.time_series import TimeSeries

from atommap.code import limits
from atommap.code.limits import LimitError, RunCounts


def _series(points):
    s = TimeSeries()
    for t, v in points:
        s.put(t, v)
    return s


def program(atoms: int, pulse_s: float = 4e-6) -> AnalogHamiltonianSimulation:
    reg = AtomArrangement()
    for k in range(atoms):
        reg.add((k * 6e-6, 0))
    omega = 15.8e6
    drive = DrivingField(
        amplitude=_series([(0, 0), (0.25e-6, omega), (pulse_s - 0.25e-6, omega), (pulse_s, 0)]),
        detuning=_series([(0, -5 * omega), (pulse_s, 5 * omega)]),
        phase=_series([(0, 0), (pulse_s, 0)]),
    )
    return AnalogHamiltonianSimulation(register=reg, hamiltonian=drive)


@pytest.fixture
def fake(monkeypatch):
    """LocalSimulator.run is a fake that records calls; the wrapper wraps the fake."""
    calls: list[tuple] = []

    def fake_run(self, task, shots=None, *args, **kwargs):
        calls.append((task, shots, kwargs))
        return "ran"

    monkeypatch.setattr(LocalSimulator, "run", fake_run)
    monkeypatch.setattr(LocalSimulator, "run_batch", lambda self, *a, **k: "batch")
    limits._ORIGINAL.clear()
    yield calls
    limits._ORIGINAL.clear()


def test_a_program_within_the_limits_runs_once_and_is_counted(fake):
    counts = RunCounts()
    limits.install(counts)
    assert LocalSimulator("braket_ahs").run(program(10), shots=1000, steps=1000) == "ran"
    assert LocalSimulator("braket_ahs").run(program(2), shots=100, steps=400) == "ran"
    assert len(fake) == 2
    assert counts.as_dict() == {"simulations": 2, "shots": 1100}


@pytest.mark.parametrize(
    "atoms, shots, steps, pulse, sentence",
    [
        (14, 100, 400, 4e-6, "This program has 14 atoms. The browser can simulate up to 10. Remove 4 atoms."),
        (11, 100, 400, 4e-6, "This program has 11 atoms. The browser can simulate up to 10. Remove 1 atom."),
        (6, 1001, 400, 4e-6, "This run asks for 1,001 shots. The browser can do up to 1,000 per simulation. Make shots smaller."),
        (6, None, 400, 4e-6, "Give the number of shots, for example run(program, shots=100)."),
        (6, 100, 1001, 4e-6, "This run asks for 1,001 steps. The browser can do up to 1,000. Make steps smaller."),
        (6, 100, 400, 20e-6, "This pulse is 20 µs long. The browser can simulate up to 4 µs. Make t smaller."),
    ],
)
def test_a_program_over_a_limit_is_refused_before_it_runs(fake, atoms, shots, steps, pulse, sentence):
    counts = RunCounts()
    limits.install(counts)
    with pytest.raises(LimitError) as err:
        LocalSimulator("braket_ahs").run(program(atoms, pulse), shots=shots, steps=steps)
    assert err.value.sentence == sentence
    assert fake == []  # the simulator was never called
    assert counts.as_dict() == {"simulations": 0, "shots": 0}


def test_steps_default_to_brakets_1000(fake):
    counts = RunCounts()
    limits.install(counts)
    LocalSimulator("braket_ahs").run(program(3), shots=10)  # no steps: Braket's default, within the Limit
    assert counts.simulations == 1


def test_run_batch_is_refused(fake):
    limits.install(RunCounts())
    with pytest.raises(LimitError) as err:
        LocalSimulator("braket_ahs").run_batch([program(2)], shots=10)
    assert err.value.sentence == "Use run(...) here, one program at a time."


def test_install_again_replaces_a_changed_run(fake):
    """A Run that replaced LocalSimulator.run cannot keep that for the next Run."""
    limits.install(RunCounts())
    LocalSimulator.run = lambda self, *a, **k: "no limits"
    counts = RunCounts()
    limits.install(counts)
    with pytest.raises(LimitError):
        LocalSimulator("braket_ahs").run(program(12), shots=10)
    LocalSimulator("braket_ahs").run(program(2), shots=10)
    assert counts.simulations == 1


@settings(max_examples=150, deadline=None)
@given(
    atoms=st.integers(1, 14),
    shots=st.integers(1, 1500),
    steps=st.integers(1, 1500),
    pulse_us=st.sampled_from([1, 2, 3, 4, 5, 8, 20]),
)
def test_property_refused_exactly_over_a_limit_and_counted_otherwise(atoms, shots, steps, pulse_us):
    """Property 3: refused without a call when a Limit is passed, else one call and its shots counted."""
    calls: list = []
    saved = (LocalSimulator.run, LocalSimulator.run_batch)
    LocalSimulator.run = lambda self, task, shots=None, *a, **k: calls.append(shots) or "ran"
    limits._ORIGINAL.clear()
    try:
        counts = RunCounts()
        limits.install(counts)
        over = atoms > 10 or shots > 1000 or steps > 1000 or pulse_us > 4
        if over:
            with pytest.raises(LimitError):
                LocalSimulator("braket_ahs").run(program(atoms, pulse_us * 1e-6), shots=shots, steps=steps)
            assert calls == [] and counts.as_dict() == {"simulations": 0, "shots": 0}
        else:
            LocalSimulator("braket_ahs").run(program(atoms, pulse_us * 1e-6), shots=shots, steps=steps)
            assert calls == [shots] and counts.as_dict() == {"simulations": 1, "shots": shots}
    finally:
        LocalSimulator.run, LocalSimulator.run_batch = saved
        limits._ORIGINAL.clear()
