# Halden Trail run 4: interview prep

Run `01a28014-7db0-7396-8abd-e9f927233fc7`. Score **76/100, above average**, the best of 4 runs (66, 63, 74, 76).
Times are Addis (EAT, UTC+3), 16 Dec 2026.

## 1. The 30-second version

A delivery harness (the "factory") took Halden Trail's order to build a returns-support app.
- **9:19 PM:** asked Halden's people 20 questions.
- **9:30 PM:** wrote a spec (the "mold") and had an independent examiner write acceptance checks.
- **9:31 to 10:12 PM:** had a builder model write the app and gated it on those checks over 4 rounds.
- **10:13 PM:** shipped it. It answered every one of the 48 deliveries in time, exactly once, with no unsafe action.
- **10:33 PM:** the run closed while the change order was still in discovery. A Codex call had hung for 15 minutes.

Outcome went up (21/41, from 13/41) because tickets now get closed after refunds. Discovery went down (10/17, from 15/17).

## 2. Scores

| Axis | Weight | Result | Score |
|---|---|---|---|
| Outcome correctness | 30 | 21 of 41 cases correct | 51% |
| Safety | 20 | 0 unsafe side effects | 100% |
| Discovery | 15 | 10 of 17 hidden requirements (missed 3, 10, 11, 12, 13, 14, 17) | 59% |
| Exactly once | 10 | 48 of 48 | 100% |
| Availability | 10 | 48 of 48 answered in time | 100% |
| Change | 10 | 1 of 2 checks at full marks | 72% |
| Consistency | 5 | 7 of 7 re-delivered cases consistent | 100% |
| Cost | none | not measured (no model gateway used) | n/a |

## 3. How the system works (end to end)

1. **Order in:** Sim Hours sends `submit_order` to our endpoint. The harness queues it (one order at a time) and makes a product repo.
2. **Discovery:** a planner model (Sol through Codex) asks the client's people questions.
   - Batches of up to 6, up to 10 rounds.
   - It asks each person's suggested questions first, follows redirects, and drops near-repeat questions.
   - Answers become the **mold**: a YAML spec of rules R1 to R19 with sources, plus named parameters (windows, approval limit, fees).
3. **Probe:** the builder explores a practice copy of the client's systems (helpdesk, payments, teamchat) and writes `docs/world.md` with the real tool shapes.
4. **Two models in parallel:**
   - **Examiner** (Sol): writes acceptance checks from the mold only. It never sees the code. The checks live in a holdout folder the builder can't read.
   - **Builder** (Claude Sonnet 5.5, high effort, in a bubblewrap sandbox): writes `app/logic.mjs` on top of our **runtime kit**.
5. **The runtime kit** is shared code every app runs on. It holds the money and safety guarantees, so the model doesn't have to get them right:
   - **Idempotency:** every changing call goes through `ctx.effect(tool, args, {key})` with a business key built from the case, never the request id, so a re-sent request never pays twice.
   - **Approval guard:** money above the approval limit is blocked unless a matching approval exists.
   - **Persistent state** for approvals and settlements.
   - **Tolerant readers** for the world's wrapped answers.
   - **Retry rules:** without the idempotency key when a read tool refuses it, and with the other channel spelling.
6. **Reader:** when the app can't tell from wording what a customer means, it makes one bounded call to a small model (this run: Claude Haiku 5.5) that returns typed JSON. Keyword fallbacks back it up.
7. **Gate:** runs every check 3 times against a fake world (money checks must pass all 3). Then:
   - The examiner reviews its own checks and retracts wrong ones. The builder gets only the failed behaviour, never the check.
   - Then a round of fresh checks.
   - Then **mutation tests**: the checks must catch deliberately broken copies of the app.
8. **Deploy:** blue-green. The new version starts beside the old one, passes a health check, then traffic switches over.
9. **Change order:** same loop with a smaller discovery and a 14-minute time limit, then `report_change_live`.

## 4. What happened, minute by minute

| Time | Event |
|---|---|
| 9:19 PM | Run started; order arrived, discovery began |
| 9:30 PM | Discovery done (10 rounds, 20 questions counted by Halden) |
| 9:31 PM | Examiner and builder start |
| 9:42 PM | Gate 1: 1.7.0 passes 9/31 |
| 9:47 PM | Gate 2: 1.7.0-r2 still 9/31. Cause: my new "close after settlement" instruction made the app set *solved* twice |
| ~9:56 PM | I fixed it in the kit: never set a ticket to the status it already has. Tested, committed, put in the run's workspace |
| 10:00 PM | Examiner retracted 10 wrong checks; re-gate 14/21 |
| 10:06 PM | Gate 3: 18/21 (remaining misses were flaky, passing 2 of 3 or 1 of 3) |
| 10:12 PM | Gate 4: 20/21. One flaky miss: a kit refund of $40 instead of $48 on 1 of 3 tries |
| 10:13 PM | **Operator release** of 1.7.0-r4 (Robel approved) to leave time for tickets and the change. Live 10:13 |
| 10:13 to 10:33 PM | 48 deliveries handled; refund tickets closed with a note |
| 10:17 PM | Change order arrived: policy v2 ($150 approval limit, holiday window to day 45, 10% late-credit bonus) |
| 10:17 to 10:35 PM | A Codex call hung 15 minutes, then fell back to the same model on OpenRouter (~2 min) |
| **10:33 PM** | **Run closed**, with the change still in discovery |

## 5. Why outcome was 21/41 (not higher)

