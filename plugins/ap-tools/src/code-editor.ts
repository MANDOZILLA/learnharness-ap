// Lightweight Java code box: a transparent textarea over a highlighted <pre>,
// plus a prefix autocomplete popup fed by keywords, AP Java names and identifiers already typed.

const KEYWORDS = [
  "abstract", "boolean", "break", "case", "catch", "char", "class", "continue", "default", "do", "double",
  "else", "extends", "final", "finally", "for", "if", "implements", "import", "instanceof", "int", "interface",
  "long", "new", "null", "private", "protected", "public", "return", "static", "super", "switch", "this",
  "throw", "throws", "true", "false", "try", "void", "while",
] as const;

const AP_NAMES = [
  "String", "Integer", "Double", "Math", "ArrayList", "List", "Object", "System", "println", "print",
  "length", "size", "get", "set", "add", "remove", "substring", "indexOf", "equals", "compareTo",
  "charAt", "toString", "abs", "pow", "sqrt", "random", "MAX_VALUE", "MIN_VALUE", "parseInt", "intValue",
] as const;

const KEYWORD_SET = new Set<string>(KEYWORDS);
const PRIMITIVES = new Set(["int", "double", "boolean", "char", "long", "void"]);
const MAX_SUGGESTIONS = 8;

const TOKEN = /(\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$))|("(?:\\.|[^"\\\n])*"?|'(?:\\.|[^'\\\n])*'?)|(\b\d+(?:\.\d+)?[dDfFlL]?\b)|([A-Za-z_$][\w$]*)/g;

function escapeHtml(text: string): string {
  return text.replace(/[&<>]/g, ch => (ch === "&" ? "&amp;" : ch === "<" ? "&lt;" : "&gt;"));
}

