# AP customization log (local fork)

Local fork of amosblomqvist/learnharness v0.8.0, tuned for AP Chemistry + AP CS A. Installed over the stock app on 2026-12-05 ~03:05 local. Changes are uncommitted in this working tree (`git status` / `git diff` shows them).

## Backups
- User data before any work: `C:\Users\whyhe\Documents\LearnHarness-backups\data-20261205-011009`
- User data right before install: `C:\Users\whyhe\Documents\LearnHarness-backups\data-20261205-030420-preinstall`
- Stock 0.7.0 installer (to roll back): `C:\Users\whyhe\Documents\LearnHarness-backups\stock-learnharness-0.7.0-installer.exe`

## Changes
1. **SVG fences render** — `components/md-blocks.tsx`: a ```svg fence holding one complete `<svg>…</svg>` renders as an image (data-URI `<img>`, scripts inert) once streaming finishes. xml/html fences stay code. Test: `tests/ap-svg-fence.test.tsx`.
2. **Agent told to draw** — `src/agent/prompts/shared/40-formatting.md`: svg-block rules + ban on ASCII-art particle/array pictures. Shared segment → teacher, prober, practice, side chat.
3. **ap-tools core plugin** — `plugins/ap-tools` (written by an OpenCode lane, verified here):
   - `java-harness.cjs`: Java coding questions on Windows (`node <harness>`; answer.txt + `Tests` class on stdin; javac/java; exit code = pass/fail).
   - `run_java` agent tool (teacher + practice): compile/run a snippet, 10 s cap.
   - `frq` question type: multi-part AP free response with point rubric; graded via `ctx.inference`, falls back to in-reply grading.
   - Test: `tests/ap-tools.test.ts` (6/6).
4. **Default-on plugins** — `src/server/plugin-host.ts`: `ap-tools` and `coding-questions` are enabled unless the user explicitly turned them off (stock: every plugin starts off). `scripts/smoke-core-plugins.mjs` updated to match.
5. **Auto-update off** — `electron/main.cjs` `setupAutoUpdater()` returns immediately. Log line: `auto-update: disabled in the AP fork build`.
7. **Free local dictation (2026-12-07)**: with no Deepgram key, Dictate records the whole run and transcribes it in-app with Whisper (transformers.js, Web Worker, WebGPU else wasm) at Stop, then inserts the text. With a Deepgram key, nothing changes.
   - `components/dictation.tsx`: a keyless 503 from `/api/stt/token` switches the run to local mode. Silent runs are skipped, which stops Whisper's "Thank you." hallucination. The bar shows "Speech model N%" / "Transcribing…".
   - `components/whisper.worker.ts`, `components/local-stt-client.ts`, `src/core/local-stt.ts`: English uses `onnx-community/whisper-base.en`, other languages use `whisper-base`.
   - `app/stt-asset/[...path]/route.ts`: same-origin proxy with a disk cache in `<data>/stt-cache` (~100 MB, downloaded once).
     - The cache is needed because the desktop port, and with it the browser-cache origin, changes every launch.
     - The proxy is outside `/api` because worker requests don't get the desktop secret header. It is GET-only, limited to huggingface.co (onnx-community/Xenova) and jsdelivr onnxruntime-web, and has a traversal guard.
   - Test: `tests/ap-local-dictation.test.tsx`, proven red on the old code. The 77 existing dictation tests pass.
   - Verified: prod build plus headless Chromium with a fake-mic WAV. The exact sentence landed in the composer, and cached transcription runs at ~0.4x realtime on CPU.
8. **Dictation speed (2026-12-07, target ≤3 s Stop→text)**. Measured on RTX 4070 + Intel Arc.
   - `electron/main.cjs` adds `force_high_performance_gpu`. Chromium was picking the Intel Arc.
   - `LocalSegmenter` (`src/core/local-stt.ts`) cuts the live capture at pauses (≥4 s of audio plus a 0.5 s pause; forced cut by 25 s at the quietest frame). Each segment transcribes while the user is still talking (~0.8 s per segment), so Stop only waits on the tail.
   - Warm at launch: when keyless and the model is already cached (`/stt-asset/ready`), the worker loads it and does one silent pass to compile the GPU kernels (cold 3.8 s → warm 0.85 s).
   - Precision check: enc fp32 + dec q4 is the fastest that works. The fp16/fp32 merged decoders in `onnx-community/whisper-base.en` fail to load in ORT-web ("Subgraph output (logits) is an outer scope value").
   - Result: Stop→text 0.87 s for both 12 s and 30 s dictations. Same model, same accuracy.
9. **Coding workbench (2026-12-08)** in `plugins/coding-questions` (approved plan: side panel + maximize, Run = ungraded tests, agent-controlled test visibility).
   - Payload options `allowRun` (default true) and `testsVisible` (default false) on both `coding_question` and `coding_problem`; contractVersion unchanged (1). `readOptions` in `contract.ts`; agent instructions updated.
   - Backend `ctx.handle("runTests")` runs the same tests ungraded; counts presses per question/problem; the graded result gains `runsBeforeSubmit` (then resets). Refused when `allowRun:false`.
   - `src/workbench.ts`: toolbar (Run, Pop out/Dock back, Maximize, Submit proxy), Code|Tests tabs, run output. Pop-out = fixed right panel on `<body>`, body padding-right narrows the chat, drag-resizable, width in localStorage `lh-coding-panel-width`. While popped, the editor binds Tab/Enter/Mod-Enter itself; Submit clicks the host button (`plugin-question-dock` form submit / `practice-send`) and mirrors its disabled state.
   - Tests: `tests/run-and-options.test.ts` new; mocks in backend-grading/backend-practice/contract tests gained `handle`. Unit suite 50: 46 pass, 0 fail, 4 skipped (same skips as baseline). Plugin `tsc --noEmit` clean.
   - NOT done (paused: RAM 97%): `npm run test:browser` / `test:native` in the plugin, root `npm run typecheck`, app rebuild (see Rebuild below), real-app check of a teaching question AND a practice problem (Run, Tests tab, pop out, resize, maximize, Tab/Enter in panel, Ctrl+Enter + panel Submit, dock back).
10. **Quizzing "Agent picks" (2026-12-12)**: Settings → Agent → Quizzing now has three options: Agent picks / Multiple choice / Free recall.
   - "Agent picks" persists `agent.tools.mixed: true` (new writable key in `WRITABLE_TOOL_KEYS`, `src/core/pending.ts`). It wins over `explain`. `quizMechanics` in `src/agent/tools.ts` returns `"mixed"`, which arms both quiz tools: `probe` + `recall` for the prober, and `quiz` + `explain` for the teacher.
   - Prompts: `shared/20-question-tools.md` has the selection rule (MC to tell misconceptions apart or for quick recognition; free recall for explaining, justifying, calculating, or code). `teacher/10-planning.md` and `prober/10-probe-doctrine.md` are reworded for the case where both tools are available.
   - Tests: question-tools, chat-flow, settings-pure, prompt-overrides 129/129. `tsc --noEmit` clean. Not rebuilt or installed yet.
6. **Test-profile seam** — `electron/main.cjs`: `LH_USER_DATA_DIR=<dir>` runs a second instance on its own userData.

## Verification done
- `npm run typecheck` clean; `tests/ap-tools.test.ts` 6/6; `ap-svg-fence` + `svg-image` + `render-md-blocks` 47/47.
- Full CI-equivalent Windows build: plugins:setup, build, smoke-provider-runtime, build-server, smoke-server --electron (incl. smoke-core-plugins), electron-builder --win.
- Packaged Java harness: correct solution passes; ArrayList forward-remove bug fails (`got [3, -2, 4]`); compile errors show file:line.
- Installed app boots on real data; data files unchanged; updater disabled.

## NOT verified (screen was locked overnight)
- Live agent turns in the UI: whether the agent now actually emits ```svg for particle diagrams, poses `frq` questions, and uses the Java harness. Needs one real session.

