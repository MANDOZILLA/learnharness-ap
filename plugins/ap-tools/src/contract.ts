import type { PluginProblemTypeDefinition, PluginQuestionTypeDefinition } from "learnharness-plugin-api";

export const FRQ_TYPE_ID = "frq";
export const FRQ_QUESTION_TOOL = "frq_question";
export const FRQ_PROBLEM_TOOL = "frq_problem";

export type FrqPartKind = "text" | "code" | "calculation";
export type FrqPart = { label: string; prompt: string; points: number; kind?: FrqPartKind };
export type FrqRubricCriterion = { part: string; points: number; criterion: string };
export type FrqQuestionPayload = { title: string; stem: string; parts: FrqPart[]; rubric: FrqRubricCriterion[]; modelAnswer: string };
export type FrqProblemPayload = { title: string; parts: FrqPart[]; rubric: FrqRubricCriterion[] };
export type FrqAnswer = { responses: Record<string, string> };

const partLabelSchema = {
  type: "string",
  pattern: "^[a-z]$",
  description: "Single lowercase part label, such as a, b, c.",
};
const pointsSchema = {
  type: "integer",
  minimum: 1,
  maximum: 4,
  description: "Scoring points for this part or criterion.",
};
const partsSchema = {
  type: "array",
  minItems: 1,
  maxItems: 6,
  description: "Ordered free-response parts.",
  items: {
    type: "object",
    properties: {
      label: partLabelSchema,
      prompt: { type: "string", pattern: "\\S", description: "Learner-facing part prompt as Markdown." },
      points: pointsSchema,
      kind: {
        type: "string",
        enum: ["text", "code", "calculation"],
        description: "Optional response kind. code uses a monospace editor; calculation is free text.",
      },
    },
    required: ["label", "prompt", "points"],
    additionalProperties: false,
  },
};
const rubricSchema = {
  type: "array",
  minItems: 1,
  description: "College Board scoring-guideline criteria. The criteria for each part must sum to that part's points.",
  items: {
    type: "object",
    properties: {
      part: partLabelSchema,
      points: pointsSchema,
      criterion: { type: "string", pattern: "\\S", description: "What earns this point, stated as a scoring guideline." },
    },
    required: ["part", "points", "criterion"],
    additionalProperties: false,
  },
};
export const answerSchema = {
  type: "object",
  properties: {
    responses: {
      type: "object",
      description: "Learner responses keyed by part label.",
      additionalProperties: { type: "string" },
    },
  },
  required: ["responses"],
  additionalProperties: false,
};

const questionSchema = {
  type: "object",
  properties: {
    title: { type: "string", pattern: "\\S", description: "Short learner-facing title for the free-response question." },
    stem: { type: "string", pattern: "\\S", description: "Shared stimulus/prompt as Markdown. May contain fenced svg figures and LaTeX." },
    parts: partsSchema,
    rubric: rubricSchema,
    modelAnswer: {
      type: "string",
      pattern: "\\S",
      description: "Model answer as Markdown, authored with the question. Revealed only after the learner answers.",
    },
  },
  required: ["title", "stem", "parts", "rubric", "modelAnswer"],
  additionalProperties: false,
};

const problemSchema = {
  type: "object",
  properties: {
    title: { type: "string", pattern: "\\S", description: "Short learner-facing title for the free-response problem." },
    parts: partsSchema,
    rubric: rubricSchema,
  },
  required: ["title", "parts", "rubric"],
  additionalProperties: false,
};

export const questionDefinition = {
  id: FRQ_TYPE_ID,
  label: "AP free response",
  contractVersion: 1,
  showThinking: true,
  questionSchema,
  answerSchema,
  teach: {
    toolName: FRQ_QUESTION_TOOL,
    description: "Ask an AP-exam-style multi-part free-response question. Supply title, Markdown stem (svg/LaTeX allowed), parts with labels a/b/c and 1-4 points each, College Board style rubric criteria whose points sum per part, and a committed Markdown modelAnswer. The answer is scored against the rubric when automatic grading is available.",
  },
  validateQuestion(context) {
    return validateFrqQuestionPayload(context.input.payload);
  },
} satisfies PluginQuestionTypeDefinition;

export const problemDefinition = {
  id: FRQ_TYPE_ID,
  label: "AP free response problem",
  contractVersion: 1,
  tool: {
    toolName: FRQ_PROBLEM_TOOL,
    description: "Pose an AP-exam-style multi-part free-response practice problem. Put the shared stimulus in the host statement and commit the modelSolution; payload supplies title, parts with 1-4 point labels, and College Board style rubric criteria summing per part. Each submission is scored as observations, not a final verdict; allow revisions and use the existing conclude tool.",
  },
  problemSchema,
  submissionSchema: answerSchema,
  validateProblem(context) {
    return validateFrqProblemPayload(context.input.payload);
  },
} satisfies PluginProblemTypeDefinition;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readPart(value: unknown, index: number): FrqPart {
  if (!isRecord(value)) throw new Error(`FRQ part ${index + 1} is unavailable.`);
  const { label, prompt, points, kind } = value;
  if (typeof label !== "string" || typeof prompt !== "string" || typeof points !== "number" || !Number.isSafeInteger(points)) {
    throw new Error(`FRQ part ${index + 1} is invalid.`);
  }
  if (kind !== undefined && kind !== "text" && kind !== "code" && kind !== "calculation") throw new Error(`FRQ part ${index + 1} has an invalid kind.`);
  return { label, prompt, points, ...(kind !== undefined ? { kind } : {}) };
}

