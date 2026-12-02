// The Editor (code spec, Requirement 4; design "The Editor"): a plain textarea with line numbers,
// and a mirror behind it that paints the colours of the code and the current Guide step's lines. No editor library.
//
// Keys: Tab inserts 4 spaces (or indents the selected lines), Shift+Tab removes up to 4 at the
// start of each selected line, Ctrl/Cmd+Enter runs. After Escape the next Tab leaves the editor.
import { tokenize } from "./highlight";
import { EDITOR_HELP } from "./messages";

export const INDENT = "    ";

export interface Edit {
  text: string;
  start: number;
  end: number;
}

function lineStart(text: string, i: number): number {
  return text.lastIndexOf("\n", i - 1) + 1;
}

/** Tab: 4 spaces at the cursor, or 4 more at the start of every line the selection touches. */
export function indent(text: string, start: number, end: number): Edit {
  const block = text.slice(start, end);
  if (!block.includes("\n")) {
    return { text: text.slice(0, start) + INDENT + text.slice(end), start: start + INDENT.length, end: start + INDENT.length };
  }
  const from = lineStart(text, start);
  // A selection that ends right after a newline does not touch the next line.
  const to = end > start && text[end - 1] === "\n" ? end - 1 : end;
  const lines = text.slice(from, to).split("\n");
  const out = lines.map((l) => INDENT + l).join("\n");
  return {
    text: text.slice(0, from) + out + text.slice(to),
    start: start + INDENT.length,
    end: end + INDENT.length * lines.length,
  };
}

/** Shift+Tab: up to 4 spaces fewer at the start of every line the selection touches. */
export function outdent(text: string, start: number, end: number): Edit {
  const from = lineStart(text, start);
  const to = end > start && text[end - 1] === "\n" ? end - 1 : end;
  const lines = text.slice(from, to).split("\n");
  let removedFirst = 0;
  let removed = 0;
  const out = lines
    .map((l, i) => {
      const n = /^ {0,4}/.exec(l)![0].length;
      if (i === 0) removedFirst = n;
      removed += n;
      return l.slice(n);
    })
    .join("\n");
  const newStart = Math.max(from, start - removedFirst);
  return { text: text.slice(0, from) + out + text.slice(to), start: newStart, end: Math.max(newStart, end - removed) };
}

export interface Editor {
  el: HTMLElement;
  textarea: HTMLTextAreaElement;
  get value(): string;
  /** Put in new code (an Item's code): no change event. */
  setValue(text: string): void;
  /** The lines (1-based) to highlight. */
  setHighlight(lines: readonly number[]): void;
}

export interface EditorDeps {
  onRun(): void;
  onChange(): void;
}

let editorCount = 0;

export function createEditor(deps: EditorDeps): Editor {
  const id = `code-editor-${++editorCount}`;
  const el = document.createElement("div");
  el.className = "code-editor";
  const gutter = document.createElement("div");
  gutter.className = "code-gutter";
  gutter.setAttribute("aria-hidden", "true");
  const gutterInner = document.createElement("div");
  gutter.append(gutterInner);
  const wrap = document.createElement("div");
  wrap.className = "code-edit-wrap";
  const mirror = document.createElement("pre");
  mirror.className = "code-mirror";
  mirror.setAttribute("aria-hidden", "true");
  const mirrorInner = document.createElement("div");
  mirror.append(mirrorInner);
  const ta = document.createElement("textarea");
  ta.className = "code-text";
  ta.id = id;
  ta.spellcheck = false;
  ta.setAttribute("autocapitalize", "off");
  ta.setAttribute("autocomplete", "off");
  ta.setAttribute("autocorrect", "off");
  ta.setAttribute("wrap", "off");
  ta.setAttribute("aria-label", "Your code");
  const help = document.createElement("p");
  help.className = "visually-hidden";
  help.id = `${id}-help`;
  help.textContent = EDITOR_HELP;
  ta.setAttribute("aria-describedby", help.id);
  wrap.append(mirror, ta);
  el.append(gutter, wrap, help);

  let highlight = new Set<number>();
  let lineCount = -1;

  function paint(): void {
    const lines = ta.value.split("\n");
    if (lines.length !== lineCount) {
      lineCount = lines.length;
      gutterInner.replaceChildren(
        ...lines.map((_, i) => {
          const d = document.createElement("div");
          d.textContent = String(i + 1);
          return d;
        }),
      );
    }
    // The mirror has the same text and font, so its line boxes sit under the textarea's lines.
    // The tokens are spans in that text; plain text stays a bare text node. An empty line holds one space so
    // it keeps its height. The band is on the line's div, under the spans.
    mirrorInner.replaceChildren(
      ...tokenize(ta.value).map((tokens) => {
        const d = document.createElement("div");
        if (tokens.length === 0) d.textContent = " ";
        for (const t of tokens) {
          if (t.kind === "plain") d.append(t.text);
          else {
            const s = document.createElement("span");
            s.className = `tok tok-${t.kind}`;
            s.textContent = t.text;
            d.append(s);
          }
        }
        return d;
      }),
    );
    gutterInner.querySelectorAll("div").forEach((d, i) => d.classList.toggle("is-hl", highlight.has(i + 1)));
    mirrorInner.querySelectorAll("div").forEach((d, i) => d.classList.toggle("is-hl", highlight.has(i + 1)));
    follow();
  }

  function follow(): void {
    gutterInner.style.transform = `translateY(${-ta.scrollTop}px)`;
    mirrorInner.style.transform = `translate(${-ta.scrollLeft}px, ${-ta.scrollTop}px)`;
  }

  /** Replace the whole text, keeping undo where the browser supports it. */
  function apply(e: Edit): void {
    const top = ta.scrollTop;
    const left = ta.scrollLeft;
    ta.focus();
    ta.select();
    const ok = typeof document.execCommand === "function" && document.execCommand("insertText", false, e.text);
    if (!ok || ta.value !== e.text) ta.value = e.text;
    ta.setSelectionRange(e.start, e.end);
    ta.scrollTop = top;
    ta.scrollLeft = left;
    paint();
    deps.onChange();
  }

  let escaped = false;
  ta.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape") {
      escaped = true;
      return;
    }
    if (ev.key === "Tab") {
      if (escaped || ev.ctrlKey || ev.altKey || ev.metaKey) {
        escaped = false;
        return; // the focus leaves the editor
      }
      ev.preventDefault();
      apply((ev.shiftKey ? outdent : indent)(ta.value, ta.selectionStart, ta.selectionEnd));
      return;
    }
    escaped = false;
    if (ev.key === "Enter" && (ev.ctrlKey || ev.metaKey)) {
      ev.preventDefault();
      deps.onRun();
    }
  });
  ta.addEventListener("blur", () => (escaped = false));
  ta.addEventListener("input", () => {
    paint();
    deps.onChange();
  });
  ta.addEventListener("scroll", follow);

  return {
    el,
    textarea: ta,
    get value() {
      return ta.value;
    },
    setValue(text) {
      ta.value = text;
      ta.scrollTop = 0;
      ta.scrollLeft = 0;
      paint();
    },
    setHighlight(lines) {
      highlight = new Set(lines);
      paint();
      // Bring the first highlighted line into view, without moving the page.
      const first = Math.min(...lines);
      if (Number.isFinite(first)) {
        const lh = parseFloat(getComputedStyle(ta).lineHeight) || 18;
        const top = (first - 1) * lh;
        if (top < ta.scrollTop || top > ta.scrollTop + ta.clientHeight - 2 * lh) {
          ta.scrollTop = Math.max(0, top - 2 * lh);
          follow();
        }
      }
    },
  };
}
