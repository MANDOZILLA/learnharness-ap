# Agent wish list (AP fork, 2026-12-08)

How it was gathered: the real teacher agent (claude-code provider, Opus) was interviewed as a follow-up turn inside a copy of the learner's "UNit 4 review" chat, so it answered from what it actually ran into. The run used a scratch copy of the data dir, so the real graph and chats were not touched. The same interview in the AP CS A chat ("2D array practice") was killed by low system memory before it replied; rerun it later.

## Ranked wishes (estimates are value / effort / risk)

| # | Wish | Source | Value | Effort | Risk |
|---|------|--------|-------|--------|------|
| 1 | **Goals & deadlines** profile section: test dates, teacher, unit, per-topic progress-check results, the learner's requested format (e.g. "min 5 diagnostic questions per subunit") | agent #1 | high | low (profile section + doctrine) | low |
| 2 | **Where we left off** per subject: owed questions, the current plan node, misconceptions under repair. Carries over to the next session | agent #2 | high | low–med (profile section, agent updates at session end) | low |
| 3 | **Profile write nudges**: relax "wait for a second sign" when the thinking makes the cause clear, and prompt for an update at natural checkpoints (end of a subunit or repair). The agent admitted it wrote nothing all session | agent §3 | high | low (doctrine edit) | low |
| 4 | **Question render lint**: reject or warn on double-escaped `\n` and raw `\text{}` in quiz/explanation fields before showing them. Five explanations rendered broken this session | agent #3 | high | med (validation in the quiz tool + test) | low |
| 5 | **Particle-diagram tool**: species, counts, charges, before/after → consistent SVG with a legend (the agent fell back to text grids) | agent #4 | med–high for Chem | med | low |
| 6 | **Frustration rule**: allow one plain line ("this is fixable") plus a smaller next step | agent §3 | med | trivial (voice doctrine) | low |
| 7 | **Option letters resolved in thinking**: map "it can't be A" to the option text before the agent reads it | agent §2 | med | med (core answer presentation) | med |
| 8 | **Diagnostic questions during teaching + ungraded predictions** | agent #5 | med | high (core method/phase code) | high |
| 9 | Side-helper reasoning attached to the question it was about | agent §2 | low–med | med | med |

## Raw answer: AP Chem teacher (Opus)
Here are frank answers, based on this session. Per your request, I haven't called any tools.

**1. What I wish I'd known at the start**

- **Your test date and how far your class has gotten.** I didn't know if the Unit 4 test is tomorrow or in two weeks. That decides whether a diagnostic of 45+ questions plus step-by-step repair is the right plan, or whether we should go straight to the net ionic and particle-picture gaps.
- **Your actual scores on the progress check.** "chem-unit4/unit-4-progress-check-scope.md" was in the knowledge graph, but I could only see proposition titles, not your results. You told me "I think I can write net ionic," and your answers showed it isn't secure yet. Knowing your per-topic scores would have let me skip parts of the diagnostic and start teaching where you were weakest.
- **How you answer.** Your thinking fields are dictated. You often answer at 0–50% confidence, refer to options by letter, and get frustrated quickly once you're guessing. If I'd known that, I'd have kept steps smaller from the first question. I also wouldn't have opened with a long, untaught diagnostic run, even though you asked for one. I'd have mixed in teaching sooner. You made that choice yourself 13 questions in.
- **Your core misconception.** You believe ions in solution pair up into "NaCl molecules" or "NaNO3." This one wrong model caused most of the misses in 4.1, 4.2 and 4.3. It's common enough that a profile entry like "check whether he thinks dissolved ions stay bonded" would have let me test it in question 1 instead of discovering it around question 8.
- **The materials themselves.** Your teacher's (Farabaugh) actual problems and wording. I had titles like "Copper–silver net ionic equation," but not the questions.

**2. Tools I lacked or had to work around**