function readCriterion(value: unknown, index: number): FrqRubricCriterion {
  if (!isRecord(value)) throw new Error(`FRQ rubric item ${index + 1} is unavailable.`);
  const { part, points, criterion } = value;
  if (typeof part !== "string" || typeof criterion !== "string" || typeof points !== "number" || !Number.isSafeInteger(points)) {
    throw new Error(`FRQ rubric item ${index + 1} is invalid.`);
  }
  return { part, points, criterion };
}

export function readFrqQuestionPayload(payload: unknown): FrqQuestionPayload {
  if (!isRecord(payload)) throw new Error("FRQ question payload is unavailable.");
  const { title, stem, parts, rubric, modelAnswer } = payload;
  if (typeof title !== "string" || typeof stem !== "string" || typeof modelAnswer !== "string") throw new Error("FRQ question payload is invalid.");
  if (!Array.isArray(parts) || !Array.isArray(rubric)) throw new Error("FRQ question payload is invalid.");
  return {
    title, stem, modelAnswer,
    parts: parts.map(readPart),
    rubric: rubric.map(readCriterion),
  };
}

export function readFrqProblemPayload(payload: unknown): FrqProblemPayload {
  if (!isRecord(payload)) throw new Error("FRQ problem payload is unavailable.");
  const { title, parts, rubric } = payload;
  if (typeof title !== "string") throw new Error("FRQ problem payload is invalid.");
  if (!Array.isArray(parts) || !Array.isArray(rubric)) throw new Error("FRQ problem payload is invalid.");
  return { title, parts: parts.map(readPart), rubric: rubric.map(readCriterion) };
}

export function readFrqAnswer(answer: unknown): FrqAnswer {
  if (!isRecord(answer) || !isRecord(answer.responses)) throw new Error("FRQ answer is unavailable.");
  const responses: Record<string, string> = {};
  for (const [label, value] of Object.entries(answer.responses)) {
    if (typeof value !== "string") throw new Error("FRQ responses must be strings.");
    responses[label] = value;
  }
  return { responses };
}

/** Rubric points per part must sum to that part's points; labels must be unique. */
export function validateFrqContent(parts: readonly FrqPart[], rubric: readonly FrqRubricCriterion[]): string[] | undefined {
  const problems: string[] = [];
  if (parts.length === 0) problems.push("At least one part is required.");
  if (rubric.length === 0) problems.push("At least one rubric criterion is required.");
  const labels = new Set<string>();
  for (const part of parts) {
    if (!/^[a-z]$/.test(part.label)) problems.push(`Part label "${part.label}" must be one lowercase letter.`);
    if (labels.has(part.label)) problems.push(`Part label "${part.label}" is not unique.`);
    labels.add(part.label);
    if (!Number.isSafeInteger(part.points) || part.points < 1 || part.points > 4) problems.push(`Part "${part.label}" must be worth 1-4 points.`);
  }
  const pointsByPart = new Map<string, number>();
  for (const part of parts) pointsByPart.set(part.label, 0);
  for (const criterion of rubric) {
    if (!labels.has(criterion.part)) {
      problems.push(`Rubric item "${criterion.criterion}" references unknown part "${criterion.part}".`);
      continue;
    }
    if (!Number.isSafeInteger(criterion.points) || criterion.points < 1) {
      problems.push(`Rubric item "${criterion.criterion}" needs a positive whole number of points.`);
      continue;
    }
    pointsByPart.set(criterion.part, (pointsByPart.get(criterion.part) ?? 0) + criterion.points);
  }
  for (const part of parts) {
    if (!rubric.some(criterion => criterion.part === part.label)) {
      problems.push(`Part "${part.label}" has no rubric criteria.`);
      continue;
    }
    const total = pointsByPart.get(part.label) ?? 0;
    if (total !== part.points) problems.push(`Rubric criteria for part "${part.label}" sum to ${total}, but the part is worth ${part.points}.`);
  }
  return problems.length ? problems : undefined;
}

export function validateFrqQuestionPayload(payload: unknown): string[] | undefined {
  try {
    const value = readFrqQuestionPayload(payload);
    return validateFrqContent(value.parts, value.rubric);
  } catch (error) {
    return [error instanceof Error ? error.message : "FRQ question is invalid."];
  }
}

export function validateFrqProblemPayload(payload: unknown): string[] | undefined {
  try {
    const value = readFrqProblemPayload(payload);
    return validateFrqContent(value.parts, value.rubric);
  } catch (error) {
    return [error instanceof Error ? error.message : "FRQ problem is invalid."];
  }
}
