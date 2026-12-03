"""The code area's Python side (code spec; design "Code area").

``run_user_code(code, item_id, emit)`` runs a visitor's code once, in a fresh namespace with
``show_atoms``, ``submit`` and ``challenge``, with the Limit_Wrapper installed, and returns
``{ok, counts, error?}``. Printed lines go to stdout, which the Code_Worker captures. The same code
runs natively in pytest.
"""

from __future__ import annotations

import sys
from importlib import resources
from typing import Any, Callable, Optional

from . import limits
from .check import load_challenges
from .errors import USER_FILE, explain
from .helpers import make_show_atoms, make_submit
from .limits import LIMITS, LimitError, RunCounts

__all__ = ["ITEMS", "LIMITS", "LimitError", "RunCounts", "item_code", "prepare", "run_user_code"]

#: The Items, in the order of the list (code spec, Requirement 8).
ITEMS: list[dict[str, str]] = [
    {"id": "ring", "kind": "example", "title": "Six atoms in a ring"},
    {"id": "two-atoms", "kind": "example", "title": "Move two atoms apart"},
    {"id": "your-graph", "kind": "example", "title": "Your own graph"},
    {"id": "ring-of-seven", "kind": "challenge", "title": "Ring of seven"},
    {"id": "tangled-eight", "kind": "challenge", "title": "The tangled eight"},
    {"id": "no-safe-first-pick", "kind": "challenge", "title": "No safe first pick"},
]


def item_code(item_id: str) -> str:
    """The starting code of an Item, from ``items/<id>.py``."""
    name = item_id.replace("-", "_") + ".py"
    return resources.files(__package__).joinpath("items", name).read_text(encoding="utf-8")


def prepare(item_id: Optional[str], emit: Callable[[dict], None], counts: RunCounts) -> dict[str, Any]:
    """A fresh namespace for one Run."""
    challenge = load_challenges().get(item_id) if item_id else None  # None on an Example
    return {
        "__name__": "__main__",
        "show_atoms": make_show_atoms(emit),
        "submit": make_submit(emit, challenge, counts),
        "challenge": challenge,
    }


class _LineTail:
    """Wraps ``sys.stdout`` for one Run and remembers whether the last text written ended a line."""

    def __init__(self, inner: Any):
        self._inner = inner
        self.at_line_start = True

    def write(self, text: str) -> Any:
        if text:
            self.at_line_start = text.endswith("\n")
        return self._inner.write(text)

    def __getattr__(self, name: str) -> Any:
        return getattr(self._inner, name)


def run_user_code(
    code: str,
    item_id: Optional[str],
    emit: Callable[[dict], None],
    keep: Optional[dict[str, Any]] = None,
) -> dict[str, Any]:
    """Run the visitor's code once. Never raises: an error comes back as ``error``.

    ``keep`` (tests only) receives the Run's namespace when it ends, so a test can read the
    example's own variables.
    """
    counts = RunCounts()
    limits.install(counts)
    namespace = prepare(item_id, emit, counts)
    # The browser's stdout hands over whole lines only. A Run that stops in the middle of a line (the
    # prompt of a failed input(), or print(..., end="")) would leave that text for the next Run, so the
    # line is ended when the Run ends.
    real = sys.stdout
    tail = _LineTail(real)
    sys.stdout = tail
    try:
        try:
            exec(compile(code, USER_FILE, "exec"), namespace)
        except BaseException as exc:  # noqa: BLE001 - every error of the visitor's code is reported
            return {"ok": False, "counts": counts.as_dict(), "error": explain(exc, code)}
        finally:
            if keep is not None:
                keep.update(namespace)
    finally:
        sys.stdout = real
        if not tail.at_line_start:
            real.write("\n")
    return {"ok": True, "counts": counts.as_dict()}
