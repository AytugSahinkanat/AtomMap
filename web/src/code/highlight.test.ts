// The tokenizer of the Editor's colours (code spec, task 10; Property 7). Pure, so these are native tests.
import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { tokenize, type TokenKind } from "./highlight";
import { ITEMS } from "./items";

const PY = import.meta.glob("../../../engine/src/atommap/code/items/*.py", { query: "?raw", import: "default", eager: true }) as Record<string, string>;

/** The tokens of one line as "kind:text" pairs, plain ones left out. */
function marks(line: string): string[] {
  return tokenize(line)[0].filter((t) => t.kind !== "plain").map((t) => `${t.kind}:${t.text}`);
}
/** The kind of the token that holds the first occurrence of `text` (plain runs are merged, so it is the run that holds it). */
function kindOf(line: string, text: string): TokenKind | undefined {
  const at = line.indexOf(text);
  let pos = 0;
  for (const t of tokenize(line)[0]) {
    if (at >= pos && at < pos + t.text.length) return t.kind;
    pos += t.text.length;
  }
  return undefined;
}

describe("the kinds", () => {
  it("comment: from the # to the end of the line, also after code", () => {
    expect(marks("# a ring")).toEqual(["comment:# a ring"]);
    expect(marks("x = 1  # one")).toEqual(["operator:=", "number:1", "comment:# one"]);
  });
  it("string: single, double, with a prefix and with an escaped quote", () => {
    expect(marks('a = "hi"')).toEqual(["operator:=", 'string:"hi"']);
    expect(marks("a = 'hi'")).toEqual(["operator:=", "string:'hi'"]);
    expect(marks('print(f"n = {n}")')).toEqual(["call:print", 'string:f"n = {n}"']);
    expect(marks(String.raw`s = "a\"b" + c`)).toEqual(["operator:=", String.raw`string:"a\"b"`, "operator:+"]);
  });
  it("number: the plain, the decimal and the exponent forms", () => {
    for (const n of ["6", "0.25e-6", "15.8e6", "5.42e-24", "1_000", ".5", "0x1F"]) expect(kindOf(`x = ${n}`, n), n).toBe("number");
    expect(marks("a = 15.8e6")).toEqual(["operator:=", "number:15.8e6"]);
  });
  it("keyword: whole names only", () => {
    for (const k of ["import", "from", "for", "in", "if", "else", "return", "def", "class", "None", "True", "not", "and"]) {
      expect(kindOf(`${k} x`, k), k).toBe("keyword");
    }
    expect(marks("for i in range(6):")).toEqual(["keyword:for", "keyword:in", "call:range", "number:6"]);
  });
  it("call: a name right before an open bracket", () => {
    expect(marks("show_atoms(ring)")).toEqual(["call:show_atoms"]);
    expect(marks("a.draw(1)")).toEqual(["call:draw", "number:1"]);
    expect(kindOf("show_atoms (ring)", "show_atoms")).toBe("plain");
    expect(kindOf("if(x):", "if")).toBe("keyword");
  });
  it("class: a capital and then a lower-case letter", () => {
    expect(kindOf("r = Register()", "Register")).toBe("class");
    expect(kindOf("x = LocalSimulator('braket_ahs')", "LocalSimulator")).toBe("class");
    expect(kindOf("x = RING", "RING")).toBe("plain");
    expect(kindOf("x = A", "A")).toBe("plain");
  });
  it("operator: runs of operator characters", () => {
    expect(marks("a == b")).toEqual(["operator:=="]);
    expect(marks("x += 2 ** 3")).toEqual(["operator:+=", "number:2", "operator:**", "number:3"]);
    expect(marks("def f() -> int:")).toEqual(["keyword:def", "call:f", "operator:->"]);
  });
  it("plain: everything else, brackets and punctuation included", () => {
    expect(marks("(a, [b], {c}): ;")).toEqual([]);
    expect(tokenize("")).toEqual([[]]);
  });
});

