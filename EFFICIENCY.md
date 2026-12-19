# How we made the delivery harness cheaper and faster

A write-up of what we changed in `tenx-factory`, our TRP2 Week 2 harness, to spend fewer tokens and waste fewer build rounds, and why each change helped.

## What the harness does, in one paragraph

A client order comes in. One model (GPT "Sol", through Codex) interviews the client's people and writes a spec. The same model writes hidden tests from that spec. A second model (Claude Sonnet, through Claude Code) writes the app. A strict gate releases the app only if it passes **every** hidden test. If it fails, the builder gets feedback and tries again, up to 4 rounds. Then the app goes live and serves real traffic, and later a change order is built the same way.

## Where the tokens were going

From the harness's own ledger, input tokens per practice run (thousands, cache reads not counted):

| Run | Discover | Analyse | Examine (tests) | Implement (build) | Total |
|---|---|---|---|---|---|
| practice-3 | 36 | 753 | 122 | 2,913 | ~3,950 |
| practice-4 | 8 | 612 | 120 | 2,344 | ~3,310 |
| practice-5 | 36 | 606 | 203 | 3,556 | ~4,550 |

Two things stood out:
1. **Building was ~75% of the cost.** The builder spent most of its turns *reading* files and re-learning things, not writing code. Every turn re-sends the whole conversation, so extra turns cost a lot.
2. **"Analyse" cost 400-750k for very little.** An agent poked at the client's systems to learn what each tool returns. It learned the same error messages every run.

All three runs also *failed the gate* (for example 39/43, 42/52, 62/66 tests passed). Many failures came from wrong tests, not wrong code. So the builder was burning rounds trying to satisfy tests that contradicted each other.

## The changes

### 1. Use plain code wherever a model isn't needed
- **Probe the systems with code, not an agent** (`src/probe.mjs`). The harness calls every tool once with made-up but valid arguments, follows real ids it finds, and writes down what came back (`docs/world.md`, `docs/samples.json`). The agent only runs when the probe covers less than half the tools. This replaced 330-470k tokens per run with zero.
- **The gate is arithmetic.** Running tests and counting passes needs no model.
- **Parameter-only change orders skip the builder.** If a change only moves a number (a fee, a window, a limit), the harness recompiles `policy.json` and goes straight to testing. No model call.
- **Money and dates are code.** All amounts are integer cents and all date rules use calendar days in code. A model is only used to read what the customer wrote into a small JSON form, never to decide.

### 2. Give the builder everything at the start
The builder's first prompt now holds the spec, the runtime kit guide, the contract facts, the probed systems and any failing-test feedback. It's told not to go looking for them. Before, it spent many turns opening files one by one.

### 3. Cap the builder's turns
At most **15 turns** per builder session, and only the tools it needs (read, edit, write, shell, search). Fewer turns means fewer times the whole conversation is re-sent.

### 4. Short hand-off notes between rounds
At the end of each round the builder writes `NOTES.md`: at most 12 lines on what it changed and what's still open. The next round gets those notes, not the whole previous conversation.

### 5. Right model for each job
Every stage is routed in one file, `routing.yaml`:
- **Discovery and tests: Sol (GPT).** A cheaper model (DeepSeek) wrote tests that contradicted each other or were stricter than the spec, and that blocked good builds. Good tests save builder rounds, which are the expensive part.
- **Builder: Claude Sonnet, on a separate account**, so builds don't use up the main account. Medium effort first, high effort only after a failed gate. This is the "start cheap, step up on evidence" rule from Week 1. If that account runs out mid-build, it falls back to Claude Haiku on OpenRouter under a hard $3/day cap.
- **Using the tests and the builder from different model families** keeps the tests independent of the code they judge.
- **Reading customer text: the cheapest model that follows a schema** (Gemini Flash Lite), one short call per message, cached so the same text is never read twice.

### 6. Stop wasting build rounds on bad tests
- **Drop self-contradicting tests** before they reach the gate.
- **Check each test's fake data against real data shapes** from the probe. A test built on a made-up shape is thrown out and replaced.
- **Appeal failed tests in small batches** (4 at a time, short reasons). When the test-writer agrees a test was wrong, it's withdrawn and a new one is written so every rule stays covered. One big appeal call used to hit the model's reply limit.
- **Show the builder the *inputs* of a failed test, never the expected answer.** That way it can reproduce the case. Those tests are then replaced with fresh ones before release, so the final check is still hidden.
- **Split test writing by groups of rules**, so each call is small and focused.

### 7. Don't throw away good work
- **Never build on a regression.** If a new round fails *more* tests than the best so far, the code is put back to the best version before the next round.
- **Re-test the best earlier version at the end.** Appeals change the test set between rounds, so an older version may pass the final set even if the latest one doesn't.
- **Resume from checkpoints.** If the harness restarts mid-order, it picks up where it stopped instead of redoing discovery and tests.

### 8. Stop small wastes
- **Don't retry "not found."** A pattern meant to catch server errors (5xx) also matched record ids like `R-5001`, so "order R-5001 not found" was retried for 45 seconds each time. Fixed so only real temporary errors are retried.
- **Usage caps checked before every model call:** Codex stops at 62% weekly and 54% of the 5-hour window; OpenRouter stops at $3/day. Practice runs use fewer build rounds (`TENX_MAX_ATTEMPTS`).
- **A kill switch** (a file) stops a run, a product or everything at once.

## What we don't know yet

- **The "after" numbers.** The full set of cuts (items 1-4) went in on 15 Dec. The first complete practice run with all of them (practice-7) hasn't run yet. practice-6, which had only part of them and stopped after 2 build rounds, used ~1.35M input tokens.
- **Subscription cost shows as $0** in our ledger, because the builder and Sol run on subscriptions. We track tokens, not dollars, for those.

## If you're building something similar, the short version

1. Measure first: log tokens per stage, so you know where the money goes.
2. Anything a script can do, a script should do.
3. Front-load context, cap turns, and pass short notes between rounds instead of whole histories.
4. Spend on test quality. Bad tests make the expensive builder spin.
5. Keep the best version so far and never build on a regression.
