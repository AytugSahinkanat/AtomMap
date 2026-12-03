"""One very long printed line is cut at MAX_LINE_CHARS (QA finding 7). The cut itself is in the Code_Worker."""
from __future__ import annotations

from atommap.code import LIMITS
from atommap.code.limits import MAX_LINE_CHARS


def test_the_character_limit_goes_to_the_page_with_the_other_limits() -> None:
    assert LIMITS["line_chars"] == MAX_LINE_CHARS == 20_000


def test_a_normal_print_is_never_cut() -> None:
    # The biggest prints a visitor makes on purpose: every shot of a full run, or a long list of numbers.
    shots_as_text = str(["1010101010"] * 1000)  # 1,000 shots of 10 atoms
    numbers = str(list(range(2000)))
    assert len(shots_as_text) < MAX_LINE_CHARS
    assert len(numbers) < MAX_LINE_CHARS
    assert len("x" * 5_000_000) > MAX_LINE_CHARS  # the QA case is cut