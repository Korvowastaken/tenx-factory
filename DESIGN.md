# Design

tenx-factory is a delivery harness. It takes a client's request from a Sim Hours order to a released, checked, running app. It serves that app's live traffic and ships changes while the app runs. People set the rules and the limits. Agents write the product code. Plain code does the money, the dates, the gate and the switch.

## Front door (`src/frontdoor/`)
An MCP server (Streamable HTTP, stateless) behind Caddy at `https://77-216-252-43.sslip.io/mcp`. Caddy gets a Let's Encrypt certificate for the sslip.io name of this VPS's fixed IPv4, so the URL stays the same across restarts. Both run as systemd services (`deploy/`).

Every request is checked before the MCP layer sees it (`auth.mjs`):
- the bearer token must equal a registration secret (constant-time compare);
- `X-SimHours-Signature` must carry `v1 = HMAC-SHA256(secret, "<t>.<raw body>")` over the exact bytes received;
- `t` must be within 300 s of now.

Before any secret is configured, only `describe` and the handshake are answered, so Sim Hours can check `describe` at registration. The front door has four tools:
- `describe`
- `submit_order`: stored, then answered at once and worked in the background; the same `order_id` is one order
- `order_status`
- `deliver`

## Discovery and the mold (`src/discovery.mjs`, `src/mold.mjs`)
The harness reads `view` (people, actions) and the world's tool list. A planner model then asks the people questions in rounds, at most 36 for a new product and 6 for a change. It walks a checklist of what requests rarely say: exact thresholds, day 0 or day 1, whether the limit itself needs approval, hand-offs, sign-off, errors and retries, duplicate events, scheduled work. Every question and answer goes to `conversations/<product>/<order>.jsonl` and `.md`.

A second call writes the mold (`mold/mold.vN.yaml` in the product repo):
- rules, each citing the question that produced it (`Q7 tomas`);
- parameters, so every number has a name;
- services, with the field that carries money;
- the approval setup, reply style, hand-offs;
- decisions with reasons;
- defaults the harness chose, marked `default: true` with a reason.

`app/policy.json` is compiled from the mold by code.

## Stages and routing (`src/build.mjs`, `routing.yaml`)
New product: repo → discover → mold → analyse → examine ‖ implement → evaluate (gate) → release → deploy → `mark_build_complete`.

| Stage | Routed to | Why |
|---|---|---|
| discover | Codex CLI, `gpt-6.2-sol`, medium | The client-facing step, and every later stage is built from it, so it gets a strong model. Runs on the Codex subscription, one read-only call at a time. Claude is kept for building. |
| analyse, implement, change-code | Claude Code (`claude -p`), `claude-sonnet-5-5`, medium; high after a gate block | Code quality decides outcomes here. It runs on a separate builder account, so the planner's Codex usage is untouched. Escalating only on evidence follows Week 1's router (`routing-tenx`). |
| examine | Codex CLI, `gpt-6.2-sol`, medium | A different model family from the builder, so the checks are a second opinion. DeepSeek V4.1 Flash wrote self-contradicting checks and was dropped (ROUTING-CHANGES.md row 3). |
| evaluate, change-params, deploy | Plain code | A verdict, a parameter compile and a switch need no model. |
| reader (runtime) | `anthropic/claude-haiku-5.5` (OpenRouter), or the order's gateway | One schema-checked extraction per customer message, used only when the plain-code extraction is unsure. Gemini Flash Lite timed out under load (row 4). |

When Codex refuses a call (usage cap or error), `src/llm.mjs` tries Claude Sonnet on the builder account first, then `openai/gpt-6.2-sol` on OpenRouter, because the OpenRouter cap is $3 a day. While Sonnet stands in, the examiner is the builder's family; CLAIMS.md lists this as a gap. When every builder account is resting, a builder session falls back to `anthropic/claude-haiku-5.5` on OpenRouter. Every edit to `routing.yaml` is listed in `ROUTING-CHANGES.md` with its reason and its measured effect.

The ledger (`ledger/<product>.jsonl`) records every stage run: product, stage, harness, model, effort, tokens, billed cost, time, outcome, commit, issue. Escalations are appended to `routing-changes.jsonl`.

