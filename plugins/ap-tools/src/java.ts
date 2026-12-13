import { spawnSync, type SpawnSyncReturns } from "node:child_process";
import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const COMPILE_TIMEOUT_MS = 60_000;
const RUN_TIMEOUT_MS = 10_000;
const OUTPUT_LIMIT = 64 * 1024;
const MAX_BUFFER = 16 * 1024 * 1024;

export type JavaExecution = {
  ok: boolean;
  phase: "compile" | "run";
  exitCode: number | null;
  stdout: string;
  stderr: string;
  stdoutTruncated: boolean;
  stderrTruncated: boolean;
  timedOut: boolean;
  message?: string;
};

type Captured = { text: string; truncated: boolean };

function stripCommentsAndStrings(source: string): string {
  let output = "";
  let index = 0;
  while (index < source.length) {
    const current = source[index]!;
    const next = source[index + 1];
    if (current === "/" && next === "/") {
      while (index < source.length && source[index] !== "\n") index++;
    } else if (current === "/" && next === "*") {
      index += 2;
      while (index < source.length && !(source[index] === "*" && source[index + 1] === "/")) index++;
      index = Math.min(source.length, index + 2);
    } else if (current === '"' && source.slice(index, index + 3) === '"""') {
      index += 3;
      while (index < source.length && source.slice(index, index + 3) !== '"""') index++;
      index = Math.min(source.length, index + 3);
    } else if (current === '"' || current === "'") {
      const quote = current;
      index++;
      while (index < source.length) {
        if (source[index] === "\\") {
          index += 2;
          continue;
        }
        if (source[index] === quote) {
          index++;
          break;
        }
        index++;
      }
    } else {
      output += current;
      index++;
    }
  }
  return output;
}

export function publicTypeName(source: string, fallback: string): string {
  const cleaned = stripCommentsAndStrings(source);
  const match = /\bpublic\s+(?:(?:final|abstract|sealed|non-sealed|static)\s+)*(?:class|interface|enum|record)\s+([A-Za-z_$][A-Za-z0-9_$]*)/.exec(cleaned);
  return match?.[1] ?? fallback;
}

/** UTF-8 safe prefix of at most OUTPUT_LIMIT bytes. */
function capture(buffer: Buffer | null): Captured {
  if (!buffer || buffer.length === 0) return { text: "", truncated: false };
  if (buffer.length <= OUTPUT_LIMIT) return { text: buffer.toString("utf8"), truncated: false };
  let end = OUTPUT_LIMIT;
  let start = end - 1;
  while (start > 0 && (buffer[start]! & 0xc0) === 0x80) start--;
  const lead = buffer[start]!;
  const width = lead >= 0xf0 && lead <= 0xf4 ? 4 : lead >= 0xe0 && lead <= 0xef ? 3 : lead >= 0xc2 && lead <= 0xdf ? 2 : 1;
  if (end - start < width) end = start;
  return { text: buffer.subarray(0, end).toString("utf8"), truncated: true };
}

function errorCode(error: Error | undefined): string | undefined {
  if (!error || !("code" in error)) return undefined;
  const code = (error as { code?: unknown }).code;
  return typeof code === "string" ? code : undefined;
}

function runExecutable(name: string, args: string[], cwd: string, timeout: number, input: string): SpawnSyncReturns<Buffer> {
  const options = { cwd, timeout, maxBuffer: MAX_BUFFER, input };
  let result = spawnSync(name, args, options);
  if (result.error && errorCode(result.error) === "ENOENT" && process.env.JAVA_HOME) {
    const executable = path.join(process.env.JAVA_HOME, "bin", process.platform === "win32" ? `${name}.exe` : name);
    result = spawnSync(executable, args, options);
  }
  return result;
}

function describe(result: SpawnSyncReturns<Buffer>, phase: "compile" | "run", expectedExit: number): JavaExecution {
  const stdout = capture(result.stdout);
  const stderr = capture(result.stderr);
  const code = errorCode(result.error);
  const timedOut = code === "ETIMEDOUT" || (result.status === null && result.signal !== null);
  return {
    ok: !timedOut && result.status === expectedExit,
    phase,
    exitCode: result.status,
    stdout: stdout.text,
    stderr: stderr.text,
    stdoutTruncated: stdout.truncated,
    stderrTruncated: stderr.truncated,
    timedOut,
    ...(result.error && code !== "ETIMEDOUT" ? { message: result.error.message } : {}),
  };
}

/** Compile and run a self-contained Java program with an empty file set. */
export async function runJava({ code, stdin, signal }: { code: string; stdin?: string; signal?: AbortSignal }): Promise<JavaExecution> {
  if (signal?.aborted) throw new DOMException("Java run aborted", "AbortError");
  const directory = await mkdtemp(path.join(os.tmpdir(), "lh-ap-tools-java-"));
  try {
    const source = code.charCodeAt(0) === 0xfeff ? code.slice(1) : code;
    const className = publicTypeName(source, "Main");
    await writeFile(path.join(directory, `${className}.java`), source, "utf8");
    const sources = (await readdir(directory)).filter(name => name.endsWith(".java"));
    if (signal?.aborted) throw new DOMException("Java run aborted", "AbortError");
    const compile = describe(
      runExecutable("javac", ["-encoding", "UTF-8", ...sources], directory, COMPILE_TIMEOUT_MS, ""),
      "compile",
      0,
    );
    if (!compile.ok || compile.timedOut) return compile;
    if (signal?.aborted) throw new DOMException("Java run aborted", "AbortError");
    return describe(
      runExecutable("java", ["-cp", directory, className], directory, RUN_TIMEOUT_MS, stdin ?? ""),
      "run",
      0,
    );
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

export function javaExecutionText(result: JavaExecution): string {
  const notes: string[] = [];
  if (result.stdoutTruncated) notes.push("stdout was truncated at 64 KiB.");
  if (result.stderrTruncated) notes.push("stderr was truncated at 64 KiB.");
  const trailing = notes.length ? `\n${notes.join(" ")}` : "";
  if (result.timedOut) {
    return `Java ${result.phase === "compile" ? "compilation" : "run"} timed out after ${(result.phase === "compile" ? COMPILE_TIMEOUT_MS : RUN_TIMEOUT_MS) / 1000} seconds.${trailing}`;
  }
  if (result.message) return `Could not run Java: ${result.message}. Install a JDK 17+ and make sure javac/java are on PATH or JAVA_HOME points to it.${trailing}`;
  if (result.phase === "compile" && !result.ok) {
    return `Compilation failed:\n${result.stderr || result.stdout || "javac exited without output."}${trailing}`;
  }
  const output = [result.stdout && `stdout:\n${result.stdout}`, result.stderr && `stderr:\n${result.stderr}`].filter(Boolean).join("\n");
  return `Java exited with code ${result.exitCode ?? "unknown"}.${output ? `\n${output}` : "\nNo output."}${trailing}`;
}