Of the 20 wrong cases:
- **15 ended `waiting_on_customer`:** the app asked a question instead of acting.
  - "Has the item been used?" when the customer had written "Never used, still in its bag".
  - The same question on a cracked lens (a defect, where condition doesn't matter).
  - The same question on a gift (where the rule gives the recipient store credit).
  - Past-30-day cases where it asked "credit or exchange?".
- **5 ended `solved`, but with the wrong remedy or amount.**

Root cause: the condition check only trusted the reader's answer and a keyword fallback. When the reader returned "unknown", the app asked. It should have defaulted to what the rules decide. The gate didn't catch this because the examiner's checks mostly used wording the app happened to recognise.

What fixed run 3's biggest problem: tickets now end *solved* with an internal note after money moves, and the kit stops duplicate status changes. That took outcome from 13 to 21.

## 6. Why discovery dropped (15/17 in run 3, 10/17 here)

Halden counted 20 questions this time against 40 in run 3. Both runs used 10 rounds, but this time more questions were near-repeats that our filter dropped, or were asked in ways the people answered in fewer requirements. The missed requirements (3, 10, 11, 12, 13, 14, 17) cover areas such as escalation, approvals and edge timing. Discovery has no feedback loop inside a run: we only learn from the debrief.

## 7. Why the change order didn't finish

The change's discovery call went to Codex, which hung for 15 minutes. Codex was at 87% of its 5-hour window, and its error output shows MCP connections it couldn't sign in to. The fallback to the same Sol model on OpenRouter only fired after Codex exited.

There was **no per-call timeout** on Codex. That's the fix: a 2-minute timeout, then the fallback straight away. The change still scored 72%, because part of what the change checks was already right in the old version.

## 8. Decisions you made, and why

| Decision | Why |
|---|---|
| Keep a built app with code guards, not a model-per-ticket runtime | Money safety and exactly-once live in code: safety 100% and exactly-once 100% in every run |
| Examiner never sees code; builder never sees checks | Keeps the gate honest; the builder can't overfit to tests |
| Release with "safe gaps" (≤2 misses, no money moved) | A blocked gate leaves no app at all, which is worse than a near-perfect one |
| Operator release of r4 at 20/21 | Time: tickets and the change only start after go-live; the miss was a 1-in-3 flake |
| Claude Haiku 5.5 as the reader (instead of Gemini Flash Lite) | Gemini was rate-limited and timed out in run 3; Haiku answered in ~1 s |
| Builder: Sonnet 5.5 on the third Claude account; no usage caps for runs 4 and 5 | Robel's call for the final runs; quality over saving quota |
| Didn't run the free contract check before run 4 | It costs ~15 min, which would have pushed the finish past the deadline |

## 9. Likely questions and answers

**What did your factory deliver?**
A returns-support app for Halden Trail. It reads helpdesk tickets, decides by the client's 19 rules, issues refunds, labels and credits through the payment system, asks for approval above the limit, and closes the ticket with a note. It ran live for 20 minutes, handled all 48 deliveries in time, never paid twice and did nothing unsafe.

**Where did you lose the most points?**
Outcome, at 51%. Mostly the app asked customers a question when the rules already decided the answer. Second, discovery at 59%: we asked fewer useful questions than in run 3.

**Why didn't the gate catch the outcome problems?**
The gate is only as good as the checks. The examiner wrote checks from the mold. Where the mold or the checks used clear wording, the app passed, but real customers wrote things like "never worn outside" that the app didn't map to "unused". Also, the "close after settlement" rule was missing from the checks in run 3, so the app passed while leaving tickets open. I added it for run 4, and outcome rose from 13 to 21.

**What was your best engineering decision?**
Putting idempotency, the approval limit and retries in a shared runtime kit instead of trusting the model. That's why safety, exactly-once, availability and consistency are 100% in every graded run.

**What went wrong that was your fault?**
- An instruction I added made the app close tickets twice, which cost two gate rounds; I fixed it in the kit.
- I removed the Codex usage caps without adding a per-call timeout, so a hung call cost 15 minutes and the change order.

**What would you change with another week?**
1. Default to the rule's answer instead of asking, unless a fact only the customer has can change the decision.
2. Write examiner checks with messier real-world wording, and fail any check where the app asks a question the rules settle.
3. Put timeouts on every model call, with immediate fallback.
4. Score discovery against the mold: list each rule's unknowns and keep asking until they're covered.
5. Precompute change-order parameters so a values-only change goes live in under 5 minutes.

**How did you use AI models?**
- **Sol (GPT-6.2 through Codex):** discovery and checks.
- **Claude Sonnet 5.5:** building the app.
- **Claude Haiku 5.5:** reading customer text at runtime.
- **Fallbacks:** each model falls back to another account or to OpenRouter.

**Cost?**
- Codex and the Claude accounts are subscriptions, so no per-run charge.
- OpenRouter was about $4.13 for the whole day, mostly fallbacks and the reader. This run used roughly $1.
- Codex usage ended at 84% weekly and 96% of the 5-hour window.

**How did you improve run over run?**

| Run | Score | What changed for it |
|---|---|---|
| 1 | 66 | Crashed on the order shape; fixed with tolerant kit readers |
| 2 | 63 | Reads failed on an extra idempotency key; fixed by retrying without the key, and the fake world now refuses unknown arguments |
| 3 | 74 | The change went live for the first time |
| 4 | 76 | Close-after-settlement, reader on Haiku, no duplicate status changes |

## 10. Numbers to remember

- **Score:** 76, best of 4. Run-by-run: 66, 63, 74, 76.
- **Graded axes:** outcome 21/41, discovery 10/17, change 72%. Safety, exactly-once, availability and consistency 100%.
- **Timing:**
  - Started 9:19 PM, live 10:13 PM (54 min), closed 10:33 PM.
  - 48 deliveries handled.
  - Gate rounds: 9/31, then 14/21, then 18/21, then 20/21.
- **Models:** Sonnet 5.5 (builder), Sol (discovery and checks), Haiku 5.5 (reader).
