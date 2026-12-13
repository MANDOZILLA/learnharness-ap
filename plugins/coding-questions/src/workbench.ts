import { Compartment, type Extension } from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
import { indentLess, indentMore, insertNewlineAndIndent } from "@codemirror/commands";
import { readOptions, type CodingPayload } from "./contract.ts";
import { createCodeView } from "./editor.ts";
import { readTestResult, type CodingTestResult } from "./test-result.ts";

/** Frontend capabilities the workbench needs; absent in isolated renders (Run is then hidden). */
export type WorkbenchBridge = {
  call<T = unknown>(operation: string, input?: unknown): Promise<T>;
};

type WorkbenchOptions = {
  id: string;
  payload: CodingPayload;
  signal: AbortSignal;
  bridge?: WorkbenchBridge;
  isActive(): boolean;
};

const RUN_OPERATION = "runTests";
const WIDTH_KEY = "lh-coding-panel-width";
const MIN_WIDTH = 320;
const DOCK_SELECTORS = [
  ['[data-testid="plugin-question-dock"]', 'form button[type="submit"]'],
  ['[data-testid="plugin-problem-dock"]', '[data-testid="practice-send"]'],
] as const;

/** Best-effort highlighting for the test driver, keyed on the program that reads it. */
export function testsLanguage(program: string, fallback: string): string {
  const name = program.replace(/\\/g, "/").split("/").pop()!.toLowerCase().replace(/\.exe$/, "");
  if (/^python\d*(\.\d+)?$|^py$/.test(name)) return "python";
  if (name === "node" || name === "deno" || name === "bun") return "javascript";
  if (/^(sh|bash|zsh|dash)$/.test(name)) return "shell";
  if (name === "pwsh" || name === "powershell") return "powershell";
  return fallback;
}

function clampWidth(width: number, viewport: number): number {
  return Math.round(Math.max(MIN_WIDTH, Math.min(width, viewport * 0.85)));
}

/** Only one workbench is popped out at a time; popping another docks the previous. */
let poppedOut: { dock(): void } | null = null;

