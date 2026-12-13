'use strict';

// Local Java harness: compiles answer.txt (learner code) together with the test
// source supplied on stdin, then runs the test class. Runs with the user's
// permissions; this is not a sandbox. Intended for learner-submitted answers on
// the AP Computer Science A problem type.

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const COMPILE_TIMEOUT_MS = 15_000;
const RUN_TIMEOUT_MS = 10_000;
const MAX_BUFFER = 64 * 1024 * 1024;

function stripBom(source) {
  return source.charCodeAt(0) === 0xfeff ? source.slice(1) : source;
}

function stripCommentsAndStrings(source) {
  let output = '';
  let index = 0;
  while (index < source.length) {
    const current = source[index];
    const next = source[index + 1];
    if (current === '/' && next === '/') {
      while (index < source.length && source[index] !== '\n') index++;
    } else if (current === '/' && next === '*') {
      index += 2;
      while (index < source.length && !(source[index] === '*' && source[index + 1] === '/')) index++;
      index = Math.min(source.length, index + 2);
    } else if (current === '"' && source.slice(index, index + 3) === '"""') {
      index += 3;
      while (index < source.length && source.slice(index, index + 3) !== '"""') index++;
      index = Math.min(source.length, index + 3);
    } else if (current === '"' || current === "'") {
      const quote = current;
      index++;
      while (index < source.length) {
        if (source[index] === '\\') {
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

function typeName(source, fallback) {
  const cleaned = stripCommentsAndStrings(source);
  const publicMatch = cleaned.match(/\bpublic\s+(?:(?:final|abstract|sealed|non-sealed|static)\s+)*(?:class|interface|enum|record)\s+([A-Za-z_$][A-Za-z0-9_$]*)/);
  if (publicMatch) return publicMatch[1];
  return fallback;
}

function javaExecutable(name) {
  if (process.env.JAVA_HOME) {
    const candidate = path.join(process.env.JAVA_HOME, 'bin', process.platform === 'win32' ? `${name}.exe` : name);
    if (fs.existsSync(candidate)) return candidate;
  }
  return name;
}

function runJava(name, args, options) {
  let result = spawnSync(name, args, options);
  if (result.error && result.error.code === 'ENOENT' && process.env.JAVA_HOME) {
    const candidate = javaExecutable(name);
    if (candidate !== name) result = spawnSync(candidate, args, options);
  }
  return result;
}

function writeOutput(result) {
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);
}

function fail(message) {
  process.stderr.write(`${message}\n`);
  process.exit(1);
}

function main() {
  const directory = process.cwd();
  let answer;
  try {
    answer = fs.readFileSync(path.join(directory, 'answer.txt'), 'utf8');
  } catch {
    fail('Could not read answer.txt in the working directory.');
  }
  answer = stripBom(answer);
  const tests = stripBom(fs.readFileSync(0, 'utf8'));
  if (!tests.trim()) fail('No Java test source was provided on stdin.');

  const answerName = typeName(answer, 'Main');
  const testName = typeName(tests, 'Tests');
  if (answerName === testName) fail(`The learner class and test class are both named ${answerName}; rename one of them.`);

  const answerFile = `${answerName}.java`;
  const testFile = `${testName}.java`;
  try {
    fs.writeFileSync(path.join(directory, answerFile), answer, 'utf8');
    fs.writeFileSync(path.join(directory, testFile), tests, 'utf8');
  } catch (error) {
    fail(`Could not write Java sources: ${error instanceof Error ? error.message : String(error)}`);
  }

  const compile = runJava('javac', ['-encoding', 'UTF-8', answerFile, testFile], {
    cwd: directory,
    timeout: COMPILE_TIMEOUT_MS,
    maxBuffer: MAX_BUFFER,
    encoding: 'utf8',
  });
  if (compile.error && compile.error.code === 'ETIMEDOUT') fail('Java compilation timed out.');
  if (compile.error) {
    fail(`Could not run javac: ${compile.error.message}. Install a JDK 17+ and make sure it is on PATH or JAVA_HOME points to it.`);
  }
  if (compile.status !== 0) {
    process.stdout.write('Compilation failed:\n');
    writeOutput(compile);
    process.exit(compile.status === null ? 1 : compile.status);
  }

  const run = runJava('java', ['-cp', directory, testName], {
    cwd: directory,
    timeout: RUN_TIMEOUT_MS,
    maxBuffer: MAX_BUFFER,
    encoding: 'utf8',
    input: '',
  });
  if (run.error) {
    if (run.error.code === 'ETIMEDOUT') {
      process.stderr.write(`Java test run timed out after ${RUN_TIMEOUT_MS / 1000} seconds.\n`);
      process.exit(1);
    }
    fail(`Could not run java: ${run.error.message}. Install a JDK 17+ and make sure it is on PATH or JAVA_HOME points to it.`);
  }
  writeOutput(run);
  process.exit(run.status === null ? 1 : run.status);
}

main();
