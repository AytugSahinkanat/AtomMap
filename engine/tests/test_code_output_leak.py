"""A Run that ends in the middle of a line leaves nothing for the next Run (QA finding 2).

The browser's stdout hands over whole lines only and keeps the rest until a newline comes. A failed
``input("name? ")`` wrote its prompt without one, so the next Run printed ``name? hi``. The fake
stdout below does the same as the browser's: it keeps an unfinished line in ``pending``.
"""
from __future__ import annotations

import io
import sys
from contextlib import contextmanager
from typing import Iterator

from atommap.code import limits, run_user_code


class BatchedOut:
    def __init__(self) -> None:
        self.lines: list[str] = []
        self.pending = ""

    def write(self, text: str) -> int:
        self.pending += text
        while "\n" in self.pending:
            line, self.pending = self.pending.split("\n", 1)
            self.lines.append(line)
        return len(text)

    def flush(self) -> None:  # the browser's stream does not hand over an unfinished line on flush
        pass


class NoInput(io.StringIO):
    def readline(self, *a: object) -> str:
        raise OSError(29, "I/O error")


@contextmanager
def browser_stdout() -> Iterator[BatchedOut]:
    """The fake goes in inside the test: pytest puts its own capture back when a test starts."""
    fake = BatchedOut()
    old_out, old_in = sys.stdout, sys.stdin
    sys.stdout, sys.stdin = fake, NoInput()
    try:
        yield fake
    finally:
        sys.stdout, sys.stdin = old_out, old_in


def run(code: str) -> dict:
    result = run_user_code(code, None, lambda m: None)
    limits.uninstall()
    return result


def test_after_a_failed_input_the_next_run_prints_only_its_own_output() -> None:
    with browser_stdout() as out:
        assert run("x = input('name? ')\n")["ok"] is False
        out.lines.clear()
        assert run("print('hi')\n")["ok"] is True
        assert out.lines == ["hi"]
        assert out.pending == ""


def test_the_prompt_stays_with_the_run_that_wrote_it() -> None:
    with browser_stdout() as out:
        run("x = input('name? ')\n")
        assert out.lines == ["name? "]
        assert out.pending == ""


def test_a_print_without_a_newline_does_not_leak_either() -> None:
    with browser_stdout() as out:
        assert run("print('a', end='')\n")["ok"] is True
        assert out.lines == ["a"]
        run("print('b')\n")
        assert out.lines == ["a", "b"]


def test_a_run_that_ends_on_a_whole_line_gets_no_extra_line() -> None:
    with browser_stdout() as out:
        run("print('a')\nprint('b')\n")
        assert out.lines == ["a", "b"]


def test_stdout_is_the_real_one_again_after_the_run() -> None:
    with browser_stdout() as out:
        run("print('a')\n")
        assert sys.stdout is out
        run("1 / 0\n")
        assert sys.stdout is out