# Decisions

Judgement calls made while Robel was away. Each was put to a separate reviewer, Codex `gpt-6.2-sol` at medium reasoning effort, with no history beyond the brief and the files named. Its choice was followed. Where I adapted a choice, the adaptation and its reason are written below it.

## D1. Plan review (Mon 2026-12-14 ~19:25 UTC)

Sol reviewed PLAN.md against the brief's four rubrics and gates.

**Gaps it found, and what was added to the plan:**
- A coverage check in the gate: every mold rule and every delivery kind needs at least one black-box check, approvals and scheduled work included. (`src/gate`)
- Approvals bound to the exact operation, amount and subject, so an approval for one refund can't release another. (kit money guard)
- The traffic channel keeps the first result and the version that served it for request-ID retries. Stable business keys make a replay under a new request ID a no-op. Tests cover a timeout after a successful side effect and traffic arriving during a switch.
- The sandbox needs a rehearsal from a clean image with no CLI login state. Reserve budget for the change order. Verify both release SHAs on the supplied remote.
- `scripts/verify.mjs` checks remote release SHAs, Friday commit timestamps, the issue and run references in commits, and the joins between ledger and commits.
- Sol raised that the personal `gh` login conflicts with the brief's "under its own identity". Creating a GitHub App needs a browser click on github.com, so this stays a known gap in CLAIMS.md.

**Decisions:**
| # | Question | Sol's choice | Reason (Sol, condensed) |
|---|---|---|---|
| a | How the holdout checks are isolated | Separate Unix users, plus a private checks repo | Keep the checks repo private through grading and give graders access explicitly, because builders also work on later changes. Run the candidate app under a different identity from the examiner. Builders get verdicts only, never fixtures or expected outputs. Record permission checks, rule coverage, repeated money tests and mutation results. |
| b | Who builds and who examines | Builders: Claude Code (Sonnet). Examiner: Codex (GPT) | Splitting the providers gives an independent check author without extra integration work. |
| c | Reader model | Deterministic extraction first, a bounded model fallback | Use the structured fields first. Use the gateway model for ambiguous text when the order supplies one. On the VPS without a gateway, allow one short model call at a time. Anything unresolved goes to clarification or to a person. |
| d | Change orders | Compile validated mold parameters, otherwise run a targeted agent patch | Both paths go through the same independent gate, push, health check, switch and report. If the candidate fails, the healthy release keeps serving. |
| e | Wednesday's scope | A thin agent-generated app on the real runtime kit | Gets a scored run and a harness-made product history. Multi-agent orchestration stays off Wednesday's critical path. |
| f | BRIEF.md | Keep it private | It is in `.gitignore`, kept out of the image build context, and history is checked before publishing. |

**My adaptation of (a), updated after D3:** the builders are Codex CLI processes signed in with Robel's subscription. Copying that login to a second Unix user could rotate the refresh token and break the original. So:
- The checks live in `/srv/tenx-holdouts`, owned by the `tenx-examiner` user, mode 0700, as Sol chose.
- Builders run as `t3` inside bubblewrap. A tmpfs is laid over the holdout store, the harness state dir `var/`, `~/.secrets`, the repo `.env` and `~/.config/gh`, and no-new-privs blocks `sudo`.
- The examiner is an API call made inside the harness process (D3), so it leaves no session files a builder could read.
- In the sandbox image there is no subscription login (models come through `SIMHOURS_MODEL_*`), so builders run there as a separate `builder` user.

## D2. OpenRouter key (Mon 2026-12-14 ~19:30 UTC)

Robel pasted the Week 1 OpenRouter key; it is stored in `~/.secrets/openrouter.env`, mode 600, outside the repo. The key has a $10 limit. It is used for cheap reader and discovery calls on the VPS only, and never goes into the image.

## D3. Builder and examiner models without a Claude Code login (Mon 2026-12-14 ~19:40 UTC)

