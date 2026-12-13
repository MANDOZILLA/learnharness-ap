// Real-browser check of the coding workbench: Run, Tests tab, pop-out panel, keys, Submit proxy.
// Needs a built dist/ (npm run build) and CHROME_PATH.
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer-core";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const built = path.join(root, "dist");
const chrome = process.env.CHROME_PATH;
if (!chrome || !fs.existsSync(chrome)) throw new Error("Set CHROME_PATH to a local Chrome/Chromium executable.");
const evidence = fs.mkdtempSync(path.join(os.tmpdir(), "lh-coding-workbench-"));

const html = `<!doctype html><html><head><link rel="stylesheet" href="/styles.css">
<style>body{margin:0;background:#141414;color:#e6e6e6;font:14px sans-serif}#shell{display:flex;height:100dvh}#chat{flex:1;padding:16px;min-width:0}</style></head>
<body><div id="shell"><div id="chat">
 <p id="lesson">Lesson text stays on the left.</p>
 <div data-testid="plugin-question-dock"><div id="editor"></div>
  <form id="hostform"><button type="submit" id="hostsubmit" disabled>Submit answer</button></form></div>
</div></div>
<script type="module">
import {activate} from '/main.js';
let renderer, problemRenderer;
window.calls = [];
window.nextRun = {status:'failed',exitCode:1,stdout:'FAIL sum([1,2]) == 3',stderr:'',stdoutTruncated:false,stderrTruncated:false};
const ui = {mountBadge(c,p){const n=document.createElement('span');n.textContent=p.text;c.append(n);return {update(){},dispose(){n.remove()}}},
  mountMarkdown(c,p){const n=document.createElement('div');n.textContent=p.text;c.append(n);return {update(){},dispose(){n.remove()}}}};
activate({ui,
  call:async(op,input)=>{window.calls.push({op,input});await new Promise(r=>setTimeout(r,50));return window.nextRun},
  registerQuestionRenderer(v){renderer=v;return()=>{}}, registerProblemRenderer(v){problemRenderer=v;return()=>{}}});
document.querySelector('#hostform').addEventListener('submit',e=>{e.preventDefault();window.hostSubmits=(window.hostSubmits??0)+1});
window.hostSubmits = 0;
window.mount = (payloadExtra={}) => {
  window.controller?.abort(); window.handle?.dispose();
  window.controller = new AbortController();
  const payload = {language:'python',starterCode:'def f():\\n    pass\\n',modelSolution:'x',tests:{program:'python3',args:['-'],code:'print("tests here")'},...payloadExtra};
  window.handle = renderer.mountAnswerEditor(document.querySelector('#editor'), {input:{question:'Q',type:'check',nodeId:'n',payload},chatId:'c',
    questionId:'q1',contractVersion:1,variant:'teach',signal:window.controller.signal,active:true,answer:{status:'empty'},
    onChange:s=>{window.answer=s; document.querySelector('#hostsubmit').disabled = s.status!=='ready'}});
};
window.ready = true;
</script></body></html>`;

