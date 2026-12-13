import type {
  PluginFrontendContext,
  PluginProblemEditorHandle,
  PluginProblemEditorProps,
  PluginProblemMountContext,
  PluginProblemProcessingOutcome,
  PluginQuestionEditorHandle,
  PluginQuestionEditorProps,
  PluginQuestionGradingOutcome,
  PluginQuestionMountContext,
} from "learnharness-plugin-api";
import type { FrqPart, FrqProblemPayload, FrqQuestionPayload, FrqRubricCriterion } from "./contract.ts";
import { createCodeBox, highlightJava, type CodeBox } from "./code-editor.ts";

type Ui = PluginFrontendContext["ui"];

type CriterionRead = { part: string; criterion: string; earned: boolean | null; why?: string };
type GradingRead = { total: number | null; max: number | null; criteria: CriterionRead[]; error?: string };
type Responses = Record<string, string>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasText(responses: Responses): boolean {
  return Object.values(responses).some(value => /\S/.test(value));
}

function readResponses(value: unknown): Responses {
  if (!isRecord(value) || !isRecord(value.responses)) return {};
  const responses: Responses = {};
  for (const [label, response] of Object.entries(value.responses)) {
    if (typeof response === "string") responses[label] = response;
  }
  return responses;
}

function readGrading(outcome: { result: unknown } | { error: string } | undefined): GradingRead | null {
  if (!outcome) return null;
  if ("error" in outcome) return { total: null, max: null, criteria: [], error: outcome.error };
  const result = outcome.result;
  if (!isRecord(result)) return null;
  const criteria: CriterionRead[] = [];
  if (Array.isArray(result.perCriterion)) {
    for (const item of result.perCriterion) {
      if (!isRecord(item) || typeof item.part !== "string" || typeof item.criterion !== "string") continue;
      const earned = item.earned;
      if (earned !== true && earned !== false && earned !== null) continue;
      criteria.push({ part: item.part, criterion: item.criterion, earned, ...(typeof item.why === "string" ? { why: item.why } : {}) });
    }
  }
  return {
    total: typeof result.total === "number" ? result.total : null,
    max: typeof result.max === "number" ? result.max : null,
    criteria,
  };
}

function pointsFor(rubric: readonly FrqRubricCriterion[], part: string, criterion: string): number | null {
  const match = rubric.find(item => item.part === part && item.criterion === criterion);
  return match ? match.points : null;
}

function pointsLabel(points: number): string {
  return `${points} point${points === 1 ? "" : "s"}`;
}

function element<K extends keyof HTMLElementTagNameMap>(doc: Document, tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = doc.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

type Cleanup = () => void;

function mountMarkdown(parent: HTMLElement, ui: Ui, text: string, signal: AbortSignal): Cleanup {
  if (signal.aborted) return () => {};
  const root = parent.ownerDocument.createElement("div");
  root.className = "lh-frq-markdown";
  parent.append(root);
  let handle: ReturnType<Ui["mountMarkdown"]> | undefined;
  let disposed = false;
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    signal.removeEventListener("abort", dispose);
    try { handle?.dispose(); }
    finally { root.remove(); }
  };
  signal.addEventListener("abort", dispose, { once: true });
  try {
    handle = ui.mountMarkdown(root, { text }, { signal });
    if (disposed) handle.dispose();
  } catch (error) {
    dispose();
    throw error;
  }
  return dispose;
}

function insertNewline(textarea: HTMLTextAreaElement): void {
  const start = textarea.selectionStart ?? textarea.value.length;
  const end = textarea.selectionEnd ?? start;
  textarea.setRangeText("\n", start, end, "end");
  textarea.dispatchEvent(new Event("input", { bubbles: true }));
}

type PartsEditor = {
  update(responses: Responses, active: boolean): void;
  focus(): void;
  key(key: "Tab" | "Enter" | "Shift+Enter" | "Escape"): "handled" | "pass";
  dispose(): void;
};

