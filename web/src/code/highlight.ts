// The colours of the Editor (code spec, Requirement 4.6; design "The Editor"): one pure function that cuts
// Python text into tokens by kind. No DOM, no editor library, never throws. The Editor's mirror paints the
// tokens as spans.
//
// What is promised: one list per line of `text.split("\n")`, the texts of a list joined are exactly that line,
// and no token is empty. Bad input (an unclosed string or bracket) is coloured as far as it can be and
// never reaches the next line, except a triple-quoted string, which runs on by its nature.

export type TokenKind = "comment" | "string" | "number" | "keyword" | "call" | "class" | "operator" | "plain";

export interface Token {
  kind: TokenKind;
  text: string;
}

const KEYWORDS: ReadonlySet<string> = new Set([
  "False", "None", "True", "and", "as", "assert", "async", "await", "break", "class", "continue", "def", "del",
  "elif", "else", "except", "finally", "for", "from", "global", "if", "import", "in", "is", "lambda", "nonlocal",
  "not", "or", "pass", "raise", "return", "try", "while", "with", "yield",
]);

const IDENT = /[\p{L}_][\p{L}\p{N}_]*/uy;
const NUMBER = /(?:0[xX][0-9a-fA-F_]+|0[bB][01_]+|0[oO][0-7_]+|(?:\d[\d_]*\.?[\d_]*|\.\d[\d_]*)(?:[eE][+-]?\d+)?)[jJ]?/y;
const OPERATOR = /[-+*/%=<>!&|^~@]+/y;
const STRING_PREFIX = /^(?:[rRbBuUfF]|[rR][bBfF]|[bBfF][rR])$/;

function sticky(re: RegExp, s: string, at: number): string | null {
  re.lastIndex = at;
  const m = re.exec(s);
  return m && m[0] !== "" ? m[0] : null;
}

/** The index just after the closing triple quote (skipping backslash pairs), or -1 when the line has none. */
function closeTriple(line: string, from: number, quote: string): number {
  for (let i = from; i < line.length; ) {
    if (line[i] === "\\") i += 2;
    else if (line.startsWith(quote, i)) return i + 3;
    else i++;
  }
  return -1;
}

/** The index just after the closing quote of a one-line string that starts after `from`; the line's length when unclosed. */
function closeSingle(line: string, from: number, quote: string): number {
  for (let i = from; i < line.length; ) {
    if (line[i] === "\\") i += 2;
    else if (line[i] === quote) return i + 1;
    else i++;
  }
  return line.length;
}

export function tokenize(text: string): Token[][] {
  // The quote of the triple-quoted string that runs over the end of the last line, or "".
  let open = "";
  return text.split("\n").map((line) => {
    const out: Token[] = [];
    const push = (kind: TokenKind, from: number, to: number): void => {
      if (to <= from) return;
      const t = line.slice(from, to);
      const last = out[out.length - 1];
      if (last && last.kind === kind && (kind === "plain" || kind === "string" || kind === "operator")) last.text += t;
      else out.push({ kind, text: t });
    };
    let i = 0;
    if (open !== "") {
      const end = closeTriple(line, 0, open);
      if (end < 0) {
        push("string", 0, line.length);
        return out;
      }
      push("string", 0, end);
      open = "";
      i = end;
    }
    while (i < line.length) {
      const ch = line[i];
      if (ch === "#") {
        push("comment", i, line.length);
        break;
      }
      if (ch === '"' || ch === "'") {
        i = string(i, i);
        continue;
      }
      const id = sticky(IDENT, line, i);
      if (id !== null) {
        const next = line[i + id.length];
        if ((next === '"' || next === "'") && STRING_PREFIX.test(id)) {
          i = string(i, i + id.length);
          continue;
        }
        const kind: TokenKind = KEYWORDS.has(id) ? "keyword" : /^[A-Z][a-z]/.test(id) ? "class" : next === "(" ? "call" : "plain";
        push(kind, i, i + id.length);
        i += id.length;
        continue;
      }
      const startsNumber = /\d/.test(ch) || (ch === "." && /\d/.test(line[i + 1] ?? "") && !/[\w)\]]/.test(line[i - 1] ?? ""));
      const num = startsNumber ? sticky(NUMBER, line, i) : null;
      if (num !== null) {
        push("number", i, i + num.length);
        i += num.length;
        continue;
      }
      const op = sticky(OPERATOR, line, i);
      if (op !== null) {
        push("operator", i, i + op.length);
        i += op.length;
        continue;
      }
      push("plain", i, i + 1);
      i++;
    }
    return out;

    /** A string that starts at `from` (prefix included) with its quote at `q`; returns where the next token starts. */
    function string(from: number, q: number): number {
      const quote = line[q];
      const triple = quote.repeat(3);
      if (line.startsWith(triple, q)) {
        const end = closeTriple(line, q + 3, triple);
        if (end < 0) {
          open = triple;
          push("string", from, line.length);
          return line.length;
        }
        push("string", from, end);
        return end;
      }
      const end = closeSingle(line, q + 1, quote);
      push("string", from, end);
      return end;
    }
  });
}