const server = http.createServer((req, res) => {
  const pathname = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
  if (pathname === "/") { res.setHeader("content-type", "text/html"); res.end(html); return; }
  const file = path.resolve(built, "." + pathname);
  if (!file.startsWith(built + path.sep) || !fs.existsSync(file)) { res.writeHead(404); res.end(); return; }
  res.setHeader("content-type", file.endsWith(".css") ? "text/css" : "text/javascript");
  res.end(fs.readFileSync(file));
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const base = `http://127.0.0.1:${server.address().port}/`;
let browser;
try {
  browser = await puppeteer.launch({ executablePath: chrome, headless: true, userDataDir: path.join(evidence, "profile"), args: ["--no-sandbox"] });
  const page = await browser.newPage();
  await page.setViewport({ width: 1200, height: 800 });
  const errors = [];
  page.on("pageerror", e => errors.push(String(e)));
  await page.goto(base);
  await page.waitForFunction(() => window.ready);

  // Defaults: Run shown, Tests tab hidden, Pop out shown, panel-only buttons hidden.
  await page.evaluate(() => window.mount());
  const visible = sel => page.$eval(sel, n => !n.hidden && n.offsetParent !== null).catch(() => false);
  assert.equal(await visible(".lh-coding-btn--run"), true, "Run shown by default");
  assert.equal(await page.$(".lh-coding-tab"), null, "Tests tab hidden by default");
  assert.equal(await visible(".lh-coding-btn--submit"), false, "panel Submit only when popped");
  assert.equal(await visible(".lh-coding-btn--max"), false, "Maximize only when popped");

  // Run: sends id, current code and payload; shows ungraded failure output.
  await page.click(".lh-coding-btn--run");
  await page.waitForSelector('.lh-coding-run-status[data-test-status="failed"]');
  const call = await page.evaluate(() => window.calls.at(-1));
  assert.equal(call.op, "runTests");
  assert.equal(call.input.id, "q1");
  assert.equal(call.input.code, "def f():\n    pass\n");
  assert.match(await page.$eval(".lh-coding-run-output", n => n.textContent), /not graded[\s\S]*FAIL sum/);
  await page.screenshot({ path: path.join(evidence, "1-inline-run.png") });

  // Pop out: panel on body, chat narrowed, placeholder left in the dock, editor still the same instance.
  await page.click(".lh-coding-btn--pop");
  const layout = await page.evaluate(() => {
    const panel = document.querySelector("body > .lh-coding-panel");
    return { panel: !!panel, panelHasEditor: !!panel?.querySelector(".cm-editor"), placeholder: !!document.querySelector("#editor .lh-coding-placeholder"),
      bodyPad: parseFloat(getComputedStyle(document.body).paddingRight), panelWidth: panel?.getBoundingClientRect().width,
      chatRight: document.querySelector("#chat").getBoundingClientRect().right, panelLeft: panel?.getBoundingClientRect().left };
  });
  assert.ok(layout.panel && layout.panelHasEditor && layout.placeholder, JSON.stringify(layout));
  assert.ok(Math.abs(layout.bodyPad - layout.panelWidth) < 2, "body padding matches panel width");
  assert.ok(layout.chatRight <= layout.panelLeft + 1, "chat does not slide under the panel");
  assert.equal(await visible(".lh-coding-btn--submit"), true);
  assert.equal(await page.$eval(".lh-coding-btn--submit", n => n.disabled), false, "mirrors host Submit (code is ready)");
  await page.screenshot({ path: path.join(evidence, "2-popped.png") });

  // Keys in the panel: Enter auto-indents, Tab indents, Ctrl+Enter clicks host Submit.
  await page.click(".lh-coding-panel .cm-content");
  await page.keyboard.down("Control"); await page.keyboard.press("End"); await page.keyboard.up("Control");
  await page.keyboard.press("Backspace"); // drop trailing newline -> cursor after "    pass"
  await page.keyboard.press("Enter");
  await page.keyboard.type("return 1");
  assert.equal((await page.evaluate(() => window.answer)).value, "def f():\n    pass\n    return 1");
  await page.keyboard.press("Home"); await page.keyboard.press("Tab");
  assert.match((await page.evaluate(() => window.answer)).value, /\n {8}return 1$/);
  await page.keyboard.down("Control"); await page.keyboard.press("Enter"); await page.keyboard.up("Control");
  assert.equal(await page.evaluate(() => window.hostSubmits), 1, "Ctrl+Enter submits via host button");
  await page.click(".lh-coding-btn--submit");
  assert.equal(await page.evaluate(() => window.hostSubmits), 2, "panel Submit clicks host button");
  // Disabled host button is mirrored.
  await page.evaluate(() => { document.querySelector("#hostsubmit").disabled = true; });
  await page.waitForFunction(() => document.querySelector(".lh-coding-btn--submit").disabled === true);
  await page.evaluate(() => { document.querySelector("#hostsubmit").disabled = false; });

  // Resize by dragging the divider; width persists.
  const resizer = await page.$(".lh-coding-panel__resizer");
  const box = await resizer.boundingBox();
  await page.mouse.move(box.x + 3, box.y + 200); await page.mouse.down();
  await page.mouse.move(500, box.y + 200, { steps: 5 }); await page.mouse.up();
  const resized = await page.evaluate(() => ({ w: document.querySelector(".lh-coding-panel").getBoundingClientRect().width, saved: Number(localStorage.getItem("lh-coding-panel-width")) }));
  assert.ok(Math.abs(resized.w - 700) < 10, `dragged to ~700px, got ${resized.w}`);
  assert.ok(Math.abs(resized.saved - resized.w) < 2, "width saved");

  // Maximize then restore.
  await page.click(".lh-coding-btn--max");
  const max = await page.evaluate(() => document.querySelector(".lh-coding-panel").getBoundingClientRect().width);
  assert.ok(max >= 1190, `maximized fills width, got ${max}`);
  await page.screenshot({ path: path.join(evidence, "3-maximized.png") });
  await page.click(".lh-coding-btn--max");
  assert.ok(Math.abs(await page.evaluate(() => document.querySelector(".lh-coding-panel").getBoundingClientRect().width) - 700) < 10);

  // Dock back: editor returns, code kept, body padding cleared.
  await page.click(".lh-coding-placeholder .lh-coding-btn--dock");
  const docked = await page.evaluate(() => ({ panel: !!document.querySelector(".lh-coding-panel"), inDock: !!document.querySelector("#editor .cm-editor"),
    pad: document.body.style.paddingRight, text: document.querySelector("#editor .cm-content").textContent }));
  assert.deepEqual({ panel: docked.panel, inDock: docked.inDock, pad: docked.pad }, { panel: false, inDock: true, pad: "" });
  assert.match(docked.text, /return 1/);

  // Unmounting while popped removes the panel and padding.
  await page.click(".lh-coding-btn--pop");
  await page.evaluate(() => { window.controller.abort(); window.handle.dispose(); });
  assert.deepEqual(await page.evaluate(() => [!!document.querySelector(".lh-coding-panel"), document.body.style.paddingRight]), [false, ""]);

  // allowRun:false hides Run; testsVisible:true shows a read-only Tests tab.
  await page.evaluate(() => window.mount({ allowRun: false, testsVisible: true }));
  assert.equal(await page.$(".lh-coding-btn--run").then(n => n && n.evaluate(e => e.isConnected)), null);
  await page.click(".lh-coding-tab:nth-child(2)");
  const testsPane = await page.evaluate(() => ({ text: document.querySelector(".lh-coding-pane--tests .cm-content")?.textContent,
    editable: document.querySelector(".lh-coding-pane--tests .cm-content")?.getAttribute("contenteditable"), codeHidden: document.querySelector(".lh-coding-pane--code").hidden }));
  assert.equal(testsPane.text, 'print("tests here")');
  assert.equal(testsPane.editable, "false");
  assert.equal(testsPane.codeHidden, true);
  await page.screenshot({ path: path.join(evidence, "4-tests-tab.png") });

  assert.deepEqual(errors, []);
  console.log(`workbench browser check passed; screenshots in ${evidence}`);
} finally {
  await browser?.close();
  server.close();
}