function createPartsEditor(container: HTMLElement, options: {
  parts: readonly FrqPart[];
  responses: Responses;
  active: boolean;
  signal: AbortSignal;
  ui: Ui;
  onChange(responses: Responses): void;
}): PartsEditor {
  const doc = container.ownerDocument;
  let disposed = false;
  let active = options.active;
  const cleanups: Cleanup[] = [];
  const textareas: HTMLTextAreaElement[] = [];
  const codeBoxes = new Map<HTMLTextAreaElement, CodeBox>();
  const root = element(doc, "div", "lh-frq lh-frq--editor");
  container.append(root);

  const publish = () => {
    if (disposed || options.signal.aborted) return;
    const responses: Responses = {};
    for (const [label, textarea] of textareas.map((area, index) => [options.parts[index]?.label ?? "", area] as const)) {
      if (label) responses[label] = textarea.value;
    }
    options.onChange(responses);
  };

  for (const part of options.parts) {
    const section = element(doc, "section", "lh-frq-part");
    const head = element(doc, "div", "lh-frq-part__head");
    head.append(element(doc, "span", "lh-frq-part__label", `(${part.label})`));
    head.append(element(doc, "span", "lh-frq-part__points", pointsLabel(part.points)));
    section.append(head);
    const prompt = element(doc, "div", "lh-frq-part__prompt");
    section.append(prompt);
    try {
      cleanups.push(mountMarkdown(prompt, options.ui, part.prompt, options.signal));
    } catch { /* the host already validated the payload; keep the editor usable */ }
    const textarea = doc.createElement("textarea");
    textarea.className = "lh-frq-textarea";
    textarea.rows = part.kind === "code" ? 8 : 5;
    textarea.spellcheck = part.kind !== "code";
    textarea.readOnly = !active;
    textarea.value = options.responses[part.label] ?? "";
    textarea.setAttribute("aria-label", `Part ${part.label} response`);
    textarea.placeholder = part.kind === "code" ? "Write your Java or pseudocode here" : "Write your response";
    textarea.addEventListener("input", publish);
    textareas.push(textarea);
    if (part.kind === "code") {
      textarea.classList.add("lh-frq-textarea--code");
      const box = createCodeBox(doc, textarea);
      codeBoxes.set(textarea, box);
      cleanups.push(() => box.dispose());
      section.append(box.wrap);
    } else {
      section.append(textarea);
    }
    root.append(section);
  }

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    options.signal.removeEventListener("abort", dispose);
    for (const cleanup of cleanups.splice(0).reverse()) {
      try { cleanup(); } catch { /* keep disposing the rest */ }
    }
    root.remove();
  };
  options.signal.addEventListener("abort", dispose, { once: true });
  if (options.signal.aborted) dispose();
  else publish();

  return {
    update(responses, nextActive) {
      if (disposed) return;
      active = nextActive;
      textareas.forEach((textarea, index) => {
        const part = options.parts[index];
        const next = part ? responses[part.label] ?? "" : "";
        if (textarea.value !== next) {
          textarea.value = next;
          codeBoxes.get(textarea)?.refresh();
        }
        textarea.readOnly = !active;
      });
    },
    focus() {
      if (!disposed && active) textareas[0]?.focus();
    },
    key(key) {
      if (disposed || !active || options.signal.aborted) return "pass";
      const target = doc.activeElement;
      if (!(target instanceof doc.defaultView!.HTMLTextAreaElement) || !textareas.includes(target)) return "pass";
      if (codeBoxes.get(target)?.key(key)) return "handled";
      if (key === "Enter" || key === "Shift+Enter") {
        insertNewline(target);
        return "handled";
      }
      if (key === "Tab") {
        const index = textareas.indexOf(target);
        const next = textareas[(index + 1) % textareas.length];
        next?.focus();
        return "handled";
      }
      return "pass";
    },
    dispose,
  };
}

function partsFor(payload: FrqQuestionPayload | FrqProblemPayload): readonly FrqPart[] {
  return Array.isArray(payload.parts) ? payload.parts : [];
}

function rubricFor(payload: FrqQuestionPayload | FrqProblemPayload): FrqRubricCriterion[] {
  return Array.isArray(payload.rubric) ? payload.rubric : [];
}

export function mountAnswerEditor(container: HTMLElement, props: PluginQuestionEditorProps<FrqQuestionPayload>, ui: Ui): PluginQuestionEditorHandle {
  const payload = props.input.payload;
  const editor = createPartsEditor(container, {
    parts: partsFor(payload),
    responses: props.answer.status === "empty" ? {} : readResponses(props.answer.value),
    active: props.active,
    signal: props.signal,
    ui,
    onChange(responses) {
      props.onChange({ status: hasText(responses) ? "ready" : "unready", value: { responses } });
    },
  });
  return {
    update(next) {
      editor.update(next.answer.status === "empty" ? {} : readResponses(next.answer.value), next.active);
    },
    focus: () => editor.focus(),
    handleKeyDown: key => editor.key(key),
    dispose: () => editor.dispose(),
  };
}

export function mountSubmissionEditor(container: HTMLElement, props: PluginProblemEditorProps<FrqProblemPayload>, ui: Ui): PluginProblemEditorHandle {
  const payload = props.input.payload;
  const editor = createPartsEditor(container, {
    parts: partsFor(payload),
    responses: props.submission.status === "empty" ? {} : readResponses(props.submission.value),
    active: props.active,
    signal: props.signal,
    ui,
    onChange(responses) {
      props.onChange({ status: hasText(responses) ? "ready" : "unready", value: { responses } });
    },
  });
  return {
    update(next) {
      editor.update(next.submission.status === "empty" ? {} : readResponses(next.submission.value), next.active);
    },
    focus: () => editor.focus(),
    handleKeyDown: key => editor.key(key),
    dispose: () => editor.dispose(),
  };
}

