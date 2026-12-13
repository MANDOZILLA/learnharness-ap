import type { JsonValue, PluginInference, PluginModelSpec } from "learnharness-plugin-api";
import type { FrqAnswer, FrqPart, FrqRubricCriterion } from "./contract.ts";

export type FrqGradingSubject = {
  title: string;
  stem: string;
  parts: FrqPart[];
  rubric: FrqRubricCriterion[];
};

export type FrqCriterionScore = {
  part: string;
  criterion: string;
  earned: boolean | null;
  why?: string;
};

type ModelScore = { index: number; earned: boolean; why: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function checkAbort(signal: AbortSignal): void {
  if (signal.aborted) throw new DOMException("FRQ grading aborted", "AbortError");
}

function fallback(subject: FrqGradingSubject, answer: FrqAnswer): JsonValue {
  const max = subject.rubric.reduce((sum, criterion) => sum + criterion.points, 0);
  return {
    total: null,
    max,
    responses: answer.responses,
    rubric: subject.rubric,
    note: "Automatic scoring was unavailable. Grade each criterion yourself from the responses and rubric, then follow up on every missed point.",
    perCriterion: subject.rubric.map(criterion => ({ part: criterion.part, criterion: criterion.criterion, earned: null })),
  };
}

async function selectModel(inference: PluginInference): Promise<PluginModelSpec | null> {
  const catalog = await inference.catalog();
  for (const slot of [catalog.slots.cheap, catalog.slots.strong, catalog.slots.vision]) {
    if (slot) return { ...slot.model, ...(slot.thinkingLevel ? { thinkingLevel: slot.thinkingLevel } : {}) };
  }
  return catalog.defaults?.model ?? null;
}

function gradingPrompt(subject: FrqGradingSubject, answer: FrqAnswer): string {
  const parts = subject.parts.map(part => `(${part.label}) ${part.points} point${part.points === 1 ? "" : "s"}: ${part.prompt}`);
  const rubric = subject.rubric.map((criterion, index) => `[${index}] part ${criterion.part}, ${criterion.points} point${criterion.points === 1 ? "" : "s"}: ${criterion.criterion}`);
  const responses = subject.parts.map(part => `(${part.label}) ${answer.responses[part.label] ?? ""}`);
  return [
    `Title: ${subject.title}`,
    "",
    "Stem:",
    subject.stem,
    "",
    "Parts:",
    ...parts,
    "",
    "Rubric (score every index exactly once):",
    ...rubric,
    "",
    "Learner responses (a blank part is an empty string):",
    ...responses,
  ].join("\n");
}

function parseScores(raw: string, count: number): ModelScore[] | null {
  const text = raw.trim();
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(text.slice(start, end + 1));
  } catch {
    return null;
  }
  const scores = isRecord(parsed) && Array.isArray(parsed.scores) ? parsed.scores : Array.isArray(parsed) ? parsed : null;
  if (!scores) return null;
  const byIndex = new Map<number, ModelScore>();
  for (const item of scores) {
    if (!isRecord(item)) return null;
    const { index, earned, why } = item;
    if (typeof index !== "number" || !Number.isSafeInteger(index) || index < 0 || index >= count) return null;
    if (typeof earned !== "boolean" || typeof why !== "string" || !why.trim()) return null;
    if (byIndex.has(index)) return null;
    byIndex.set(index, { index, earned, why: why.trim() });
  }
  if (byIndex.size !== count) return null;
  return [...byIndex.values()].sort((left, right) => left.index - right.index);
}

function messageText(message: { content: readonly { type: string; text?: unknown }[] }): string {
  return message.content.flatMap(block => block.type === "text" && typeof block.text === "string" ? [block.text] : []).join("\n").trim();
}

/** Score each rubric criterion; never throws on a bad model reply. */
export async function gradeFrq({ inference, subject, answer, signal }: {
  inference: PluginInference | undefined;
  subject: FrqGradingSubject;
  answer: FrqAnswer;
  signal: AbortSignal;
}): Promise<JsonValue> {
  checkAbort(signal);
  if (!inference) return fallback(subject, answer);
  let model: PluginModelSpec | null;
  try {
    model = await selectModel(inference);
  } catch {
    checkAbort(signal);
    return fallback(subject, answer);
  }
  checkAbort(signal);
  if (!model) return fallback(subject, answer);
  try {
    const message = await inference.complete({
      model,
      purpose: "background",
      context: {
        systemPrompt: [
          "You are an experienced AP reader scoring a learner's free-response answers against a rubric.",
          "Score every criterion strictly: no credit for correct ideas stated wrongly or for unsupported claims.",
          "For AP Chemistry, check units, significant figures, and claims supported by particle-level evidence.",
          "For AP Computer Science A, check method headers, loop bounds, array and ArrayList access, and return values.",
          "Quote the learner's own words in each one-sentence justification.",
          "Reply with JSON only, without prose or Markdown fences: {\"scores\":[{\"index\":0,\"earned\":true,\"why\":\"one sentence\"}]}",
        ].join(" "),
        messages: [{ role: "user", content: gradingPrompt(subject, answer), timestamp: Date.now() }],
      },
      options: { temperature: 0, maxTokens: 4096, timeoutMs: 60_000, maxRetries: 0 },
      signal,
    });
    checkAbort(signal);
    if (message.stopReason === "aborted") throw new DOMException("FRQ grading aborted", "AbortError");
    if (message.stopReason === "error") return fallback(subject, answer);
    const scores = parseScores(messageText(message), subject.rubric.length);
    if (!scores) return fallback(subject, answer);
    const perCriterion: FrqCriterionScore[] = subject.rubric.map((criterion, index) => ({
      part: criterion.part,
      criterion: criterion.criterion,
      earned: scores[index]!.earned,
      why: scores[index]!.why,
    }));
    const total = subject.rubric.reduce((sum, criterion, index) => sum + (scores[index]!.earned ? criterion.points : 0), 0);
    const max = subject.rubric.reduce((sum, criterion) => sum + criterion.points, 0);
    return { total, max, perCriterion } as unknown as JsonValue;
  } catch (error) {
    checkAbort(signal);
    void error;
    return fallback(subject, answer);
  }
}
