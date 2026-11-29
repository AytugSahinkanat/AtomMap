"""The helpers every Run has (code spec, Requirement 5): show_atoms, submit and challenge.

They do not draw or check anything themselves: they check their arguments and send a message
through ``emit`` (the Code_Worker passes it to the page). The Check of a Challenge comes in part 2.
"""

from __future__ import annotations

from typing import Any, Callable, Optional

from .check import check
from .limits import MAX_ATOMS

Emit = Callable[[dict], None]


def _positions_m(atoms: Any) -> list[tuple[float, float]]:
    try:
        from braket.ahs.atom_arrangement import AtomArrangement, SiteType
    except ImportError:  # pragma: no cover - braket is always there in the code area
        AtomArrangement = None  # type: ignore[assignment]
    if AtomArrangement is not None and isinstance(atoms, AtomArrangement):
        return [
            (float(s.coordinate[0]), float(s.coordinate[1]))
            for s in atoms
            if s.site_type == SiteType.FILLED
        ]
    try:
        out = [(float(p[0]), float(p[1])) for p in atoms]
    except (TypeError, ValueError, IndexError):
        raise ValueError(
            "show_atoms needs an AtomArrangement or a list of (x, y) positions in metres."
        ) from None
    return out


def make_show_atoms(emit: Emit) -> Callable[..., None]:
    def show_atoms(atoms: Any, freq: Optional[Any] = None, blockade: Optional[float] = None) -> None:
        """Draw the atoms on the right: positions in metres, glow = freq (0 to 1 per atom), and lines
        between atoms closer than ``blockade`` (metres) when it is given."""
        pos = _positions_m(atoms)
        if len(pos) == 0:
            raise ValueError("show_atoms got no atoms to draw.")
        if len(pos) > MAX_ATOMS:
            raise ValueError(f"show_atoms can draw up to {MAX_ATOMS} atoms, this has {len(pos)}.")
        glow = None
        if freq is not None:
            try:
                glow = [float(f) for f in freq]
            except (TypeError, ValueError):
                raise ValueError("freq must be a list of numbers from 0 to 1, one per atom.") from None
            if len(glow) != len(pos):
                raise ValueError(f"freq has {len(glow)} numbers, but there are {len(pos)} atoms. Give one per atom.")
            if any(not 0 <= f <= 1 for f in glow):
                raise ValueError("Every number in freq must be from 0 to 1 (how often that atom lit up).")
        cut = None
        if blockade is not None:
            try:
                cut = float(blockade)
            except (TypeError, ValueError):
                raise ValueError("blockade must be a distance in metres, for example 6.4e-6.") from None
            if not cut > 0:
                raise ValueError("blockade must be a distance above 0, in metres.")
        emit({
            "type": "atoms",
            "positions_um": [[x * 1e6, y * 1e6] for x, y in pos],
            "freq": glow,
            "blockade_um": None if cut is None else cut * 1e6,
        })

    return show_atoms


def make_submit(emit: Emit, challenge: Any, counts: Any = None) -> Callable[[Any], bool]:
    def submit(picks: Any) -> bool:
        """Check a set of point numbers on the open challenge. Returns True when solved."""
        if challenge is None:
            emit({"type": "notice", "text": "Open a challenge to submit an answer."})
            return False
        result = check(challenge, picks, counts)
        emit({"type": "check", "id": challenge.id, "result": result})
        return bool(result["solved"])

    return submit