function renderPrompt(parent: HTMLElement, ui: Ui, title: string, stem: string, signal: AbortSignal, cleanups: Cleanup[]): void {
  const doc = parent.ownerDocument;
  const header = element(doc, "div", "lh-frq__prompt");
  header.append(element(doc, "h3", "lh-frq__title", title));
  const stemRoot = element(doc, "div", "lh-frq__stem");
  header.append(stemRoot);
  parent.append(header);
  cleanups.push(mountMarkdown(stemRoot, ui, stem, signal));
}

function renderResponses(parent: HTMLElement, ui: Ui, parts: readonly FrqPart[], responses: Responses, signal: AbortSignal, cleanups: Cleanup[]): void {
  const doc = parent.ownerDocument;
  const list = element(doc, "div", "lh-frq__responses");
  for (const part of parts) {
    const section = element(doc, "section", "lh-frq-part");
    const head = element(doc, "div", "lh-frq-part__head");
    head.append(element(doc, "span", "lh-frq-part__label", `(${part.label})`));
    head.append(element(doc, "span", "lh-frq-part__points", pointsLabel(part.points)));
    section.append(head);
    const prompt = element(doc, "div", "lh-frq-part__prompt");
    section.append(prompt);
    try {
      cleanups.push(mountMarkdown(prompt, ui, part.prompt, signal));
    } catch { /* saved prompt stays readable elsewhere */ }
    const response = responses[part.label] ?? "";
    if (/\S/.test(response)) {
      if (part.kind === "code") {
        const pre = element(doc, "pre", "lh-frq-response lh-frq-response--code");
        pre.innerHTML = highlightJava(response).replace(/\n$/, "");
        section.append(pre);
      } else {
        section.append(element(doc, "div", "lh-frq-response", response));
      }
    } else {
      section.append(element(doc, "p", "lh-frq-empty", "Left blank"));
    }
    list.append(section);
  }
  parent.append(list);
}

function renderGrading(parent: HTMLElement, grading: GradingRead, rubric: readonly FrqRubricCriterion[]): void {
  const doc = parent.ownerDocument;
  const root = element(doc, "div", "lh-frq-grading");
  if (grading.error) {
    root.append(element(doc, "p", "lh-frq-note", `Scoring unavailable: ${grading.error}`));
  } else if (grading.total === null) {
    root.append(element(doc, "p", "lh-frq-note", "Automatic scoring was unavailable. Each criterion is shown unscored."));
  } else {
    const score = element(doc, "div", "lh-frq-score");
    score.append(element(doc, "span", "lh-frq-score__value", `${grading.total}`));
    score.append(element(doc, "span", "lh-frq-score__divider", "/"));
    score.append(element(doc, "span", "lh-frq-score__max", `${grading.max ?? rubric.reduce((sum, item) => sum + item.points, 0)}`));
    score.append(element(doc, "span", "lh-frq-score__label", "points"));
    root.append(score);
  }
  if (grading.criteria.length) {
    const list = element(doc, "ul", "lh-frq-criteria");
    for (const item of grading.criteria) {
      const points = pointsFor(rubric, item.part, item.criterion);
      const entry = element(doc, "li", "lh-frq-criterion");
      entry.dataset.earned = item.earned === null ? "null" : String(item.earned);
      entry.append(element(doc, "span", "lh-frq-criterion__mark", item.earned === true ? "✓" : item.earned === false ? "✗" : "–"));
      entry.append(element(doc, "span", "lh-frq-criterion__part", `(${item.part})`));
      const body = element(doc, "div", "lh-frq-criterion__body");
      body.append(element(doc, "span", "lh-frq-criterion__text", item.criterion));
      if (points !== null) {
        const earned = item.earned === true ? points : item.earned === false ? 0 : null;
        body.append(element(doc, "span", "lh-frq-criterion__points", earned === null ? `?/${points}` : `${earned}/${points}`));
      }
      if (item.why) body.append(element(doc, "p", "lh-frq-criterion__why", item.why));
      entry.append(body);
      list.append(entry);
    }
    root.append(list);
  }
  parent.append(root);
}

function mountScoreBadge(headerContainer: HTMLElement | undefined, ui: Ui, grading: GradingRead | null, signal: AbortSignal): Cleanup {
  if (!headerContainer || !grading || grading.total === null) return () => {};
  const host = headerContainer.ownerDocument.createElement("span");
  host.className = "lh-frq-badge";
  headerContainer.append(host);
  let handle: ReturnType<Ui["mountBadge"]> | undefined;
  try {
    handle = ui.mountBadge(host, { text: `${grading.total}/${grading.max ?? "?"}` }, { signal });
  } catch { host.remove(); return () => {}; }
  return () => { handle?.dispose(); host.remove(); };
}