**New fact.** The Claude Code CLI is not logged in on the VPS (`claude -p` answers "Not logged in"). Codex CLI is logged in.

**Options put to Sol:**
- A: builders on Codex, examiner Claude Sonnet via OpenRouter
- B: Codex for both, on different GPT models
- C: an OpenRouter non-OpenAI cheap model as the examiner
- D: wait for Robel to log in

**Sol's choice: A.** Builders run on Codex CLI with `gpt-6.2-sol`. The examiner is Claude Sonnet through OpenRouter (`anthropic/claude-sonnet-5.5`). This gives Wednesday's run a different model family without depending on a Claude Code login. Examiner calls count against the $3/day OpenRouter cap. On Friday's sandbox run, keep the same family split through the Sim Hours gateway if it offers both.

**Reader model when the order has no gateway: `google/gemini-2.5-flash-lite`.** One bounded, schema-checked extraction call. If the result is still ambiguous, ask the customer.

**Usage limits Robel set at about 19:40 UTC:** OpenRouter at most $3 a day; Claude subscription at most 90% of its limit; Codex at most 64%. Builders therefore run at low or medium reasoning effort, one at a time.

## D4. What the gate does when every attempt is blocked (Mon 2026-12-14 ~19:55 UTC)

**Options:**
- (a) Strict: the order fails.
- (b) Release the best candidate when it is at 90% or more with no money check failing.
- (c) Release, but send the failing rules' cases to a person.
- (d) Something else.

**Sol: (a), keep the gate strict.** The brief requires the holdouts to pass before release. A 90% threshold weighs a wording slip the same as a broken approval rule. A kit-level hand-off could also miss affected cases, because the gate knows which rules failed but not which live deliveries those rules touch.

**Sol's way to improve the odds within four attempts:**
- Make uncovered rules explicit in the feedback.
- When the examiner retracts an invalid check, replace it so coverage holds.
- Rerun the full gate before release.

On a change order, the current version keeps serving until its replacement passes. This is implemented in `src/build.mjs` (`gateLoop`, `appeal`): after a retraction, rules left without a check get new checks from the examiner before the gate runs again.

## D5. Contract-check orders (Mon 2026-12-14 ~19:55 UTC)

**Options:**
- (a) The full pipeline for every order.
- (b) Detect contract checks and run a stub.
- (c) An operator switch.
- (d) Something else.

**Sol: (d).** Run the official contract check against the normal asynchronous order flow first, to see whether it needs a live release within five minutes. While the product is still building, `deliver` answers `rejected` with the reason, which is truthful. `deferred` is kept for work actually accepted for later. Repeat testing uses the local simulator (`sim/`), not Sim Hours. Each official contract check therefore starts a real build. Before running more than one, check Codex usage (`src/builder.mjs` stops builders at 62% weekly).

## D6. What the builder may see of a failed check (Mon 2026-12-14 ~21:45 UTC)

**Situation.** In a local run the builder was stuck at 16 of 48 checks for 3 attempts. It could not reproduce a failure. The customer wrote "the lantern" and the order line was "Camp lantern", but the builder saw only the rule hint and its own actions.

**Options:**
- (a) Keep feedback as it was.
- (b) Show the failed checks' inputs (delivery and fixture data) but never their expectations, log each disclosure, and require fresh checks for the same rules before release.
- (c) Show the inputs and the expected outcomes.

**Sol: (b).** The inputs let the builder reproduce the failure and work out the correct behaviour from the mold, while the assertions stay private. Each disclosed check id is logged (`gates/<product>.disclosed.jsonl`), so graders can see which cases left the holdout set. This revises D1's fixture policy and keeps D4's strict gate. The final candidate must pass the full private suite, including fresh examiner-written cases for the same rules as the disclosed checks. Implemented in `src/gate.mjs` (feedback) and `src/build.mjs` (`gateLoop`: fresh checks before release).
