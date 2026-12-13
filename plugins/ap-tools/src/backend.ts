import path from "node:path";
import type { PluginBackendContext } from "learnharness-plugin-api";
import { problemDefinition, questionDefinition, readFrqAnswer, readFrqProblemPayload, readFrqQuestionPayload } from "./contract.ts";
import { gradeFrq } from "./grade.ts";
import { frqPracticeInstructions, frqTeacherInstructions, javaInstructions } from "./instructions.ts";
import { createRunJavaTool } from "./java-tool.ts";

function forwardSlashes(value: string): string {
  return value.replaceAll("\\", "/");
}

export function activate(ctx: PluginBackendContext): () => void {
  const directory = typeof __dirname === "string" ? __dirname : ctx.directory;
  const harnessPath = forwardSlashes(path.join(directory, "java-harness.cjs"));

  const unregisterQuestion = ctx.registerQuestionType({
    ...questionDefinition,
    gradeAnswer(context) {
      return gradeFrq({
        inference: ctx.inference,
        subject: readFrqQuestionPayload(context.input.payload),
        answer: readFrqAnswer(context.answer),
        signal: context.signal,
      });
    },
  });
  const unregisterProblem = ctx.registerProblemType({
    ...problemDefinition,
    processSubmission(context) {
      const payload = readFrqProblemPayload(context.input.payload);
      return gradeFrq({
        inference: ctx.inference,
        subject: { title: payload.title, stem: context.input.statement, parts: payload.parts, rubric: payload.rubric },
        answer: readFrqAnswer(context.submission),
        signal: context.signal,
      });
    },
  });
  const unregisterJava = ctx.registerInstructions({ agents: ["teacher", "practice"], text: javaInstructions(harnessPath) });
  const unregisterFrqTeacher = ctx.registerInstructions({ agents: ["teacher"], text: frqTeacherInstructions });
  const unregisterFrqPractice = ctx.registerInstructions({ agents: ["practice"], text: frqPracticeInstructions });
  const unregisterTools = ctx.registerTools({
    agents: ["teacher", "practice"],
    create: () => [createRunJavaTool(ctx.signal)],
  });
  return () => {
    unregisterTools();
    unregisterFrqPractice();
    unregisterFrqTeacher();
    unregisterJava();
    unregisterProblem();
    unregisterQuestion();
  };
}