function mountModelAnswer(parent: HTMLElement, ui: Ui, text: string, signal: AbortSignal, cleanups: Cleanup[]): void {
  if (!/\S/.test(text)) return;
  const doc = parent.ownerDocument;
  const details = element(doc, "details", "lh-frq-model");
  details.append(element(doc, "summary", "lh-frq-model__summary", "Model answer"));
  const body = element(doc, "div", "lh-frq-model__body");
  details.append(body);
  parent.append(details);
  cleanups.push(mountMarkdown(body, ui, text, signal));
}

export function mountQuestionPrompt(container: HTMLElement, payload: FrqQuestionPayload, ui: Ui, signal: AbortSignal): Cleanup {
  if (signal.aborted) return () => {};
  const doc = container.ownerDocument;
  const root = element(doc, "div", "lh-frq lh-frq--prompt");
  container.append(root);
  const cleanups: Cleanup[] = [];
  try {
    renderPrompt(root, ui, payload.title, payload.stem, signal, cleanups);
  } catch (error) {
    for (const cleanup of cleanups.splice(0).reverse()) cleanup();
    root.remove();
    throw error;
  }
  const dispose = () => {
    signal.removeEventListener("abort", dispose);
    for (const cleanup of cleanups.splice(0).reverse()) {
      try { cleanup(); } catch { /* keep disposing */ }
    }
    root.remove();
  };
  signal.addEventListener("abort", dispose, { once: true });
  return dispose;
}

export function mountAnsweredQuestion(container: HTMLElement, props: PluginQuestionMountContext<FrqQuestionPayload> & {
  answer: { responses: Record<string, string> };
  grading?: PluginQuestionGradingOutcome;
  headerContainer?: HTMLElement;
  footerContainer?: HTMLElement;
}, ui: Ui): Cleanup {
  if (props.signal.aborted) return () => {};
  const payload = props.input.payload;
  const doc = container.ownerDocument;
  const root = element(doc, "div", "lh-frq lh-frq--answered");
  container.append(root);
  const cleanups: Cleanup[] = [];
  const cleanup = () => {
    props.signal.removeEventListener("abort", cleanup);
    for (const dispose of cleanups.splice(0).reverse()) {
      try { dispose(); } catch { /* keep disposing */ }
    }
    root.remove();
  };
  props.signal.addEventListener("abort", cleanup, { once: true });
  try {
    renderPrompt(root, ui, payload.title, payload.stem, props.signal, cleanups);
    renderResponses(root, ui, partsFor(payload), readResponses(props.answer), props.signal, cleanups);
    const footer = props.footerContainer ?? root;
    const grading = readGrading(props.grading);
    if (grading) renderGrading(footer, grading, rubricFor(payload));
    cleanups.push(mountScoreBadge(props.headerContainer, ui, grading, props.signal));
    mountModelAnswer(footer, ui, payload.modelAnswer, props.signal, cleanups);
    return cleanup;
  } catch (error) {
    cleanup();
    throw error;
  }
}

export function mountSubmittedProblem(container: HTMLElement, props: PluginProblemMountContext<FrqProblemPayload> & {
  submission: { responses: Record<string, string> };
  processing?: PluginProblemProcessingOutcome;
  headerContainer?: HTMLElement;
  footerContainer?: HTMLElement;
}, ui: Ui): Cleanup {
  if (props.signal.aborted) return () => {};
  const payload = props.input.payload;
  const doc = container.ownerDocument;
  const root = element(doc, "div", "lh-frq lh-frq--submitted");
  container.append(root);
  const cleanups: Cleanup[] = [];
  const cleanup = () => {
    props.signal.removeEventListener("abort", cleanup);
    for (const dispose of cleanups.splice(0).reverse()) {
      try { dispose(); } catch { /* keep disposing */ }
    }
    root.remove();
  };
  props.signal.addEventListener("abort", cleanup, { once: true });
  try {
    renderPrompt(root, ui, payload.title, props.input.statement, props.signal, cleanups);
    renderResponses(root, ui, partsFor(payload), readResponses(props.submission), props.signal, cleanups);
    const footer = props.footerContainer ?? root;
    const grading = readGrading(props.processing);
    if (grading) renderGrading(footer, grading, rubricFor(payload));
    cleanups.push(mountScoreBadge(props.headerContainer, ui, grading, props.signal));
    return cleanup;
  } catch (error) {
    cleanup();
    throw error;
  }
}