describe("the traps", () => {
  it("a # inside a string is not a comment", () => {
    expect(marks('t = "a # b"')).toEqual(["operator:=", 'string:"a # b"']);
    expect(marks("t = 'a # b'  # real")).toEqual(["operator:=", "string:'a # b'", "comment:# real"]);
  });
  it("a keyword inside a longer name is not a keyword", () => {
    for (const n of ["format", "import_x", "ximport", "iffy", "for_each", "notebook", "Nonexistent", "isolate"]) {
      expect(kindOf(`${n} = 1`, n), n).not.toBe("keyword");
    }
    expect(marks("import_x = format(1)")).toEqual(["operator:=", "call:format", "number:1"]);
  });
  it("a number is not found inside a name", () => {
    expect(marks("x1 = a2b")).toEqual(["operator:="]);
  });
  it("a triple-quoted string over three lines carries its state", () => {
    const lines = tokenize('a = """one\ntwo # not a comment\nthree""" + b  # c');
    expect(lines).toHaveLength(3);
    expect(lines[0].map((t) => t.kind)).toEqual(["plain", "operator", "plain", "string"]);
    expect(lines[0][3].text).toBe('"""one');
    expect(lines[1]).toEqual([{ kind: "string", text: "two # not a comment" }]);
    expect(lines[2].map((t) => `${t.kind}:${t.text}`)).toEqual(['string:three"""', "plain: ", "operator:+", "plain: b  ", "comment:# c"]);
    // after the end, the next line is code again
    expect(tokenize("'''x\ny'''\nz = 1")[2].map((t) => t.kind)).toContain("number");
  });
  it("an unclosed string is coloured to the end of its line and the next line is code", () => {
    const lines = tokenize('s = "open # x\nn = 5');
    expect(lines[0].map((t) => `${t.kind}:${t.text}`)).toEqual(["plain:s ", "operator:=", "plain: ", 'string:"open # x']);
    expect(lines[1].map((t) => t.kind)).toContain("number");
    // unclosed triple quotes: everything after is a string, nothing breaks
    expect(tokenize('"""open\nx = 1').map((l) => l.map((t) => t.kind))).toEqual([["string"], ["string"]]);
    expect(tokenize('x = "a\\')[0].at(-1)).toEqual({ kind: "string", text: '"a\\' });
  });
  it("an unclosed bracket changes nothing", () => {
    expect(marks("show_atoms(ring, [1, 2")).toEqual(["call:show_atoms", "number:1", "number:2"]);
    expect(marks("))] }")).toEqual([]);
  });
  it("does not throw on odd characters", () => {
    for (const s of ["\u0000", "😀 = 1", "\r\n", "\\", "é = Éa(", "'", '"', '"""', "1e", "1.", ".", "0x", "f'", "rb'x"]) {
      expect(() => tokenize(s), JSON.stringify(s)).not.toThrow();
    }
  });
});

describe("Property 7: the colouring loses nothing", () => {
  const CHECK = (text: string): void => {
    const lines = text.split("\n");
    const out = tokenize(text);
    expect(out).toHaveLength(lines.length);
    out.forEach((tokens, i) => {
      expect(tokens.map((t) => t.text).join("")).toBe(lines[i]);
      for (const t of tokens) expect(t.text).not.toBe("");
    });
  };
  const PIECES = ["#", '"', "'", '"""', "'''", "\\", "(", ")", "[", "]", "\n", " ", "    ", "=", "==", "+", "-", "*", "e", "E", "0", "1", ".", "_", "if", "in", "import", "format", "Foo", "foo(", "f", "r", "b", "6", "0.25e-6", "15.8e6", "5.42e-24", "é", "😀", "\r", "\t"];
  it("holds for any text", () => {
    fc.assert(fc.property(fc.string({ unit: "binary" }), CHECK), { numRuns: 500 });
  });
  it("holds for any mix of code-like pieces", () => {
    fc.assert(fc.property(fc.array(fc.constantFrom(...PIECES), { maxLength: 60 }).map((a) => a.join("")), CHECK), { numRuns: 1000 });
  });
  it("holds for every Item's starting code, and colours it", () => {
    for (const item of ITEMS) {
      const key = Object.keys(PY).find((k) => k.endsWith(`/items/${item.file}`))!;
      const text = PY[key].replace(/\r\n/g, "\n");
      CHECK(text);
      expect(tokenize(text).flat().some((t) => t.kind !== "plain"), item.id).toBe(true);
    }
  });
});


