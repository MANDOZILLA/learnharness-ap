import type { AgentTool } from "@earendil-works/pi-agent-core";
import { javaExecutionText, runJava } from "./java.ts";

const parameters = {
  type: "object",
  properties: {
    code: {
      type: "string",
      pattern: "\\S",
      description: "Complete, self-contained Java source with a public class and a main method.",
    },
    stdin: {
      type: "string",
      description: "Optional standard input for the program.",
    },
  },
  required: ["code"],
  additionalProperties: false,
};

/** Teacher/practice helper for verifying Java behavior; never used to grade. */
export function createRunJavaTool(activationSignal: AbortSignal): AgentTool<any> {
  return {
    name: "run_java",
    label: "Run Java",
    description: "Compile and run one complete Java program locally with javac/java in a fresh temporary directory, with a 10-second limit and 64 KiB output caps. Use it to demonstrate or verify Java behavior, tracing, or expected output; never use it to grade a learner's submission. javac/java must already be installed.",
    parameters,
    async execute(_toolCallId, rawInput, signal) {
      if (activationSignal.aborted) throw new Error("AP tools plugin is no longer active.");
      const input = (typeof rawInput === "object" && rawInput !== null ? rawInput : {}) as { code?: unknown; stdin?: unknown };
      if (typeof input.code !== "string" || !/\S/.test(input.code)) throw new Error("code must be a non-empty complete Java program.");
      if (input.stdin !== undefined && typeof input.stdin !== "string") throw new Error("stdin must be a string.");
      const result = await runJava({ code: input.code, ...(input.stdin !== undefined ? { stdin: input.stdin } : {}), signal: signal ?? activationSignal });
      return {
        content: [{ type: "text", text: javaExecutionText(result) }],
        details: { ...result, ok: result.ok && !result.timedOut && !result.message },
      };
    },
  };
}
