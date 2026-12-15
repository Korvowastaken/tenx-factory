# Claims

DRAFT. Figures are added only once the marked runs have produced the records that back them. Until then this file lists the claims about how the harness works, the files that back each one, and the known gaps.

## Claims and the files behind them

| # | Claim | Backed by |
|---|---|---|
| 1 | The front door implements Factory contract v1 and refuses calls without a valid bearer secret and a fresh HMAC signature. | `src/frontdoor/auth.mjs`, `src/frontdoor/server.mjs`, contract-mode output from `sim/driver.mjs --contract` |
| 2 | Discovery reads the client's written policy pages (read tools only), asks the client's people through `ask_person`, and writes a versioned mold that cites a source for every rule and marks defaults. | `src/discovery.mjs`, `src/documents.mjs`, `src/mold.mjs`, `conversations/<product>/`, product repo `mold/mold.vN.yaml` |
| 3 | Each product gets its own repository, created by the harness. Each commit the harness makes names its issue and run. | `src/repo.mjs`, `src/build.mjs` (`commitMsg`), `scripts/verify.mjs` |
| 4 | Every stage is routed by `routing.yaml` and written to the ledger with model, effort, tokens, cost, duration and outcome. | `routing.yaml`, `src/ledger.mjs`, `ledger/` |
| 5 | Holdout checks are written by a different model family from the builder's (examiner: Codex `gpt-6.2-sol`; builder: Claude Code `claude-sonnet-5-5`) and stored where builders cannot read them. | `src/examiner.mjs` (`storeHoldout`), `src/builder.mjs` (`sandboxWrap`), `checks/<product>.jsonl` (hashes only) |
| 6 | No version goes live unless it passes every non-retracted holdout check. A retracted check is replaced so that every rule stays covered. | `src/gate.mjs`, `src/build.mjs` (`gateLoop`), `gates/`, DECISIONS.md D4 |
| 7 | When a builder has seen the inputs of a failed check, fresh checks for the same rules must pass before release, and every disclosure is logged. | `src/gate.mjs`, `src/build.mjs`, `gates/<product>.disclosed.jsonl`, DECISIONS.md D6 |
| 8 | Deliveries are idempotent on `request_id`, and each response records `served_by_version`. | `src/traffic.mjs`, `deliveries/` |
| 9 | Blue-green change-over: the new version is health-checked before traffic moves, and the old one drains its in-flight deliveries before it stops. | `src/deploy.mjs` (`promote`, `lease`), `releases/releases.jsonl`, RELEASES.md |
| 10 | Money and dates are computed by deterministic code in integer cents and calendar days. A model only reads customer text into typed fields, and that text is treated as data. | `kit/money.mjs`, `kit/dates.mjs`, `kit/reader.mjs`, `src/internal.mjs` |
| 11 | Guiderails: payouts above the approval limit wait for an approval bound to the amount; a kill switch per run or product; a per-run budget; a daily OpenRouter cap; Codex usage caps. | `kit/runtime.mjs`, `src/guards.mjs`, `src/builder.mjs` (`assertCodexCaps`) |
| 12 | A world webhook (approval.decided, refund.settled) counts as received only once the live app has taken it; otherwise the harness answers 503 so the world sends it again. Webhooks signed with the secret of any of the product's orders are accepted. | `src/frontdoor/server.mjs` (`worldWebhook`), `src/frontdoor/auth.mjs` |

## Known gaps

- **GitHub identity.** Product repositories are created with a personal GitHub account (Korvowastaken) through the `gh` CLI, not a GitHub App with scoped permissions.
- **One machine for builders and examiner.** Builders and the examiner run on the same VPS. Holdouts are kept from builders by a separate Unix user (`tenx-examiner`, directory mode 700) and a bubblewrap sandbox around the builder, not by separate machines or accounts.
- **Checks written and judged by models.** A person reads no check before it gates a release. The examiner's appeal step (`gates/<product>.appeals.jsonl`) is itself a model.
- **Fixture shapes come from the probe.** The examiner shapes its fixtures on payload samples from the practice world (`docs/samples.json`). Plain code (`src/probe.mjs`) writes them; the builder agent writes them only when the probe covers under half the tools, and could then in principle skew them.
- **Policy pages untested locally.** The real Halden Trail world has a Policy pages system; the local simulator does not, so `src/documents.mjs` is covered by unit tests only.
- **Builders see the inputs of failed checks** (D6). Those checks stop being holdouts; fresh checks replace them, but the fresh ones are written from the same mold by the same examiner.
- **Subscription cost shows as $0** in the ledger. The builder (Claude Code, builder account) and Sol (Codex) run on subscriptions, so the marginal cost is not measured; tokens are recorded. Only the OpenRouter fallback and the reader are priced.
- **Simple mutation operators.** Mutation testing changes parameters by one unit, turns the approval limit off and flips comparisons. It does not cover deeper faults.
- **Reader non-determinism.** The reader model can read the same text differently on separate calls. Each reading is cached by a hash of the text and schema, so a repeat reads the same within a version, but not across a cold cache.
- **Mold ambiguity.** When the client's answers leave a rule open (for example, which date ends a return window), the builder and the examiner can read it differently, and the gate blocks until the appeal step settles it. Discovery now asks this question explicitly (commit `054c573`).
- **Sandbox Codex gateway untested.** The sandbox image's Codex configuration for the provided model gateway has not been tested against the real gateway yet.
- **Stray test repository.** An early contract test created the public repo `Korvowastaken/contract-check-co-app`. It is archived and labelled as a test; deleting it needs a token scope the harness does not hold.

## A note to a client

TODO once the marked runs exist: what was delivered, what the records show, and what the client would need to check before trusting it with real money.
