import assert from "node:assert/strict";
import { test } from "node:test";
import { activate } from "../plugins/ap-tools/src/backend.ts";
import { readFrqAnswer, validateFrqContent, validateFrqProblemPayload } from "../plugins/ap-tools/src/contract.ts";
import { gradeFrq } from "../plugins/ap-tools/src/grade.ts";

type BackendContext = Parameters<typeof activate>[0];
type GradeArgs = Parameters<typeof gradeFrq>[0];

const payload = {
  title: "Reaction rate",
  stem: "A reaction is run twice at different temperatures.",
  parts: [
    { label: "a", prompt: "Explain the rate change.", points: 2 },
    { label: "b", prompt: "Calculate the new rate.", points: 1, kind: "calculation" as const },
  ],
  rubric: [
    { part: "a", points: 1, criterion: "Claims more collisions occur." },
    { part: "a", points: 1, criterion: "Mentions higher particle energy." },
    { part: "b", points: 1, criterion: "Rate doubles with correct units." },
  ],
  modelAnswer: "Collisions increase and energy is higher; the rate doubles.",
};
const answer = { responses: { a: "More collisions at higher energy.", b: "2.0 mol/(L s)" } };

function reply(text: string, stopReason = "stop") {
  return { role: "assistant", content: [{ type: "text", text }], stopReason, timestamp: 0 } as unknown as Awaited<ReturnType<NonNullable<GradeArgs["inference"]>["complete"]>>;
}

function inferenceWith(text: string): GradeArgs["inference"] {
  return {
    async catalog() { return { slots: { cheap: { model: { provider: "openrouter", id: "cheap" } } }, defaults: { model: { provider: "openrouter", id: "default" } } }; },
    async complete() { return reply(text); },
    async *stream() {},
  } as unknown as GradeArgs["inference"];
}

test("FRQ content requires per-part rubric totals and unique labels", () => {
  assert.equal(validateFrqContent(payload.parts, payload.rubric), undefined);
  assert.match(validateFrqContent(payload.parts, [{ part: "a", points: 1, criterion: "only one" }, payload.rubric[2]!])?.join(" ") ?? "", /sum to 1, but the part is worth 2/);
  assert.match(validateFrqContent(payload.parts, payload.rubric.slice(0, 2))?.join(" ") ?? "", /Part "b" has no rubric criteria/);
  assert.match(validateFrqContent([{ label: "a", prompt: "x", points: 1 }, { label: "a", prompt: "y", points: 1 }], [
    { part: "a", points: 1, criterion: "one" }, { part: "a", points: 1, criterion: "two" },
  ])?.join(" ") ?? "", /not unique/);
  assert.match(validateFrqContent(payload.parts, [...payload.rubric, { part: "c", points: 1, criterion: "orphan" }])?.join(" ") ?? "", /unknown part "c"/);
  assert.match(validateFrqProblemPayload({ title: "t", parts: [], rubric: [] })?.join(" ") ?? "", /At least one part|At least one rubric/);
});

test("FRQ answers require string responses", () => {
  assert.deepEqual(readFrqAnswer(answer), answer);
  assert.throws(() => readFrqAnswer({ responses: { a: 1 } }), /strings/);
  assert.throws(() => readFrqAnswer(null), /unavailable/);
});

test("gradeFrq scores every rubric criterion and totals points", async () => {
  const inference = inferenceWith(JSON.stringify({ scores: [
    { index: 0, earned: true, why: "Learner says more collisions." },
    { index: 1, earned: false, why: "Learner omits energy." },
    { index: 2, earned: true, why: "Correct rate and units." },
  ] }));
  const result = await gradeFrq({ inference, subject: payload, answer, signal: new AbortController().signal });
  assert.deepEqual(result, {
    total: 2,
    max: 3,
    perCriterion: [
      { part: "a", criterion: "Claims more collisions occur.", earned: true, why: "Learner says more collisions." },
      { part: "a", criterion: "Mentions higher particle energy.", earned: false, why: "Learner omits energy." },
      { part: "b", criterion: "Rate doubles with correct units.", earned: true, why: "Correct rate and units." },
    ],
  });
});

test("gradeFrq falls back to an unscored rubric on incomplete or unavailable replies", async () => {
  const incomplete = await gradeFrq({ inference: inferenceWith('{"scores":[{"index":0,"earned":true,"why":"ok"}]}'), subject: payload, answer, signal: new AbortController().signal });
  assert.equal((incomplete as { total: unknown }).total, null);
  assert.deepEqual((incomplete as { perCriterion: { earned: unknown }[] }).perCriterion.map(item => item.earned), [null, null, null]);
  assert.deepEqual((incomplete as { responses: unknown }).responses, answer.responses);

  const unavailable = await gradeFrq({ inference: undefined, subject: payload, answer, signal: new AbortController().signal });
  assert.equal((unavailable as { total: unknown }).total, null);
  assert.match(String((unavailable as { note: unknown }).note), /Automatic scoring was unavailable/);

  const errorInference = { ...inferenceWith("{}"), complete: async () => reply("{}", "error") } as unknown as GradeArgs["inference"];
  const errorStop = await gradeFrq({ inference: errorInference, subject: payload, answer, signal: new AbortController().signal });
  assert.equal((errorStop as { total: unknown }).total, null);
});

test("gradeFrq honors cancellation", async () => {
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(() => gradeFrq({ inference: inferenceWith("{}"), subject: payload, answer, signal: controller.signal }), /aborted/i);
});

test("activation registers the FRQ type, harness instructions, and run_java for teacher and practice", () => {
  const questions: { gradeAnswer?: unknown }[] = [];
  const problems: { processSubmission?: unknown }[] = [];
  const instructions: { agents: string[]; text: string }[] = [];
  const tools: { agents: string[]; create: (context: { chatId: string; agent: "teacher" }) => { name: string }[] }[] = [];
  const context = {
    directory: "C:\\plugin dir\\dist",
    signal: new AbortController().signal,
    inference: {},
    registerQuestionType(definition: { gradeAnswer?: unknown }) { questions.push(definition); return () => {}; },
    registerProblemType(definition: { processSubmission?: unknown }) { problems.push(definition); return () => {}; },
    registerInstructions(contribution: { agents: string[]; text: string }) { instructions.push(contribution); return () => {}; },
    registerTools(contribution: (typeof tools)[number]) { tools.push(contribution); return () => {}; },
  } as unknown as BackendContext;
  const dispose = activate(context);
  assert.equal(questions.length, 1);
  assert.equal(problems.length, 1);
  assert.equal(typeof questions[0]!.gradeAnswer, "function");
  assert.equal(typeof problems[0]!.processSubmission, "function");
  const java = instructions.find(item => item.text.includes("## Java on this machine"))!;
  assert.deepEqual(java.agents, ["teacher", "practice"]);
  assert.match(java.text, /C:\/plugin dir\/dist\/java-harness\.cjs/);
  assert.match(java.text, /program: "node"/);
  assert.equal(tools.length, 1);
  assert.deepEqual(tools[0]!.agents, ["teacher", "practice"]);
  assert.deepEqual(tools[0]!.create({ chatId: "c", agent: "teacher" }).map(tool => tool.name), ["run_java"]);
  dispose();
});