## The app (`kit/` + generated `app/logic.mjs`)
Each product repo holds the harness's runtime kit and the builder's `app/logic.mjs`, which exports `handle(delivery, ctx)`. The kit is the only way the logic touches the world:
- `ctx.call` for reads, retried on 503s and timeouts;
- `ctx.effect` for changes. Each change is journaled under a stable business key (never the request_id) in a SQLite journal shared by all versions of the product. The world gets a deterministic `idempotency_key`, so a retry, a duplicate event or a re-sent request changes nothing twice.
- a money guard that refuses a payment above the approval limit unless an approval for at least that amount is recorded;
- `ctx.read`, the only path for customer text. It returns JSON matching a schema and never an action; the text is marked as data;
- integer-cent money and calendar-day date helpers.

## Where the checks live (`src/examiner.mjs`, `src/gate.mjs`)
The examiner writes black-box checks (scenario, fake-world fixtures, expected side effects) from the mold only. They go to `/srv/tenx-holdouts/<product>/checks.vN.json`, owned by the `tenx-examiner` Unix user, mode 0700.

Builders run in bubblewrap (`src/builder.mjs`). Inside it:
- the holdout store, the harness state, `~/.secrets`, the gh login and other projects are covered by empty tmpfs mounts;
- no-new-privs blocks sudo.

The builder sees only its workspace, the practice copy of the services (through a proxy that refuses `ask_person` and the release tools) and, after a block, the failed behaviours in rule terms, never the checks.

The gate copies the candidate to `/srv/tenx-gate` and runs the checks as `tenx-examiner`, money checks 3 times each. It releases when all pass and every mold rule has a check. The exception is release with gaps (`releasableWithGaps`). When no candidate passes everything, the best one ships if at most 2 checks fail and every failure is a missing action, with no money moved and no money tool called. A missed action costs one case; an empty endpoint costs every case. This path does not block on uncovered rules, which is a known gap (CLAIMS.md). After the second block, the examiner may retract a check it judges wrong, and must replace it so coverage holds. The public record is `gates/` and `checks/`: ids, rules, verdicts and the checks file's hash. After go-live, `mutationRun` plants bugs (parameter shifts, flipped comparisons, a removed limit) and records which checks caught them (`mutations/`).

## Deployment, traffic and change-over (`src/deploy.mjs`, `src/traffic.mjs`)
Each released commit is exported with `git archive` to `var/apps/<product>/<version>` and runs as its own process on its own port. `/health` must report that version before it counts as healthy.

`deliver` looks up the stored result by `request_id`:
- a repeat gets the first answer;
- a repeat that arrives while the first is still running waits on it;
- otherwise the request goes to the live version under a lease.

The answer is due by a soft deadline of `max(5 s, min(0.75 × deadline, deadline − 15 s))`. Work that runs past it is answered `deferred`, finishes in the background, and its real result replaces the stored one. If a read from the world failed and no effect was made, the answer is `deferred` too, never a guess (`kit/runtime.mjs` `deliver`). Every answer and its `served_by_version` go to `deliveries/<run>.jsonl`.

A change order runs a short discovery and writes mold vN+1. If only parameters changed, the change is compiled into `policy.json` with no model. Otherwise the builder patches the logic while the examiner updates the checks. Then the same gate. The new version starts beside the live one, passes `/health`, and the live pointer flips in one row update. Requests already leased to the old version finish there. The old version stops only when its leases reach zero, and both versions share one effect journal. `report_change_live` follows. If the gate blocks, the old version keeps serving.

## Live review after go-live (`src/livereview.mjs`, `runLiveFix` in `src/build.mjs`)
Before go-live the harness has only the practice world's records. Once a new product is live, the kit logs the field shape of the first real record each read returns (names and types only), along with each delivery's reads and outcome. Once there are 8 cases, or 3 cases after 15 minutes, the examiner reviews them against the mold. Cases lost to a platform outage are left out. A fix goes ahead only when at least 2 cases, or 25%, were handled wrong. The fix goes through the same gate as any build: a `x.y.1` version, then blue-green promote, recorded as a `live-fix` release. The real record shapes are also written into `docs/world.md`, so later change orders build against them. The order stays live throughout. `TENX_LIVE_FIX=0` turns this off.

## Guiderails
- **Test mode only.** No production credentials anywhere.
- **Per-run budget.** Ledger cost against `SIMHOURS_BUDGET_USD` or `TENX_BUDGET_USD`.
- **Kill switch.** A file: `var/kill/<run_id>`, `<product_id>` or `ALL`. It stops stage work, makes the traffic channel reject deliveries, and makes the kit refuse every side effect.
- **Approval limit.** The kit's money guard enforces it, in addition to the logic.
- **Customer text.** Read only through the schema-bound reader.
- **Owner caps.** OpenRouter at most $3 a day; builders stop at 62% weekly Codex usage.
