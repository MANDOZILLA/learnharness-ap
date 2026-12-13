/** Instruction text stays static except for the harness path, computed at activate(). */

function curlExample(harnessPath: string): string[] {
  return [
    "```text",
    "tests: {",
    '  program: "node",',
    `  args: [${JSON.stringify(harnessPath)}],`,
    '  code: "<a complete Java class named Tests with a main method>"',
    "}",
    "```",
  ];
}

export function javaInstructions(harnessPath: string): string {
  return [
    "## Java on this machine",
    "LearnHarness runs learner coding answers locally. For Java, use the ap-tools Java harness instead of `python3 -`, `node -`, or `sh -s`. Pose Java work with the existing coding_question or coding_problem tools and set:",
    ...curlExample(harnessPath),
    "The runner writes the learner's exact code to answer.txt in a fresh working directory and sends tests.code to stdin. The harness names the learner file after its public class (Main.java when there is no public class), writes your test source to the file named after its own public class, compiles both with `javac -encoding UTF-8`, and runs the test class with a 10-second limit. The overall coding run has its usual 30-second limit and 64 KiB output caps. javac and java must already be installed (JDK 17+); never install, download, or change machine configuration.",
    "tests.code must be one complete Java class with `public static void main(String[] args)` and no package declaration. Print `PASS: ...` for each passing case; on a mismatch print `FAIL: expected ... got ...` and call `System.exit(1)` after all cases when any failed. A thrown exception also produces a nonzero exit, but explicit failure lines are easier for the learner to read. Do not put learner code in tests.code: the harness compiles the learner's answer.txt with it, so reference the learner's class or method names exactly as they appear in starterCode and modelSolution. Learners in AP CSA normally write a class or method, not a main method.",
    "Keep tests within AP CSA conventions and the Java Quick Reference subset: String, Math, Integer, Double, ArrayList, List, and Object methods. The 2025-26 course also includes text-file reading, so `java.io.File` and `java.util.Scanner` imports are allowed. Prefer one class with a few focused cases over broad test frameworks.",
    "Example for a learner answer declaring `public class Solution` with `public static int sumArray(int[] values)` (the Tests class must match the class name in starterCode/modelSolution):",
    "```java",
    "public class Tests {",
    "    public static void main(String[] args) {",
    "        int failures = 0;",
    "        failures += check(new int[] {1, 2, 3}, 6);",
    "        failures += check(new int[] {}, 0);",
    "        if (failures > 0) System.exit(1);",
    "    }",
    "",
    "    static int check(int[] values, int expected) {",
    "        int actual = Solution.sumArray(values);",
    "        if (actual == expected) {",
    '            System.out.println("PASS: sumArray(" + values.length + " values) = " + expected);',
    "            return 0;",
    "        }",
    '        System.out.println("FAIL: expected " + expected + " got " + actual);',
    "        return 1;",
    "    }",
    "}",
    "```",
    "Use run_java to demonstrate or check Java behavior yourself (tracing, output prediction checks). Never use run_java to grade a learner submission; learner submissions belong in answer.txt through the coding tests flow.",
  ].join("\n");
}

export const frqTeacherInstructions = [
  "## AP free-response (frq)",
  "Use frq_question when a prediction or understanding check calls for AP-exam-style multi-part free response. For AP Chemistry, ask for claims backed by particle-level reasoning, calculations with units, and attention to significant figures. For AP Computer Science A, draw on the four 2025-26 free-response types: Methods and Control Structures, Class Design, Data Analysis with ArrayList, and 2D Array.",
  "Write the stem as Markdown; it may include fenced ```svg figures and LaTeX. Give each part a lowercase label (a, b, c), a 1-4 point value, and a kind: text for prose, code for Java or pseudocode, calculation for quantitative work. Commit the full modelAnswer when posing; it is revealed only after the learner answers.",
  "Write rubric criteria in College Board scoring-guideline style: one independently earnable point per criterion, positive statements of what earns the point, no partial credit inside a criterion. The criteria for each part must sum exactly to that part's points. After the answer, automatic scoring may be available; regardless, review the learner's exact words, follow up on every missed point, and do not restate the model answer before it is revealed.",
].join("\n");

export const frqPracticeInstructions = [
  "## AP free-response practice (frq)",
  "Use frq_problem for AP-exam-style multi-part free-response practice. Put the shared stimulus in the host statement and commit the modelSolution when posing. For AP Chemistry, emphasize claims with particle-level justification, units, and significant figures. For AP Computer Science A, use the four 2025-26 free-response types: Methods and Control Structures, Class Design, Data Analysis with ArrayList, and 2D Array.",
  "The payload supplies a title, parts with lowercase labels and 1-4 points, and College Board scoring-guideline style rubric criteria whose points sum per part. Each submission returns observations from the rubric, not a final verdict; review the learner's exact work, point out every missed criterion, and allow revisions. Only the existing conclude tool closes the problem; do not reveal the committed model solution before then.",
].join("\n");
