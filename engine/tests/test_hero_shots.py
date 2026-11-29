"""The committed Hero_Shots equal a fresh run of the same program and seed (experience spec,
Requirements 29.10, 38.2). Slow: it calls the real simulator. Run with `pytest -m slow -k hero`.
"""

from __future__ import annotations

import importlib.util
import json
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
FILE = ROOT / "web" / "public" / "hero-shots.json"


def _script():
    spec = importlib.util.spec_from_file_location("record_hero_shots", ROOT / "scripts" / "record_hero_shots.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


@pytest.mark.slow
def test_committed_hero_shots_equal_a_fresh_run():
    mod = _script()
    fresh = mod.build()
    text = FILE.read_text(encoding="utf-8")
    assert text.endswith("\n")
    committed = json.loads(text)
    assert committed["v"] == 1 and committed["seed"] == 1
    assert sorted(committed["order"]) == list(range(100))
    assert committed["freq"] == [sum(s[k] for s in committed["shots"]) / 100 for k in range(6)]
    assert committed == fresh
    assert text == mod.dumps(fresh)
