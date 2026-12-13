import assert from "node:assert/strict";
import { test } from "node:test";
import { completionsFor, highlightJava } from "../plugins/ap-tools/src/code-editor.ts";

test("completions put identifiers already typed first", () => {
  const source = "int temporaryInteger = 5;\ntemp";
  const result = completionsFor(source, "temp", source.length);
  assert.equal(result[0], "temporaryInteger");
});

test("completions skip the word being typed and exact matches", () => {
  const source = "int count = 0;\ncou";
  const result = completionsFor(source, "cou", source.length);
  assert.ok(result.includes("count"));
  assert.ok(!result.includes("cou"));
});

test("completions include Java keywords and AP names", () => {
  assert.ok(completionsFor("ret", "ret", 3).includes("return"));
  assert.ok(completionsFor("Arr", "Arr", 3).includes("ArrayList"));
  assert.deepEqual(completionsFor("", "", 0), []);
});

test("highlighting classifies tokens and escapes html", () => {
  const html = highlightJava('int x = 3; // a<b\nString s = "hi"; foo(x);');
  assert.match(html, /<span class="lh-tok-type">int<\/span>/);
  assert.match(html, /<span class="lh-tok-number">3<\/span>/);
  assert.match(html, /<span class="lh-tok-comment">\/\/ a&lt;b<\/span>/);
  assert.match(html, /<span class="lh-tok-string">"hi"<\/span>/);
  assert.match(html, /<span class="lh-tok-call">foo<\/span>/);
  assert.ok(!html.includes("<b"));
});
