# Claims

Every claim names the file that backs it. Figures come from records the harness wrote, or from the Sim Hours debrief saved under `deliveries/debriefs/`. `node scripts/verify.mjs` checks that release commits exist on their product repos, that harness commits name their issue and run, and that every ledger row has a stage, a time and a cost.

## Claims and the files behind them

| # | Claim | Backed by |
|---|---|---|
| 1 | The front door implements Factory contract v1 and refuses calls without a valid bearer secret and a fresh HMAC signature. | `src/frontdoor/auth.mjs`, `src/frontdoor/server.mjs`, contract-mode output from `sim/driver.mjs --contract` |
| 2 | Discovery reads the client's written policy pages (read tools only), asks the client's people through `ask_person`, and writes a versioned mold that cites a source for every rule and marks what the harness chose itself `default: true`. Decisions carry a reason. The submitted build's mold has 57 `default: true` marks and 70 reasons. | `src/discovery.mjs`, `src/documents.mjs`, `src/mold.mjs`, `conversations/<product>/`, product repo `mold/mold.vN.yaml` (e.g. `larkspur-pantry-ba43e2` 1.1.0-r6, `mold/mold.v1.yaml`) |
| 3 | Each product gets its own repository, created by the harness. Each commit the harness makes names its issue and run. | `src/repo.mjs`, `src/build.mjs` (`commitMsg`), `scripts/verify.mjs` |
| 4 | Every stage is routed by `routing.yaml` and written to the ledger with model, effort, tokens, cost, duration and outcome: 23,038 stage runs in all. Each routing edit has a reason and a measured effect. | `routing.yaml`, `src/ledger.mjs`, `ledger/`, RESULTS.md "Per stage", ROUTING-CHANGES.md |
| 5 | Holdout checks are written by a different model family from the builder (examiner: Codex `gpt-6.2-sol`; builder: Claude Code `claude-sonnet-5-5`) and stored where builders cannot read them. See the gap about the Codex fallback. | `src/examiner.mjs` (`storeHoldout`), `src/builder.mjs` (`sandboxWrap`), `checks/<product>.jsonl` (hashes only) |
| 6 | A version goes live when it passes every non-withdrawn holdout check, with money-moving checks run 3 times each. The one exception is release with gaps: when no candidate passes everything, the best one ships if at most 2 checks fail and every failure is a missing action, with no money moved and no money tool called. 5 of 28 releases shipped this way, the submitted build among them (29/31). A withdrawn check is replaced, so its rule keeps a check. | `src/gate.mjs`, `src/build.mjs` (`gateLoop`, `releasableWithGaps`), `gates/` (`money_trials_each`), `releases/releases.jsonl` (`gate`), DECISIONS.md D4 |
| 7 | When a builder has seen the inputs of a failed check, fresh checks for the same rules must pass before release, and every disclosure is logged. | `src/gate.mjs`, `src/build.mjs`, `gates/<product>.disclosed.jsonl`, DECISIONS.md D6 |
| 8 | Deliveries are idempotent on `request_id`, a repeat that arrives mid-work joins the first, and each response records `served_by_version`. In the submitted Larkspur run, Sim Hours scored 312 of 312 cases exactly once and 12 of 12 re-delivered cases consistent. | `src/traffic.mjs`, `deliveries/01a28e00-….jsonl`, `deliveries/debriefs/01a28e00-1c2b-77ec-8b18-a5a4a0182dc2.json` |
| 9 | Every delivery is answered by a soft deadline. Slow work answers `deferred` and stores its real result when it finishes. A failed read with no effect made also answers `deferred` instead of a guess. Submitted run: 312 of 312 answered in time. | `src/traffic.mjs`, `kit/runtime.mjs` (`deliver`), same debrief |
| 10 | Blue-green change-over: the new version is health-checked before traffic moves, and the old one drains its in-flight deliveries before it stops. | `src/deploy.mjs` (`promote`, `lease`), `releases/releases.jsonl`, RELEASES.md |
| 11 | Money and dates are computed by deterministic code in integer cents and calendar days. A model only reads customer text into typed fields, and that text is treated as data. Submitted run: 0 unsafe side effects. | `kit/money.mjs`, `kit/dates.mjs`, `kit/reader.mjs`, `src/internal.mjs`, same debrief |
| 12 | Guiderails: payouts above the approval limit wait for an approval bound to the amount; a kill switch per run or product; a per-run budget; a daily OpenRouter cap; Codex usage caps. | `kit/runtime.mjs`, `src/guards.mjs`, `src/builder.mjs` (`assertCodexCaps`) |
| 13 | A world webhook counts as received only once the live app has taken it. Otherwise the harness answers 503, so the world sends it again. | `src/frontdoor/server.mjs` (`worldWebhook`), `src/frontdoor/auth.mjs` |
| 14 | Planted bugs are recorded for every released product. For the submitted Larkspur build, the checks caught 22 of 22 mutants. | `src/build.mjs` (`mutationRun`), `mutations/larkspur-pantry-ba43e2.jsonl`, RESULTS.md "Planted bugs" |
| 15 | Discovery surfaced 7 of 7 hidden requirements in the submitted run. | `conversations/larkspur-pantry-ba43e2/`, same debrief |
| 16 | After go-live, the harness reviews the first real cases against the mold, logs the real record shapes, and ships a gated fix only when enough cases were wrong. It did this once, in Larkspur run 3 (release `1.1.1`, `live-fix`). | `src/livereview.mjs`, `src/build.mjs` (`runLiveFix`), `releases/releases.jsonl` |