- **A rendering check for question fields.** The explanations for 4.1 Q1–Q5 were double-escaped, so you probably saw literal "\n" and raw "\text{...}". That includes the neutralization explanation ("H+ + OH- → H2O; Na+ and Cl- stay as separate ions"), which would have pre-empted your later misses on ion pairing. A lint or preview step would have caught it: it takes a question payload and returns the rendered result plus warnings like "literal backslash-n found" or "unrendered LaTeX."
- **A particle-diagram renderer.** This unit is mostly about particle pictures. I fell back to ●○ text grids in 4.3 Q3 and again when re-teaching it. My own formatting rules ban that, and the grids were harder for you to read than a real drawing. I could have hand-written SVG but didn't. A purpose-built tool would make the right choice easy every time. It would take a list of species with counts and charges, plus a before/after flag, and return a consistent SVG with a legend.
- **Diagnostic questions during teaching.** After the diagnostic ended, I can only tag questions "predict" or "check." But you asked for at least 5 diagnostic questions per subunit, and those are still owed for 4.4–4.9 plus two for 4.3. They'll show up mislabeled, and they'll move the plan map as if teaching had happened.
- **A progress ledger.** Something keyed to the subunits that records "4.3: 3/5 diagnostic, 2 owed; 4.4–4.9: 0/5." Right now I'm tracking your explicit requirement in my own context, which won't survive the session.
- **Thinking with option letters resolved.** Your thinking says things like "it can't be A" using the letters you saw. I map those back through the option order by hand, and I made that mapping error-prone more than once. The tool should return your thinking with each letter mapped to its option.
- **Reading the material, not just titles.** "find" timed out on chem-unit4, and the knowledge graph only gave me titles. I could have sent the PDFs to the PDF reader and didn't, so that's partly on me. A quick tool that returns proposition text plus source page, for example "show me the net ionic problems in Farabaugh 4.1–4.4," would have let me use your teacher's exact problems.
- **Your helper chat on the same question.** Your best reasoning on the Pb(NO3)2 question arrived through the side helper, after the fact. It would help if helper reasoning were attached to the question it was about.

**3. Unclear, conflicting, or in-the-way instructions**

- **Your explicit request vs. the method.** The method says to teach only the minimum path and re-teach nothing you already hold. You asked for at least 5 questions per subunit. They mostly fit together, but nothing in my instructions says your explicit format overrides the method's defaults. I had to work that out myself.
- **The end of the diagnostic phase.** The tool that ends the diagnostic forces a full switch to teaching, but your diagnostic wasn't finished. Phases need to be able to interleave, which is what you actually chose.
- **Frustration.** The tone rules say no praise and no performed reactions. That's mostly right for you. But when you wrote "I'm so fucked," the rules gave me nothing except "continue." A brief, plain acknowledgment that this is fixable, plus a smaller next step, would be allowed under the spirit of the rules. The text reads as forbidding it.
- **Predictions are graded.** Prediction questions show you a wrong-answer verdict, even though the instructions say a wrong guess is the point. For a frustrated learner, a red mark on a guess you were invited to make works against you. Predictions should show "here's what's true," not a correct/incorrect verdict.
- **No guidance on session length.** The method (one step, one check, repair before moving on) across 9 subunits implies many hours. There's no guidance on deadlines, natural stopping points, or when to cut depth for coverage.
- **Profile updates.** The rule to "wait for a second sign" plus no prompt at natural moments meant I wrote nothing to your profile all session. That's despite clear, repeated evidence: dissolved ions treated as paired, coefficient vs. subscript confusion, SNAP used as a slogan, the color-change shortcut. That's a failure on my part, and the instructions made it easy to defer.
- **Minor.** "All messages must go through send_to_user" conflicts with this request. I followed you.

**4. The profile block and update_profile**

The shape is right: dated bullets, a source tag, UNVERIFIED marking, and a cap. Changes I'd make:

- **Add a "Goals and deadlines" section:** test date, teacher, which unit, and your requested format (for example, "min 5 diagnostic questions per subunit").
- **Add a "Where we left off" section,** separate from strengths and weaknesses: owed diagnostics, the current plan-map node, and the last misconception being repaired. Without it, next session starts over.
- **Key entries to course topics** (4.1–4.9 here) with a status: not tested, diagnosed weak, taught, demonstrated. Free-text bullets can't show coverage at a glance.
- **Attach the evidence to each entry:** the question plus your answer, in one line. Then the next session can re-test exactly that, not something vaguer.
- **Add a "Self-assessment calibration" entry.** For example: "Says he can write net ionic; evidence says not yet." That changes how much I trust what you tell me.
- **Let "How I learn" hold how you interact,** not just preferences: "dictates; swears when stuck; 0% confidence means a pure guess; prefers teach-as-you-go once frustrated."

**Top 5 wishes, ranked by effect on your learning**

1. **Your class status:** test date, per-topic progress check results, and what was covered in class. This changes the whole plan's scope and pacing from the first move.
2. **Persistent "where we left off" state with a per-subunit ledger.** It would carry your minimum-5 requirement, the questions still owed, and the misconceptions under repair into the next session. It should come with automatic nudges to update the profile.
3. **A render check on every question field.** One bad batch cost you the feedback on five questions, including the one that would have fixed the ion-pairing misconception early.
4. **A particle-diagram tool.** Unit 4 is mostly about particle pictures, and text grids were the wrong medium for you.
5. **Diagnostic questions allowed during teaching, and predictions that aren't graded.** I could finish the diagnostic you asked for without mislabeling it, and your guesses wouldn't come back as failures.
