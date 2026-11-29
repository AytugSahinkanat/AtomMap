# Six atoms in a ring, 6 µm apart. With this pulse, two atoms closer than about
# 6.4 µm almost never both light up at the end: the Rydberg blockade.
import math
from braket.ahs.atom_arrangement import AtomArrangement
from braket.ahs.driving_field import DrivingField
from braket.ahs.analog_hamiltonian_simulation import AnalogHamiltonianSimulation
from braket.timings.time_series import TimeSeries
from braket.devices import LocalSimulator

n, side = 6, 6e-6                      # atoms, distance between neighbours (m)
radius = side / (2 * math.sin(math.pi / n))
atoms = AtomArrangement()
for k in range(n):
    a = 2 * math.pi * k / n
    atoms.add((round(radius * math.cos(a), 7), round(radius * math.sin(a), 7)))

omega, t = 15.8e6, 4e-6                # laser strength (rad/s), pulse length (s)

def series(points):
    s = TimeSeries()
    for time, value in points:
        s.put(time, value)
    return s

drive = DrivingField(
    amplitude=series([(0, 0), (0.25e-6, omega), (3.75e-6, omega), (t, 0)]),
    detuning=series([(0, -5 * omega), (0.25e-6, -5 * omega), (3.75e-6, 5 * omega), (t, 5 * omega)]),
    phase=series([(0, 0), (t, 0)]),
)
program = AnalogHamiltonianSimulation(register=atoms, hamiltonian=drive)
result = LocalSimulator("braket_ahs").run(program, shots=100, steps=400).result()

lit = [[1 - s for s in m.post_sequence] for m in result.measurements]   # 1 = the atom lit up
freq = [sum(shot[k] for shot in lit) / len(lit) for k in range(n)]
print("how often each atom lit up:", [round(float(f), 2) for f in freq])
both = sum(1 for shot in lit if any(shot[k] and shot[(k + 1) % n] for k in range(n)))
print("shots where two neighbours both lit up:", both)

C6 = 5.42e-24                          # how hard two lit atoms push each other (rad/s · m^6)
blockade = (C6 / (5 * omega)) ** (1 / 6)   # the push equals the detuning at the end of the pulse
show_atoms(atoms, freq, blockade)