export function highlightJava(source: string): string {
  let html = "";
  let last = 0;
  for (const match of source.matchAll(TOKEN)) {
    const index = match.index ?? 0;
    html += escapeHtml(source.slice(last, index));
    const [text, comment, str, num, word] = match;
    let cls = "";
    if (comment) cls = "comment";
    else if (str) cls = "string";
    else if (num) cls = "number";
    else if (word) {
      if (PRIMITIVES.has(word)) cls = "type";
      else if (KEYWORD_SET.has(word)) cls = "keyword";
      else if (/^[A-Z]/.test(word)) cls = "type";
      else if (/^\s*\(/.test(source.slice(index + word.length))) cls = "call";
    }
    html += cls ? `<span class="lh-tok-${cls}">${escapeHtml(text)}</span>` : escapeHtml(text);
    last = index + text.length;
  }
  // Trailing newline keeps the <pre> as tall as the textarea's last empty line.
  return html + escapeHtml(source.slice(last)) + "\n";
}

/** Ranked completions for `prefix`: identifiers in the text first, then keywords and AP names. */
export function completionsFor(source: string, prefix: string, caret: number): string[] {
  if (!prefix) return [];
  const lower = prefix.toLowerCase();
  const seen = new Set<string>();
  const local: string[] = [];
  for (const match of source.matchAll(/[A-Za-z_$][\w$]*/g)) {
    const word = match[0];
    const start = match.index ?? 0;
    // Skip the word currently being typed.
    if (start <= caret && caret <= start + word.length) continue;
    if (!seen.has(word)) { seen.add(word); local.push(word); }
  }
  const pick = (words: readonly string[]) => words.filter(word => word !== prefix && word.toLowerCase().startsWith(lower));
  const ordered = [...pick(local).sort((a, b) => a.length - b.length), ...pick(KEYWORDS), ...pick(AP_NAMES)];
  return [...new Set(ordered)].slice(0, MAX_SUGGESTIONS);
}

export type CodeBox = {
  wrap: HTMLDivElement;
  textarea: HTMLTextAreaElement;
  /** Re-render after the value was set from outside. */
  refresh(): void;
  /** Host-routed keys; returns true when the popup consumed it. */
  key(key: string): boolean;
  dispose(): void;
};

export function createCodeBox(doc: Document, textarea: HTMLTextAreaElement): CodeBox {
  const wrap = doc.createElement("div");
  wrap.className = "lh-code";
  const pre = doc.createElement("pre");
  pre.className = "lh-code__hl";
  pre.setAttribute("aria-hidden", "true");
  const popup = doc.createElement("ul");
  popup.className = "lh-code__popup";
  popup.setAttribute("role", "listbox");
  popup.hidden = true;
  textarea.classList.add("lh-code__input");
  wrap.append(pre, textarea, popup);

  let items: string[] = [];
  let selected = 0;
  let prefixStart = 0;

  const render = () => {
    pre.innerHTML = highlightJava(textarea.value);
    pre.scrollTop = textarea.scrollTop;
    pre.scrollLeft = textarea.scrollLeft;
  };

  const close = () => {
    items = [];
    popup.hidden = true;
    popup.replaceChildren();
  };

  const caretPosition = (index: number): { left: number; top: number } => {
    const style = doc.defaultView!.getComputedStyle(textarea);
    const before = textarea.value.slice(0, index);
    const line = before.split("\n").length - 1;
    const column = index - (before.lastIndexOf("\n") + 1);
    const probe = doc.createElement("span");
    probe.textContent = "0000000000";
    probe.style.cssText = `position:absolute;visibility:hidden;white-space:pre;font:${style.font};`;
    wrap.append(probe);
    const charWidth = probe.getBoundingClientRect().width / 10 || 8;
    probe.remove();
    const lineHeight = parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.5 || 20;
    return {
      left: textarea.offsetLeft + parseFloat(style.paddingLeft) + column * charWidth - textarea.scrollLeft,
      top: textarea.offsetTop + parseFloat(style.paddingTop) + (line + 1) * lineHeight - textarea.scrollTop,
    };
  };

  const paint = () => {
    popup.replaceChildren(...items.map((word, index) => {
      const li = doc.createElement("li");
      li.className = "lh-code__item";
      li.setAttribute("role", "option");
      li.setAttribute("aria-selected", String(index === selected));
      li.textContent = word;
      li.addEventListener("mousedown", event => { event.preventDefault(); selected = index; accept(); });
      return li;
    }));
  };

  const suggest = () => {
    const caret = textarea.selectionStart ?? 0;
    if (textarea.readOnly || caret !== textarea.selectionEnd) return close();
    const prefix = /[A-Za-z_$][\w$]*$/.exec(textarea.value.slice(0, caret))?.[0] ?? "";
    items = completionsFor(textarea.value, prefix, caret);
    if (!items.length) return close();
    prefixStart = caret - prefix.length;
    selected = 0;
    const { left, top } = caretPosition(prefixStart);
    popup.style.left = `${Math.max(0, left)}px`;
    popup.style.top = `${top}px`;
    popup.hidden = false;
    paint();
  };

  const accept = () => {
    const word = items[selected];
    if (!word) return close();
    const caret = textarea.selectionStart ?? 0;
    textarea.setRangeText(word, prefixStart, caret, "end");
    close();
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
  };

  const onInput = (event: Event) => {
    render();
    // Only typing opens the popup; programmatic/accept input events do not.
    if (event instanceof InputEvent && (event.inputType === "insertText" || event.inputType === "deleteContentBackward")) suggest();
    else close();
  };
  const onScroll = () => { pre.scrollTop = textarea.scrollTop; pre.scrollLeft = textarea.scrollLeft; close(); };
  const onKeyDown = (event: KeyboardEvent) => {
    if (popup.hidden) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      selected = (selected + (event.key === "ArrowDown" ? 1 : items.length - 1)) % items.length;
      paint();
    } else if (event.key === "ArrowLeft" || event.key === "ArrowRight" || event.key === "Home" || event.key === "End") {
      close();
    }
  };
  const onBlur = () => close();

  textarea.addEventListener("input", onInput);
  textarea.addEventListener("scroll", onScroll);
  textarea.addEventListener("keydown", onKeyDown);
  textarea.addEventListener("blur", onBlur);
  textarea.addEventListener("click", close);
  render();

  return {
    wrap,
    textarea,
    refresh() { render(); close(); },
    key(key) {
      if (popup.hidden || !items.length) return false;
      if (key === "Tab" || key === "Enter") { accept(); return true; }
      if (key === "Escape") { close(); return true; }
      return false;
    },
    dispose() {
      textarea.removeEventListener("input", onInput);
      textarea.removeEventListener("scroll", onScroll);
      textarea.removeEventListener("keydown", onKeyDown);
      textarea.removeEventListener("blur", onBlur);
      textarea.removeEventListener("click", close);
      wrap.remove();
    },
  };
}
