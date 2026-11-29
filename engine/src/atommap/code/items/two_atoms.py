# Two atoms, moved apart step by step. For each distance: how often both light up at the end
# of the pulse. Close together they push each other too hard to both light up.
from braket.ahs.atom_arrangement import AtomArrangement
from braket.ahs.driving_field import DrivingField
from braket.ahs.analog_hamiltonian_simulation import AnalogHamiltonianSimulation
from braket.timings.time_series import TimeSeries
from braket.devices import LocalSimulator

omega, t = 15.8e6, 4e-6                # laser strength (rad/s), pulse length (s)
end = 5 * omega                        # the detuning the sweep ends at

def series(points):
    s = TimeSeries()
    for time, value in points:
        s.put(time, value)
    return s

drive = DrivingField(
    amplitude=series([(0, 0), (0.25e-6, omega), (3.75e-6, omega), (t, 0)]),
    detuning=series([(0, -5 * omega), (0.25e-6, -5 * omega), (3.75e-6, end), (t, end)]),
    phase=series([(0, 0), (t, 0)]),
)
simulator = LocalSimulator("braket_ahs")

both_lit = {}
for d in range(4, 13):                 # the distance in µm
    atoms = AtomArrangement()
    atoms.add((0, 0))
    atoms.add((d * 1e-6, 0))
    program = AnalogHamiltonianSimulation(register=atoms, hamiltonian=drive)
    result = simulator.run(program, shots=100, steps=400).result()
    both = sum(1 for m in result.measurements if m.post_sequence[0] == 0 and m.post_sequence[1] == 0)
    both_lit[d] = both / len(result.measurements)
    print(f"{d} µm apart: both lit in {round(100 * both_lit[d])} % of the shots")
