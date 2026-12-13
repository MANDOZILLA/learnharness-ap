import type { PluginBackendContext } from "learnharness-plugin-api";
import { definition, instructions, normalizeLineEndings, practiceInstructions, problemDefinition, readOptions, readTests } from "./contract.ts";
import { runTests } from "./runner.ts";
import type { CodingTestResult } from "./test-result.ts";

export const RUN_OPERATION = "runTests";

/** Ungraded Run request from the editor: the question/problem id, the current code and its payload. */
export function readRunRequest(input: unknown): { id: string; code: string; payload: unknown } {
  if (input === null || typeof input !== "object" || Array.isArray(input)) throw new Error("Run request is invalid.");
  const { id, code, payload } = input as Record<string, unknown>;
  if (typeof id !== "string" || id === "") throw new Error("Run request needs a question id.");
  if (typeof code !== "string") throw new Error("Run request needs the code as a string.");
  return { id, code, payload };
}

export function activate(ctx: PluginBackendContext): () => void {
  // Ungraded Run presses per question/problem since its last graded submission.
  const runCounts = new Map<string, number>();
  const withRunCount = (id: string, result: CodingTestResult): CodingTestResult => {
    const runsBeforeSubmit = runCounts.get(id) ?? 0;
    runCounts.delete(id);
    return { ...result, runsBeforeSubmit };
  };

  const unregisterRun = ctx.handle(RUN_OPERATION, async input => {
    const request = readRunRequest(input);
    if (!readOptions(request.payload).allowRun) throw new Error("Run is turned off for this question.");
    const tests = readTests(request.payload);
    runCounts.set(request.id, (runCounts.get(request.id) ?? 0) + 1);
    return runTests({
      dataDirectory: ctx.dataDirectory,
      questionId: request.id,
      answer: normalizeLineEndings(request.code),
      tests,
      signal: ctx.signal,
    });
  });
  const unregisterQuestion = ctx.registerQuestionType({
    ...definition,
    async gradeAnswer(context) {
      if (typeof context.answer !== "string") throw new Error("Coding answers must be strings.");
      return withRunCount(context.questionId, await runTests({
        dataDirectory: ctx.dataDirectory,
        questionId: context.questionId,
        answer: context.answer,
        tests: readTests(context.input.payload),
        signal: context.signal,
      }));
    },
  });
  const unregisterProblem = ctx.registerProblemType({
    ...problemDefinition,
    async processSubmission(context) {
      if (typeof context.submission !== "string") throw new Error("Coding submissions must be strings.");
      return withRunCount(context.problemId, await runTests({
        dataDirectory: ctx.dataDirectory,
        questionId: context.problemId,
        answer: context.submission,
        tests: readTests(context.input.payload),
        signal: context.signal,
      }));
    },
  });
  const unregisterPracticeInstructions = ctx.registerInstructions({ agents: ["practice"], text: practiceInstructions });
  const unregisterInstructions = ctx.registerInstructions({ agents: ["teacher"], text: instructions });
  return () => {
    unregisterInstructions();
    unregisterPracticeInstructions();
    unregisterProblem();
    unregisterQuestion();
    unregisterRun();
  };
}