## Rebuild
```powershell
cd C:\Users\whyhe\learnharness-fork
npm run plugins:setup; npm run build; node scripts/build-server.mjs; npx electron-builder --win --x64 --publish never
# installer: dist\LearnHarness-0.8.0-x64-setup.exe (close the app first; run with /S for silent)
```

## Curriculum (not imported — importing writes to the real knowledge graph and spends Claude usage)
Files in `C:\Users\whyhe\Downloads\LearnHarness-AP\` (see its README.md). Import via the app's notes/source import (folder import), one folder at a time.

9. **Prober reads the graph as scope, not mastery (2026-12-08)**. The knowledge graph only holds true statements, from teacher prose and imported notes. It has no answers or results. But the prober was told its sessions show "what he has already covered" and that solid strands need no re-probing.
   - `src/agent/prompts/prober/10-probe-doctrine.md`: "came up" ≠ "understood". A `file` session = course scope. A strand from the map still needs one confirming question.
   - `src/agent/tools/graph.ts`: the `list_sessions` / `list_propositions` descriptions now say the same thing. Practice mode uses the same tools.
   - Not done, still open: carrying probe assessments across sessions. Also, the Unit 4 chat (`chat_mx84mv3i`) never reached the graph, cause unknown.
   - Verified: `prompt-overrides` + `graph-tools` tests 35/35. Needs an app rebuild to take effect.

10. **Learner profile + agent wish list (2026-12-08)** — **REMOVED 2026-12-12** at the user's request ("completely useless"). All files below deleted (they were never committed) and every call site restored to HEAD; `tsc` clean, zero grep hits. The last profile file was moved to `Documents\LearnHarness-backups\learner-profile-removed-20261212\`. The notes below are history only. Plan: `C:\Users\whyhe\.claude\plans\i-want-you-to-sorted-steele-of-89645ca5-0912-476f-967e-051fc05be537.md`. Wish list: `docs/ap-agent-wishlist.md`.
   - File `<data>/learner-profile.md` (+ `learner-profile-archive.md`, never shown to agents). Per subject: `### Goals & deadlines | Where we left off | Strengths | Weaknesses | Misconceptions | Learned in class`; bullets `- [YYYY-MM-DD · session|school|me] text`; plus `## How I learn`.
   - Pure logic `src/core/learner-profile.ts`: 40/subject cap (oldest strengths archived), "Where we left off" keeps newest 5, render adds server-computed `UNVERIFIED` (weakness >14 days old or older than a later class entry) and `PAST` (a goal's YYYY-MM-DD date passed). Store `src/store/learner-profile.ts` (mtime-guarded save).
   - Injection: `src/server/learner-profile.ts` snapshots once per chat (prompt-cache safe) → `chat-handler.ts` (`learnerProfile` option + systemPromptTokens), `side-chat.ts`. `teacher-agent.ts` appends it and adds `update_profile` (`src/agent/tools/learner-profile.ts`) for teacher/prober/practice.
   - Doctrine `src/agent/prompts/shared/17-learner-profile.md` (also practice): read goals/left-off first, ask once for test date if missing, write at checkpoints and before winding down, re-check UNVERIFIED.
   - UI: "Noted · …" chip `components/artifacts/profile-note-card.tsx`; Settings → Learner profile (`components/settings/learner-profile-section.tsx`, `app/api/learner-profile/route.ts`).
   - Seeding: `LH_DATA_DIR=<data> npx tsx scripts/seed-learner-profile.ts [--dry-run]` (uses the `claude` CLI). Previewed on a scratch copy only.
   - Agent interview: the Chem teacher (Opus) answered inside a copy of the Unit 4 chat. The CS A run was killed by low system memory before replying.
   - Verified: `tests/ap-learner-profile.test.ts` 11/11; with prompt-overrides/practice-agents/side-chat 86/86; typecheck + eslint clean; `/api/learner-profile` GET on a dev server.
   - Real profile seeded 2026-12-08 (Chem + CS A + How I learn). Rebuilt and installed 2026-12-08 08:25 (also ships the other session's ap-tools code-editor work).
   - NOT done: CS A interview (killed twice by low memory), live UI check in the installed app.
