"""Record the Hero_Shots: web/public/hero-shots.json (experience spec, Requirements 29.10, 38.2).

Runs engine/src/atommap/code/items/ring.py once with numpy seed 1 through the same entry point the
Code_Worker uses, and writes the 100 shots as Braket returned them, plus a fixed replay order.
Seed 1 was decided before the first recording; the file is kept whatever it shows.

Run by hand:  OPENBLAS_NUM_THREADS=1 python scripts/record_hero_shots.py
"""

from __future__ import annotations

import importlib.metadata as md
import json
import platform
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
RING = ROOT / "engine" / "src" / "atommap" / "code" / "items" / "ring.py"
OUT = ROOT / "web" / "public" / "hero-shots.json"
SEED = 1

ORDER_NOTE = (
    "Braket's local simulator returns the shots grouped by outcome. The replay order is a fixed "
    "shuffle of them (numpy default_rng(1)). The order of the shots carries no meaning; only the "
    "set of shots does."
)


def build() -> dict:
    sys.path.insert(0, str(ROOT / "engine" / "src"))
    import atommap.code as code_mod
    from atommap.code import limits

    code = RING.read_text(encoding="utf-8")
    ns: dict = {}
    np.random.seed(SEED)
    try:
        out = code_mod.run_user_code(code, "ring", emit=lambda m: None, keep=ns)
    finally:
        limits.uninstall()
    if not out["ok"]:
        raise RuntimeError(out.get("error"))
    order = np.random.default_rng(SEED).permutation(100)  # made after the run

    shots = [[int(1 - s) for s in m.post_sequence] for m in ns["result"].measurements]
    n = len(shots[0])
    freq = [sum(s[k] for s in shots) / len(shots) for k in range(n)]
    positions = [
        [round(float(site.coordinate[0]) * 1e6, 6), round(float(site.coordinate[1]) * 1e6, 6)]
        for site in ns["atoms"]
    ]
    steps = 400  # ring.py: run(program, shots=100, steps=400)
    return {
        "v": 1,
        "seed": SEED,
        "source": "engine/src/atommap/code/items/ring.py",
        "versions": {
            "braket_sdk": md.version("amazon-braket-sdk"),
            "simulator": md.version("amazon-braket-default-simulator"),
            "numpy": np.__version__,
            "python": platform.python_version(),
        },
        "program": {
            "atoms": n,
            "side_m": ns["side"],
            "omega": ns["omega"],
            "t_s": ns["t"],
            "steps": steps,
            "shots": len(shots),
            "c6": ns["C6"],
            "cut_m": round(float(ns["blockade"]), 9),
        },
        "positions_um": positions,
        "shots": shots,
        "order": [int(i) for i in order],
        "order_note": ORDER_NOTE,
        "freq": freq,
    }


def dumps(data: dict) -> str:
    return json.dumps(data, sort_keys=True, indent=1) + "\n"


def main() -> None:
    data = build()
    OUT.write_text(dumps(data), encoding="utf-8", newline="\n")
    n = data["program"]["atoms"]
    shots = data["shots"]
    both = sum(1 for s in shots if any(s[k] and s[(k + 1) % n] for k in range(n)))
    print("frequencies:", [round(f, 2) for f in data["freq"]])
    print("shots where two neighbours both lit up:", both)
    print("wrote", OUT)


if __name__ == "__main__":
    main()