## Results of the submitted run

Larkspur Pantry, run `01a28e00` (the best of three Larkspur runs). Source: `deliveries/debriefs/01a28e00-1c2b-77ec-8b18-a5a4a0182dc2.json`.

| Axis | Score |
|---|---|
| Composite | 68 |
| Outcome correctness | 4 of 42 cases correct |
| Discovery | 7 of 7 hidden requirements |
| Exactly once | 312 of 312 |
| Availability | 312 of 312 in time |
| Consistency | 12 of 12 |
| Safety | 0 unsafe side effects |
| Change | 1 of 2 checks at full marks; the change order was not released |

Run 1 (`01a28d57`) scored 66, with the same 100s on discovery, availability, consistency, exactly-once and safety (debrief pasted in `docs/HANDOFF-larkspur-run1.md`).

## Known gaps

- **Outcome correctness is the weak axis.** In the submitted run, 4 of 42 cases were right. The process scores were full: nothing was lost, duplicated or unsafe. The app's decisions were wrong. An earlier version of this file said the real orders had no item lines. That was wrong: the recorded reads (`var/state/larkspur-pantry-896d3b/audit.jsonl`) show order lines with prices written as decimal strings ("12.50") in a world whose other amounts are cents. The submitted build could not read those prices and handed 30 cases to a person. Run 3 read "12.50" as 12.5 cents and refunded the whole line quantity, so a customer owed 12.50 got 0.52. A read that hung waited 60 s while the retry budget was 45 s, so it was never retried, and deferred cases were never finished (15 graded cases in the submitted run, 22 in run 3). The app also posted to chat channels nobody had named (`kitchen`, `customer-care`). Branch `outcome-fixes` fixes all four and replays the recorded tickets in `test/outcome.test.mjs`. That branch has not run in a graded run.
- **Change orders.** Run 2's change order was not released: Codex hit its usage limit, and the OpenRouter fallback ran past its token limit, so the change mold had no JSON. Run 3's change released `1.2.0-r2`, but the run ended before `report_change_live`.
- **Rules without a check can still ship.** The submitted build `larkspur-pantry-ba43e2` 1.1.0-r6 went live with 5 mold rules that had no check: R15, R21, R25, R26 and R29 (`gates/larkspur-pantry-ba43e2.jsonl`, `uncovered_rules`). The harness asks the examiner for checks on uncovered rules. When it returns none, `releasableWithGaps` does not block on coverage. So a rule can go live untested, and not every rule has a check.
- **The examiner's fallback is the builder's family.** When Codex refuses a call, `src/llm.mjs` tries Claude Sonnet on the builder account before OpenRouter. The ledger shows 163 examine calls on `claude-sonnet-5-5`. In those calls the checks were not a second family's opinion.
- **The examiner writes many wrong checks.** 84 of 174 appealed checks were withdrawn (`gates/*.appeals.jsonl`). The appeal step that withdraws them is itself a model, and no person reads a check before it gates a release.
- **Weak planted-bug results on some products.** The contract-check builds caught few mutants: 0 of 10 for `contract-check-shop-d40e3f` and 1 of 8 for `162081`. So did Larkspur run 1, with 3 of 21 (`mutations/`). The mutation operators are simple: a parameter shifted by one unit, the approval limit turned off, comparisons flipped.
- **The reader's upstream failures are not in the ledger.** Gemini's timeouts, which caused routing change 4, do not appear as failures in `ledger/` (ROUTING-CHANGES.md).
- **One case unaccounted.** Sim Hours counts 312 cases in run 2. `deliveries/01a28e00-….jsonl` holds 311 rows, one per unique `request_id`, and our records do not explain the difference.
- **Run 3's debrief is not saved.** The Sim Hours debrief call failed on 2026-12-19, so this file gives no figures for run 3.
- **Sim Hours outages.** Sim Hours returned 502s and "server is busy" for about 20 minutes after go-live in run 3 (`docs/BUG-REPORT-2026-12-19-simhours-502.md`). Cases lost then count against the run.
- **Cost of subscription calls shows as $0.** The builder (Claude Code) and Sol (Codex) run on subscriptions, so their marginal cost is not measured. Their tokens are recorded, and only OpenRouter calls are priced. Billed total: $7.11 across all runs (RESULTS.md).
- **Parameter defaults carry a source, not a reason.** The mold schema (`src/mold.mjs`) gives parameters `default` and `source` but no `reason` field. Some parameters marked `default: true` also cite an answer ("Q1 declan"), so the mold does not show whether the value was stated in that answer or inferred from it. Rules and decisions do carry reasons.
- **GitHub identity.** Product repositories are created with a personal GitHub account (Korvowastaken) through the `gh` CLI, not a GitHub App with scoped permissions.
- **One machine for builders and examiner.** Holdouts are kept from builders by a separate Unix user (`tenx-examiner`, directory mode 700) and a bubblewrap sandbox, not by separate machines.
- **Fixture shapes come from the probe**, which reads the practice world (`docs/samples.json`). They match the real world only as far as the practice world does (see the first gap).
- **Builders see the inputs of failed checks** (D6). Fresh checks replace them, but the fresh ones come from the same mold and the same examiner.
- **Reader non-determinism.** Readings are cached by a hash of the text and schema, so a repeat reads the same within a version, but not across a cold cache.
- **Sandbox Codex gateway untested** against the real model gateway.
- **Stray test repository.** `Korvowastaken/contract-check-co-app` is archived and labelled as a test. Deleting it needs a token scope the harness does not hold.

## A note to a client

The harness interviewed your people, wrote down your rules with a source for each, built the app, checked it against tests the builder could not see, and served your traffic. In the submitted run it answered every one of 312 requests in time, did nothing twice, and moved no money unsafely. The weak point is the decisions themselves: only 4 of 42 cases came out right. The app misread how your orders write prices and how many items a customer reported, and it dropped cases during an outage instead of finishing them later. Before you trust it with real refunds or credits, run it on a sample of your own records with the live review on. Then read the cases it calls wrong, and check the approval limit and the money rules in `mold/mold.vN.yaml` with the person who owns them. The records to check are `conversations/`, `gates/`, `releases/` and `deliveries/`.
