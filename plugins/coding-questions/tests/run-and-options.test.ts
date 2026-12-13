import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { Compile } from "typebox/compile";
import type { PluginBackendContext, PluginQuestionTypeDefinition } from "learnharness-plugin-api";
import { activate, readRunRequest, RUN_OPERATION } from "../src/backend.ts";
import { definition, problemDefinition, readOptions } from "../src/contract.ts";
import { readTestResult } from "../src/test-result.ts";
import { testsLanguage } from "../src/workbench.ts";

const tests = {
  program: process.execPath,
  args: ["-"],
  code: "const s = require('fs').readFileSync('answer.txt','utf8'); if (s.includes('good')) { console.log('PASS'); } else { console.log('FAIL'); process.exitCode = 1; }",
};
const modelSolution = "```js\ngood\n```";

test("allowRun defaults on, testsVisible defaults off, malformed values fall back", () => {
  assert.deepEqual(readOptions({ language: "js", tests }), { allowRun: true, testsVisible: false });
  assert.deepEqual(readOptions({ allowRun: false, testsVisible: true }), { allowRun: false, testsVisible: true });
  assert.deepEqual(readOptions({ allowRun: "no", testsVisible: "yes" }), { allowRun: true, testsVisible: false });
  assert.deepEqual(readOptions(null), { allowRun: true, testsVisible: false });
});

test("question and problem schemas accept allowRun/testsVisible and reject other types", () => {
  const question = Compile(definition.questionSchema);
  const problem = Compile(problemDefinition.problemSchema);
  assert.equal(question.Check({ language: "js", tests, modelSolution, allowRun: false, testsVisible: true }), true);
  assert.equal(question.Check({ language: "js", tests, modelSolution, allowRun: "no" }), false);
  assert.equal(problem.Check({ language: "js", tests, allowRun: true, testsVisible: false }), true);
  assert.equal(definition.contractVersion, 1, "options are additive; the contract version must not change");
});

test("runsBeforeSubmit is optional in saved results and must be a non-negative integer", () => {
  const base = { status: "passed", exitCode: 0, stdout: "", stderr: "", stdoutTruncated: false, stderrTruncated: false };
  assert.ok(readTestResult(base));
  assert.ok(readTestResult({ ...base, runsBeforeSubmit: 3 }));
  assert.equal(readTestResult({ ...base, runsBeforeSubmit: -1 }), null);
  assert.equal(readTestResult({ ...base, runsBeforeSubmit: 1.5 }), null);
});

test("run requests are validated", () => {
  assert.throws(() => readRunRequest(null));
  assert.throws(() => readRunRequest({ id: "", code: "x" }));
  assert.throws(() => readRunRequest({ id: "q", code: 3 }));
  assert.deepEqual(readRunRequest({ id: "q", code: "x", payload: 1 }), { id: "q", code: "x", payload: 1 });
});

test("Run executes the tests ungraded, counts presses, and the next graded submission reports and resets the count", async t => {
  const dataDirectory = await mkdtemp(path.join(os.tmpdir(), "lh-coding-run-"));
  t.after(() => rm(dataDirectory, { recursive: true, force: true }));
  const handlers = new Map<string, (input: unknown) => unknown>();
  let grade: NonNullable<PluginQuestionTypeDefinition["gradeAnswer"]> | undefined;
  const cleanup = activate({
    dataDirectory,
    signal: new AbortController().signal,
    handle(name: string, handler: (input: unknown) => unknown) { handlers.set(name, handler); return () => { handlers.delete(name); }; },
    registerQuestionType(value: PluginQuestionTypeDefinition) { grade = value.gradeAnswer; return () => {}; },
    registerProblemType() { return () => {}; },
    registerInstructions() { return () => {}; },
  } as unknown as PluginBackendContext);
  t.after(() => cleanup());

  const run = handlers.get(RUN_OPERATION)!;
  assert.ok(run, "runTests operation is registered");
  const payload = { language: "js", tests, modelSolution };

  const failed = readTestResult(await run({ id: "q1", code: "bad", payload }));
  assert.equal(failed?.status, "failed");
  assert.match(failed!.stdout, /FAIL/);
  assert.equal(failed?.runsBeforeSubmit, undefined, "Run results are not graded and carry no count");
  const passed = readTestResult(await run({ id: "q1", code: "good", payload }));
  assert.equal(passed?.status, "passed");

  const context = { questionId: "q1", answer: "good", input: { question: "Q", type: "check", payload }, signal: new AbortController().signal };
  const graded = readTestResult(await grade!(context as never));
  assert.equal(graded?.status, "passed");
  assert.equal(graded?.runsBeforeSubmit, 2);
  const again = readTestResult(await grade!(context as never));
  assert.equal(again?.runsBeforeSubmit, 0, "count resets after a graded submission");

  await assert.rejects(Promise.resolve(run({ id: "q2", code: "good", payload: { ...payload, allowRun: false } })), /turned off/);
  const afterBlocked = readTestResult(await grade!({ ...context, questionId: "q2" } as never));
  assert.equal(afterBlocked?.runsBeforeSubmit, 0, "a refused Run is not counted");
});

test("test code highlighting follows the program that reads it", () => {
  assert.equal(testsLanguage("python3", "java"), "python");
  assert.equal(testsLanguage("C:\\Program Files\\nodejs\\node.exe", "java"), "javascript");
  assert.equal(testsLanguage("sh", "cpp"), "shell");
  assert.equal(testsLanguage("javac", "java"), "java");
});
