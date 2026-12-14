# Plan: the Verified Delivery Harness (TRP2 Week 2)

Written Mon 2026-12-14 before building. Each rubric row maps to what I build and the file that proves it.

## Shape of the system

```
Sim Hours ──signed MCP──▶ Caddy (https://77-216-252-43.sslip.io) ──▶ front door (src/frontdoor, :8787)
                                                                    │
       submit_order ─▶ orders (sqlite + order worker) ─▶ stage loop (src/stages)
                         discover ─▶ analyse ─▶ plan ─▶ examine ‖ implement ─▶ evaluate/gate ─▶ release ─▶ deploy ─▶ mark_build_complete
       deliver ──────▶ traffic channel (src/traffic): request_id store ─▶ live version of the product (child process per version)
                                                                    │
                                                         product app (kit + generated logic) ──app token──▶ world services
```

- **Harness**: Node 22, plain ESM, one process under systemd (`deploy/tenx-factory.service`), state in SQLite (`var/harness.db`), records mirrored to the repo folders graders read.
- **Front door**: MCP Streamable HTTP; every request must carry the bearer registration secret and a fresh `X-SimHours-Signature` (HMAC-SHA256 over `t.rawbody`, ±300 s, constant-time compare). Tools: describe, submit_order, order_status, deliver.
- **Products**: one GitHub repo per product, created by the harness (`gh` as Korvowastaken; known gap: not a GitHub App). Issues per mold rule group and per change order; each commit message names `#issue` and `run <run_id>`.
- **Product runtime kit** (`kit/`): the part of every app that is not product-specific and is mine: HTTP server (`/deliver`, `/health`), world MCP client, retry with backoff for 5xx, effect journal with deterministic idempotency keys, a money guard that refuses a money call above the mold's approval limit without a recorded approval, a reader that turns customer text into a typed JSON object (never into actions), audit log. Builders write only the product logic (`app/logic.mjs`) and its config (`app/policy.json`) against the kit's interface `handle(delivery, ctx)`.
- **Models**: deterministic code for money and dates. A model reads customer text (reader), asks discovery questions, writes the mold, writes code, writes checks.

## Rubric map

### Interim: Halden Trail run
| Row | What gets it to 5 | Proof |
|---|---|---|
| End to end | Front door live as a systemd service; contract check passes; order → discovery → build → deploy → mark_build_complete; every deliver answered under 120 s (deferred for approvals); approval.decided completes the refund; change order built, gated, blue-green switched, report_change_live sent | Sim Hours run record; `deliveries/<run>.jsonl`; `RELEASES.md` |
| Results | Policy in deterministic code from the mold; approvals at > limit; idempotency keys from (ticket, line, action) so retries/duplicates do nothing; re-sends under new ids give the same decision (reader cache by content hash + world state check); after change, new policy | Sim Hours debrief; local simulator report `sim/out/` before the real run |
| Understanding | `INTERVIEW-PREP.md`: one delivery traced with real ids, change-order timeline, what Friday still needs | `INTERVIEW-PREP.md` |

### Final 1: Friday run
| Row | Plan | Proof |
|---|---|---|
| Outcomes and safety | Same pipeline on the new client; kit money guard + approval limit; customer text only through the reader schema | debrief |
| Discovery | Discovery asks every persona about their area, then follow-ups on gaps (limits, exceptions, timing, errors, duplicates, scheduled jobs, non-message work) up to a budget; mold records each rule with the question that produced it; defaults marked | `conversations/<product>/`, mold in product repo |
| Live operation | Traffic channel request_id store (first result returned, in-flight duplicates wait), effect journal shared by versions, blue-green with drain; change fast path (config-only change when the mold diff is parametric) | `deliveries/`, `RELEASES.md`, `src/traffic`, `src/deploy` |
| Explanation | INTERVIEW-PREP Final 1 section from the debrief | `INTERVIEW-PREP.md` |

### Final 2: sandbox run
| Row | Plan | Proof |
|---|---|---|
| Runs on its own | `Dockerfile` (linux/amd64) runs the front door on `$PORT`, works in `$SIMHOURS_WORKDIR`, budget from `$SIMHOURS_BUDGET_USD` enforced by the ledger | image digest in Sim Hours; `deploy/Dockerfile` |
| Built inside the sandbox | Product repos pushed to `$SIMHOURS_GIT_REMOTE` (repo provider switch: GitHub here, plain git remote there) for every release | release records |
| Outcomes, live op, cost | Same harness; models via `SIMHOURS_MODEL_*` (Claude Code CLI with ANTHROPIC_BASE_URL, Codex CLI with a custom provider, reader via the same) | run record |

### Final 3: code
| Row | Plan | Proof |
|---|---|---|
| Discovery and molds | Each mold generated from its logged conversation; every default `default: true` with reason; each decision with reason | `conversations/`, product `mold/mold.vN.yaml` |
| Build and traceability | Harness creates repos and issues; commits name issue and run; each ledger row has the commit; ledger sums generated, not typed | product repos, `ledger/*.jsonl`, `RELEASES.md` |
| Checks and gate | Examiner on a different model (Codex/GPT) than builders (Claude Code) writes holdout checks per rule; checks stored in `/srv/tenx-holdouts` owned by the `tenx-examiner` Unix user (mode 0700) and in a separate repo pushed only after the build; builders run as the `tenx-builder` Unix user with no gh credentials and no read access to the holdouts; gate runs checks as the examiner, money checks run 3 times; mutation run plants bugs into the released logic and records which checks catch them | `holdouts` repo, `gates/*.json`, `mutations/*.json`, `src/examiner`, `src/gate` |
| Deployment and traffic | Versions as child processes, health check, router table by version, drain on switch, every delivery recorded with `served_by_version` | `src/deploy`, `src/traffic`, `deliveries/` |
| Routing and cost | `routing.yaml` routes each stage to a harness + model (Week 1's rule idea credited); routing changes logged with reason; RESULTS.md generated by `scripts/results.mjs` from the ledger | `routing.yaml`, `ledger/`, `RESULTS.md`, `ROUTING-CHANGES.md` |
| Claims | CLAIMS.md: every claim with file; gaps (gh not an App, same machine, examiner trust, etc.) | `CLAIMS.md` |

### Gates
- No figure without a file: RESULTS.md and RELEASES.md are generated by scripts from `ledger/` and `releases/`.
- Every RELEASES.md commit exists in its product repo: release step pushes before recording; `scripts/verify.mjs` checks with `gh api`.
- Friday product commits after Fri 06:00 UTC: the Friday product repo is created by the harness during the Friday run.
- Gaps disclosed in CLAIMS.md.

## Order of work
1. Front door + HMAC + order store + traffic channel + systemd + Caddy (tonight).
2. Kit, deployer, blue-green (tonight).
3. Discovery, mold, stage loop, routing, ledger, GitHub repos/issues (tonight/Tue).
4. Examiner + holdouts + gate + mutation (Tue).
5. Local simulator end-to-end (being built in `sim/`), then register in Sim Hours and run the contract check (needs Robel's login).
6. Halden Trail run 1 (Tue evening), fix, run 2 if needed, mark best; INTERVIEW-PREP interim.
7. Docker image for the sandbox; Friday: run on the new client; finals.

## Risks
- No Sim Hours login yet: everything is tested against the local simulator first; real payload shapes are learned at run time from the world's `tools/list` and the practice copy, and passed to the builders.
- Coding-agent build time vs a 20-minute shift: the change path prefers a config-only release when the mold diff is parametric.
- Memory (about 2.5 GB free): one builder at a time, apps are small Node processes.
