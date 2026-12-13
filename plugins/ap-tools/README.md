# AP tools

Core LearnHarness plugin for AP-style free-response practice and local Java.

## What it adds

- **`frq` question type** — multi-part free response with Markdown stems (including `svg` figures and LaTeX), 1–4 point parts, College Board style rubric criteria, and a committed model answer that is revealed only after the learner answers. When host inference is available each rubric criterion is scored automatically, with a one-sentence justification; otherwise the result contains the rubric and responses with every criterion unscored so the agent can grade in its reply.
- **`frq` practice problems** — the same parts/rubric format in the native practice lifecycle. Each submission is processed into per-criterion observations; the agent keeps the committed model solution until conclusion.
- **`run_java` tool** — compiles and runs one self-contained Java program in a fresh temporary directory with a 10-second limit and 64 KiB output caps. For teacher and practice agents; never used to grade learner submissions.
- **Java harness** — `java-harness.cjs` runs a learner's answer together with a Tests class for the existing `coding_question` / `coding_problem` types. Instructions registered with this plugin show the agent how to set `tests.program = "node"` and `tests.args = ["<plugin directory>/java-harness.cjs"]`.
- **Instruction text** for teacher and practice agents covering AP Chemistry and the 2025-26 AP CSA free-response types.

## Local Java

`java` and `javac` must already be installed (JDK 17+) and available on `PATH`, or `JAVA_HOME` must point at a JDK. The plugin never installs or downloads anything. Java runs with your user permissions; it is not a sandbox.

## Build

From the repository root:

```sh
npm run plugins:setup
npm run plugins:build-core
```

The plugin's own checks:

```sh
npm --prefix plugins/ap-tools run sdk
npm --prefix plugins/ap-tools install
npm --prefix plugins/ap-tools run build
npm --prefix plugins/ap-tools run typecheck
```
