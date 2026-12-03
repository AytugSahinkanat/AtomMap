"""Errors in plain words and the fresh namespace (code spec, Requirements 2.4, 9)."""

from __future__ import annotations

import pytest

from atommap.code import limits, run_user_code
from atommap.code.errors import explain


def run(code: str) -> dict:
    out = run_user_code(code, None, lambda m: None)
    limits.uninstall()
    return out


@pytest.mark.parametrize(
    "code, sentence, line",
    [
        ("x = 1\nprint(atom)\n", "Python doesn't know the name `atom`. Check the spelling on line 2.", 2),
        ("x = (1,\n", "Python can't read line 1. Look for a missing bracket, comma, colon or quote.", 1),
        ("if True:\nprint(1)\n", "The spaces at the start of line 2 don't match the lines around it. Use 4 spaces for each level.", 2),
        ("x = 1 + 'a'\n", "A value on line 1 has the wrong type for what the code does with it. The small line below says which.", 1),
        ("int('a')\n", "A value on line 1 isn't allowed there. The small line below says which.", 1),
        ("x = 5\nx.append(1)\n", "A `int` has no `append` on line 2. Check the spelling.", 2),
        ("a = [1]\n\nb = a[3]\n", "Line 3 asks for a place in a list that doesn't exist. Lists count from 0.", 3),
        ("d = {}\nd['k']\n", "Line 2 asks for the key 'k', which isn't there.", 2),
        ("1 / 0\n", "Line 1 divides by zero.", 1),
        ("import pandas\n", "Python can't find `pandas` on line 1. In this browser the Braket SDK, numpy, scipy and atommap are installed, nothing else.", 1),
        ("raise RuntimeError('boom')\n", "Something went wrong on line 1.", 1),
    ],
)
def test_each_error_becomes_one_plain_sentence_with_its_line(code, sentence, line):
    out = run(code)
    assert out["ok"] is False
    assert out["error"]["sentence"] == sentence
    assert out["error"]["line"] == line
    assert out["error"]["original"]  # the traceback's last line, for the small text


def test_the_line_is_in_the_visitors_code_also_when_the_error_is_deeper():
    code = "def f(v):\n    return v[5]\n\nf([1, 2])\n"
    out = run(code)
    assert out["error"]["line"] == 2  # the deepest frame of the visitor's own code
    assert out["error"]["original"].startswith("IndexError")


def test_a_limit_error_keeps_its_sentence():
    err = explain(limits.LimitError("This program has 14 atoms. The browser can simulate up to 10. Remove 4 atoms."))
    assert err["sentence"] == "This program has 14 atoms. The browser can simulate up to 10. Remove 4 atoms."
    assert err["original"] == ""


def test_a_limit_error_in_a_run_has_its_line_and_no_original_but_other_errors_keep_theirs():
    # A fake over-limit: raise the LimitError from the visitor's own code.
    out = run("from atommap.code.limits import LimitError\nraise LimitError('Too big. Make it smaller.')\n")
    assert out["error"] == {"sentence": "Too big. Make it smaller.", "line": 2, "original": ""}
    other = run("1 / 0\n")
    assert other["error"]["original"] == "ZeroDivisionError: division by zero"


def test_each_run_has_a_fresh_namespace_with_the_helpers():
    assert run("secret = 42\n")["ok"] is True
    out = run("print(secret)\n")
    assert out["error"]["sentence"].startswith("Python doesn't know the name `secret`")
    assert run("show_atoms; submit; assert challenge is None\n")["ok"] is True


def test_show_atoms_checks_its_arguments():
    msgs: list = []
    out = run_user_code("show_atoms([(0, 0), (6e-6, 0)], [0.5, 2])\n", None, msgs.append)
    limits.uninstall()
    assert out["error"]["sentence"].startswith("A value on line 1 isn't allowed there")
    assert "Every number in freq must be from 0 to 1" in out["error"]["original"]
    out = run_user_code("show_atoms([(0, 0), (6e-6, 0)], [0.5, 0.25], 6.4e-6)\n", None, msgs.append)
    limits.uninstall()
    assert out["ok"] is True
    assert msgs[-1]["positions_um"] == [[0.0, 0.0], [6.0, 0.0]]
    assert msgs[-1]["blockade_um"] == pytest.approx(6.4)


def test_submit_on_an_example_says_to_open_a_challenge():
    msgs: list = []
    out = run_user_code("ok = submit([0, 2])\nassert ok is False\n", None, msgs.append)
    limits.uninstall()
    assert out["ok"] is True
    assert msgs == [{"type": "notice", "text": "Open a challenge to submit an answer."}]


# --- plain messages for input() and threads (QA findings 4 and 5); the raw Python error stays under them ---
INPUT_SENTENCE = "This browser Python can't ask for typed input. Put the value in the code instead, like name = \"Ada\"."


def test_input_gets_its_own_sentence_and_keeps_the_raw_error(monkeypatch):
    class NoStdin:
        def readline(self, *a):
            raise OSError(29, "I/O error")

    monkeypatch.setattr("sys.stdin", NoStdin())
    out = run("name = input('name? ')\n")
    assert out["error"]["sentence"] == INPUT_SENTENCE
    assert out["error"]["line"] == 1
    assert out["error"]["original"] == "OSError: [Errno 29] I/O error"


def test_input_at_the_end_of_a_stream_gets_the_same_sentence(monkeypatch):
    import io

    monkeypatch.setattr("sys.stdin", io.StringIO(""))
    out = run("x = 1\nname = input()\n")
    assert out["error"]["sentence"] == INPUT_SENTENCE
    assert out["error"]["line"] == 2
    assert out["error"]["original"].startswith("EOFError")


def test_an_os_error_that_is_not_input_keeps_the_generic_sentence():
    out = run("open('no-such-file.txt')\n")
    assert out["error"]["sentence"] == "Something went wrong on line 1."
    assert out["error"]["original"].startswith("FileNotFoundError")


def test_the_thread_error_gets_its_own_sentence_and_keeps_the_raw_error():
    out = run("raise RuntimeError(\"can't start new thread\")\n")
    assert out["error"]["sentence"] == "This browser Python runs on one thread, so it can't start a new one."
    assert out["error"]["original"] == "RuntimeError: can't start new thread"
    assert run("raise RuntimeError('boom')\n")["error"]["sentence"] == "Something went wrong on line 1."