export function mountWorkbench(container: HTMLElement, options: WorkbenchOptions) {
  const document = container.ownerDocument;
  const window = document.defaultView!;
  const { allowRun, testsVisible } = readOptions(options.payload);
  const canRun = allowRun && options.bridge !== undefined;

  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const button = (label: string, className: string, title?: string) => {
    const node = el("button", `lh-coding-btn ${className}`, label);
    node.type = "button";
    if (title) node.title = title;
    return node;
  };

  // anchor stays in the host dock; bench moves between anchor and the side panel.
  const anchor = el("div", "lh-coding-anchor");
  const bench = el("div", "lh-coding-workbench");
  const toolbar = el("div", "lh-coding-toolbar");
  const tabs = el("div", "lh-coding-tabs");
  const codeTab = button("Code", "lh-coding-tab");
  const testsTab = button("Tests", "lh-coding-tab");
  const actions = el("div", "lh-coding-actions");
  const runButton = button("▶ Run", "lh-coding-btn--run", "Run the tests on your code (not graded)");
  const popButton = button("⇱ Pop out", "lh-coding-btn--pop", "Open the editor in a side panel");
  const maxButton = button("⤢ Maximize", "lh-coding-btn--max", "Fill the screen");
  const submitButton = button("Submit", "lh-coding-btn--submit", "Submit your answer (Ctrl+Enter)");
  const codeHost = el("div", "lh-coding-pane lh-coding-pane--code");
  const testsHost = el("div", "lh-coding-pane lh-coding-pane--tests");
  const output = el("div", "lh-coding-run-output");
  output.setAttribute("aria-live", "polite");
  const placeholder = el("div", "lh-coding-placeholder");
  const placeholderText = el("span", undefined, "Editor is open in the side panel.");
  const dockBackInline = button("Dock back", "lh-coding-btn--dock");
  placeholder.append(placeholderText, dockBackInline);

  if (testsVisible) { tabs.append(codeTab, testsTab); toolbar.append(tabs); }
  toolbar.append(actions);
  if (canRun) actions.append(runButton);
  actions.append(maxButton, popButton, submitButton);
  bench.append(toolbar, codeHost);
  if (testsVisible) bench.append(testsHost);
  bench.append(output);
  anchor.append(bench);
  container.append(anchor);

  let view: EditorView | null = null;
  let testsView: ReturnType<typeof createCodeView> | null = null;
  let disposed = false;
  let running = false;
  let popped = false;
  let maximized = false;
  let panel: HTMLElement | null = null;
  let observer: MutationObserver | null = null;
  let detachResize: (() => void) | null = null;

  const hostSubmit = (): HTMLButtonElement | null => {
    for (const [dock, selector] of DOCK_SELECTORS) {
      const root = anchor.closest(dock);
      if (root) return root.querySelector<HTMLButtonElement>(selector);
    }
    return null;
  };
  const clickHostSubmit = () => {
    const target = hostSubmit();
    if (target && !target.disabled) target.click();
    return true;
  };

  // Outside the host dock its key routing no longer reaches the editor, so bind it here.
  const poppedKeys = new Compartment();
  const poppedKeymap: Extension = keymap.of([
    { key: "Tab", run: indentMore, shift: indentLess },
    { key: "Enter", run: insertNewlineAndIndent },
    { key: "Mod-Enter", run: clickHostSubmit },
  ]);
  const editorExtensions: Extension = poppedKeys.of([]);

  const showTab = (tab: "code" | "tests") => {
    codeHost.hidden = tab !== "code";
    testsHost.hidden = tab !== "tests";
    codeTab.setAttribute("aria-pressed", String(tab === "code"));
    testsTab.setAttribute("aria-pressed", String(tab === "tests"));
    if (tab === "tests" && !testsView) {
      testsView = createCodeView(testsHost, testsLanguage(options.payload.tests.program, options.payload.language), options.payload.tests.code, false, undefined, [], "Test code");
    }
    if (tab === "code") view?.requestMeasure();
  };

  const renderResult = (result: CodingTestResult | { error: string }) => {
    output.replaceChildren();
    const status = el("div", "lh-coding-run-status");
    if ("error" in result) {
      status.dataset.testStatus = "error";
      status.textContent = `Could not run: ${result.error}`;
      output.append(status);
      return;
    }
    status.dataset.testStatus = result.status;
    status.textContent = result.status === "passed" ? "✓ Tests passed (not graded)"
      : result.status === "failed" ? `✗ Tests failed (exit ${result.exitCode}) — not graded`
      : "Could not run the tests";
    output.append(status);
    if (result.message) output.append(el("p", "lh-coding-run-message", result.message));
    for (const [label, text, truncated] of [["Output", result.stdout, result.stdoutTruncated], ["Errors", result.stderr, result.stderrTruncated]] as const) {
      if (text === "") continue;
      const block = el("div", "lh-coding-run-block");
      block.append(el("div", "lh-coding-run-label", truncated ? `${label} (truncated at 64 KiB)` : label), el("pre", undefined, text));
      output.append(block);
    }
  };

  const refresh = () => {
    if (disposed) return;
    const active = options.isActive();
    runButton.disabled = running || !active;
    runButton.textContent = running ? "Running…" : "▶ Run";
    const target = hostSubmit();
    submitButton.hidden = !popped;
    submitButton.disabled = !target || target.disabled;
    popButton.textContent = popped ? "⇲ Dock back" : "⇱ Pop out";
    popButton.title = popped ? "Return the editor to the chat" : "Open the editor in a side panel";
    maxButton.hidden = !popped;
    maxButton.textContent = maximized ? "⤡ Restore" : "⤢ Maximize";
    bench.classList.toggle("lh-coding-workbench--popped", popped);
  };

  const run = async () => {
    if (running || disposed || !options.bridge || !view || !options.isActive()) return;
    running = true;
    refresh();
    output.replaceChildren(el("div", "lh-coding-run-status", "Running tests…"));
    try {
      const raw = await options.bridge.call(RUN_OPERATION, { id: options.id, code: view.state.doc.toString(), payload: options.payload });
      if (disposed) return;
      renderResult(readTestResult(raw) ?? { error: "The test runner returned an unreadable result." });
    } catch (error) {
      if (!disposed) renderResult({ error: error instanceof Error ? error.message : String(error) });
    } finally {
      running = false;
      refresh();
    }
  };

  const applyWidth = (width: number) => {
    if (!panel) return;
    const clamped = clampWidth(width, window.innerWidth);
    panel.style.width = `${clamped}px`;
    document.body.style.paddingRight = maximized ? "" : `${clamped}px`;
    return clamped;
  };
  const storedWidth = () => {
    const saved = Number(window.localStorage.getItem(WIDTH_KEY));
    return Number.isFinite(saved) && saved > 0 ? saved : window.innerWidth * 0.45;
  };

  const dock = () => {
    if (!popped) return;
    popped = false;
    maximized = false;
    if (poppedOut?.dock === dock) poppedOut = null;
    observer?.disconnect();
    observer = null;
    detachResize?.();
    detachResize = null;
    anchor.replaceChildren(bench);
    panel?.remove();
    panel = null;
    document.body.style.paddingRight = "";
    view?.dispatch({ effects: poppedKeys.reconfigure([]) });
    view?.requestMeasure();
    refresh();
  };

  const popOut = () => {
    if (popped || disposed) return;
    poppedOut?.dock();
    popped = true;
    poppedOut = { dock };
    panel = el("aside", "lh-coding-panel");
    panel.setAttribute("aria-label", "Code editor");
    const resizer = el("div", "lh-coding-panel__resizer");
    resizer.setAttribute("role", "separator");
    resizer.setAttribute("aria-orientation", "vertical");
    resizer.title = "Drag to resize";
    panel.append(resizer, bench);
    anchor.replaceChildren(placeholder);
    document.body.append(panel);
    applyWidth(storedWidth());
    view?.dispatch({ effects: poppedKeys.reconfigure(poppedKeymap) });
    view?.requestMeasure();
    view?.focus();

    const onPointerDown = (event: PointerEvent) => {
      event.preventDefault();
      resizer.setPointerCapture(event.pointerId);
      const onMove = (move: PointerEvent) => { applyWidth(window.innerWidth - move.clientX); };
      const onUp = () => {
        resizer.removeEventListener("pointermove", onMove);
        resizer.removeEventListener("pointerup", onUp);
        if (panel) window.localStorage.setItem(WIDTH_KEY, String(panel.getBoundingClientRect().width));
        view?.requestMeasure();
      };
      resizer.addEventListener("pointermove", onMove);
      resizer.addEventListener("pointerup", onUp);
    };
    const onWindowResize = () => { if (panel && !maximized) applyWidth(panel.getBoundingClientRect().width); };
    resizer.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("resize", onWindowResize);
    detachResize = () => window.removeEventListener("resize", onWindowResize);

    // Mirror the host Submit button's enabled state while popped out.
    const dockRoot = anchor.closest(DOCK_SELECTORS.map(([dockSelector]) => dockSelector).join(","));
    if (dockRoot) {
      observer = new MutationObserver(refresh);
      observer.observe(dockRoot, { subtree: true, childList: true, attributes: true, attributeFilter: ["disabled"] });
    }
    refresh();
  };

  const toggleMax = () => {
    if (!popped || !panel) return;
    maximized = !maximized;
    panel.classList.toggle("lh-coding-panel--max", maximized);
    applyWidth(storedWidth());
    view?.requestMeasure();
    refresh();
  };

  runButton.addEventListener("click", () => { void run(); });
  popButton.addEventListener("click", () => (popped ? dock() : popOut()));
  dockBackInline.addEventListener("click", dock);
  maxButton.addEventListener("click", toggleMax);
  submitButton.addEventListener("click", clickHostSubmit);
  codeTab.addEventListener("click", () => showTab("code"));
  testsTab.addEventListener("click", () => showTab("tests"));
  if (testsVisible) showTab("code");
  refresh();

  return {
    codeHost,
    editorExtensions,
    attach(editorView: EditorView) { view = editorView; },
    refresh,
    dispose() {
      if (disposed) return;
      dock();
      disposed = true;
      testsView?.dispose();
      anchor.remove();
    },
  };
}
