"""Errors in plain words (code spec, Requirement 9; design "Errors").

``explain(exc, code)`` turns an exception of a visitor's Run into one plain sentence with the line
number in the visitor's own code, and keeps the original last line of the traceback, which the page
shows in small text under the sentence.
"""

from __future__ import annotations

import traceback
from typing import Any, Optional

from .limits import LimitError

#: The file name of the visitor's code in compile(): how its frames are found in a traceback.
USER_FILE = "<your code>"


def user_line(exc: BaseException) -> Optional[int]:
    """The line in the visitor's code where the error happened, or None."""
    if isinstance(exc, SyntaxError) and exc.filename == USER_FILE:
        return exc.lineno
    line = None
    tb = exc.__traceback__
    while tb is not None:
        if tb.tb_frame.f_code.co_filename == USER_FILE:
            line = tb.tb_lineno
        tb = tb.tb_next
    return line


def original_line(exc: BaseException) -> str:
    """The last line of the traceback, as Python prints it."""
    lines = "".join(traceback.format_exception_only(type(exc), exc)).strip().splitlines()
    return lines[-1] if lines else type(exc).__name__


def _sentence(exc: BaseException, n: Optional[int]) -> str:
    on = f" on line {n}" if n else ""
    at = f"line {n}" if n else "a line"
    if isinstance(exc, LimitError):
        return exc.sentence
    if isinstance(exc, NameError) and getattr(exc, "name", None):
        check = f" Check the spelling on line {n}." if n else " Check the spelling."
        return f"Python doesn't know the name `{exc.name}`.{check}"
    if isinstance(exc, IndentationError):
        return f"The spaces at the start of {at} don't match the lines around it. Use 4 spaces for each level."
    if isinstance(exc, SyntaxError):
        return f"Python can't read {at}. Look for a missing bracket, comma, colon or quote."
    if isinstance(exc, ImportError):
        name = getattr(exc, "name", None)
        what = f"`{name}`" if name else "this module"
        return (
            f"Python can't find {what}{on}. In this browser the Braket SDK, numpy, scipy and atommap "
            "are installed, nothing else."
        )
    if isinstance(exc, AttributeError):
        name = getattr(exc, "name", None)
        obj = getattr(exc, "obj", None)
        if name and obj is not None:
            return f"A `{type(obj).__name__}` has no `{name}`{on}. Check the spelling."
        return f"Something has no attribute of that name{on}. Check the spelling."
    if isinstance(exc, IndexError):
        return f"{at[0].upper() + at[1:]} asks for a place in a list that doesn't exist. Lists count from 0."
    if isinstance(exc, KeyError):
        key = exc.args[0] if exc.args else "?"
        return f"{at[0].upper() + at[1:]} asks for the key {key!r}, which isn't there."
    if isinstance(exc, ZeroDivisionError):
        return f"{at[0].upper() + at[1:]} divides by zero."
    if isinstance(exc, TypeError):
        return f"A value{on} has the wrong type for what the code does with it. The small line below says which."
    if isinstance(exc, ValueError):
        return f"A value{on} isn't allowed there. The small line below says which."
    if isinstance(exc, (SystemExit, KeyboardInterrupt)):
        return f"The code stopped itself{on}."
    return f"Something went wrong{on}."


def explain(exc: BaseException, code: str = "") -> dict[str, Any]:
    """``{sentence, line, original}`` for the Output_Panel."""
    n = user_line(exc)
    # A LimitError's sentence already says everything: no original line under it (Requirement 9.3).
    original = "" if isinstance(exc, LimitError) else original_line(exc)
    return {"sentence": _sentence(exc, n), "line": n, "original": original}
