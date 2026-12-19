# tenx-factory: the Verified Delivery Harness

TRP2 Week 2 (10 Academy). A delivery harness that takes a client's request from a Sim Hours order to a running, checked app. Agents write the code, and the harness serves the app's live traffic and ships changes while it runs.

- Front door: `https://77-216-252-43.sslip.io/mcp` (Factory contract v1, HMAC-signed calls only)
- How it works: [DESIGN.md](DESIGN.md)
- What it did: [RESULTS.md](RESULTS.md), [RELEASES.md](RELEASES.md)
- What it claims and where it falls short: [CLAIMS.md](CLAIMS.md)
- Routing changes, with reasons and effects: [ROUTING-CHANGES.md](ROUTING-CHANGES.md)
- Judgement calls made with a second reviewer: [DECISIONS.md](DECISIONS.md)
- The plan against the rubric: [PLAN.md](PLAN.md)

## Records (written by the harness, not by hand)
| Folder | What |
|---|---|
| `ledger/` | Every stage run of every product: stage, harness, model, effort, tokens, billed cost, time, outcome, commit, issue |
| `conversations/` | Every discovery question and answer, per product and order (`.jsonl` and readable `.md`) |
| `deliveries/` | Every delivery served, per Sim Hours run: request id, version that served it, status, time, latency |
| `releases/` | Each release: version, commit, mold, gate result, the version it replaced, when it went live |
| `gates/`, `checks/`, `mutations/` | Gate verdicts per candidate; check ids, rules and the holdout file's hash (the checks themselves stay in the holdout store); planted-bug results |
| `orders/`, `changes/` | Orders as received; the mold diff of each change order |

`RESULTS.md` and `RELEASES.md` are generated from these by `node scripts/results.mjs`.

## Start it
Requires Node 22, git, bubblewrap, the Claude Code CLI (the builder, signed in to a separate builder account through `CLAUDE_CODE_OAUTH_TOKEN` in `~/.secrets/tenx.env`), the Codex CLI (logged in; discovery and the examiner), `gh` (logged in) and Caddy for TLS.

```bash
npm ci
scripts/set-secret.sh                   # paste the registration secret Sim Hours shows at registration
sudo cp deploy/Caddyfile /etc/caddy/Caddyfile && sudo systemctl reload caddy
sudo cp deploy/tenx-factory.service /etc/systemd/system/ && sudo systemctl enable --now tenx-factory
# one-time: the examiner's Unix user and the holdout store
sudo useradd --system --no-create-home tenx-examiner
sudo install -d -o tenx-examiner -m 700 /srv/tenx-holdouts
sudo install -d -o "$USER" -m 755 /srv/tenx-gate
```

Optional keys go in `.env` (git-ignored): `OPENROUTER_API_KEY` for the examiner and the reader. Kill switch: `touch var/kill/ALL` (or `var/kill/<run_id>`, `var/kill/<product_id>`).

Sandbox image (Final 2): `docker build --platform linux/amd64 -t tenx-factory .` The image serves the front door on `$PORT` and takes models only from `SIMHOURS_MODEL_*`. Product repos go to `SIMHOURS_GIT_REMOTE` and working files to `SIMHOURS_WORKDIR`. It holds no personal credentials.

## Try it offline
`sim/` is a local stand-in for Sim Hours: a Halden Trail world (MCP), a driver that plays the contract check and a full shift against the front door, and a scorer backed by a reference implementation of the policy.

```bash
node --test sim/
TENX_REGISTRATION_SECRET=s PORT=8790 TENX_HOME=var/test SIMHOURS_GIT_REMOTE="$PWD/var/test/remotes/{repo}.git" node src/main.mjs &
node sim/driver.mjs --frontdoor http://127.0.0.1:8790/mcp --secret s --contract
node sim/driver.mjs --frontdoor http://127.0.0.1:8790/mcp --secret s --speed 20
```

## Registered coding harnesses and models
From [`routing.yaml`](routing.yaml), which `describe` reports. Each change to it, with its reason and measured effect, is listed in [ROUTING-CHANGES.md](ROUTING-CHANGES.md).

| Harness | Used for | Model |
|---|---|---|
| Codex CLI (`codex exec`, one read-only call at a time) | discover (questions, mold), examine (holdout checks, appeals, live review) | `gpt-6.2-sol` (medium); if Codex refuses, `claude-sonnet-5-5` on the builder account, then `openai/gpt-6.2-sol` on OpenRouter |
| Claude Code CLI (`claude -p`, in bubblewrap, at most 15 turns a session) | analyse (only when the probe is thin), implement, change-code | `claude-sonnet-5-5` on the builder account (medium, high after a gate failure); `anthropic/claude-haiku-5.5` on OpenRouter if that account's window runs out |
| One model call (`src/llm.mjs`) | reader (runtime) | `anthropic/claude-haiku-5.5` (OpenRouter), or the order's gateway |
| Plain code | probe the systems, read the policy pages, evaluate (gate), change-params, deploy | none |

In the sandbox image the same stages use the Sim Hours gateway (`sandbox_overrides` in `routing.yaml`).

## What is mine and what is reused
- **Mine**: everything in `src/`, `kit/`, `sim/`, `scripts/` and `deploy/`, and the documents. The simulator in `sim/` was written by a coding agent I directed and checked; it is test scaffolding, not part of the harness.
- **Reused**:
  - [Model Context Protocol TypeScript SDK](https://github.com/modelcontextprotocol/typescript-sdk) (front door server, world client)
  - [zod](https://zod.dev) and [yaml](https://eemeli.org/yaml/)
  - [Claude Code](https://docs.anthropic.com/en/docs/claude-code) as the builder
  - [OpenAI Codex CLI](https://github.com/openai/codex) for discovery and the examiner
  - [bubblewrap](https://github.com/containers/bubblewrap) for the builder sandbox
  - [Caddy](https://caddyserver.com) for TLS
  - [sslip.io](https://sslip.io) for a DNS name
  - Node's built-in `node:sqlite`
- **From Week 1** ([routing-tenx](https://github.com/Korvowastaken/routing-tenx)): the routing rule "start on the cheaper setting, step up only on evidence". Here it shows up as the builder's effort escalating after a gate block (`routing.yaml` `escalate`, logged in `routing-changes.jsonl`). The Week 1 plugin itself is a Pi extension and is not loaded here, because Pi is not installed on this VPS and the builders run on Claude Code.
