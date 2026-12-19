# Using Claude subscription tokens for the builder

A guide for an agent setting up or changing which Claude accounts the tenx-factory builder uses.

The builder is Claude Code (`claude -p`) running inside a sandbox. It signs in with a Claude **subscription** (Pro or Max) through a long-lived OAuth token, not an API key. Up to four accounts can be set up; when one hits its usage limit, the next one takes over.

## Rules

- Never print, log, commit or paste a token. Check that a variable is set with `grep -c '^NAME=' file`, never by showing its value.
- Tokens live only in `~/.secrets/*.env` (outside the repo). The repo's `.env` holds settings, not tokens.
- Only the account's owner can create its token (step 1). An agent cannot do it for them.

## 1. Create a token (the account owner does this)

On any machine with Claude Code, logged in to the account that will pay for builds:

```
claude setup-token
```

It opens a browser sign-in and then prints a token beginning with `sk-ant-oat01-`, valid for about a year. The owner passes it to the agent through a private channel: a secret prompt, or by writing it straight into the file in step 2. Never paste it in chat.

## 2. Store it

Each account has its own variable. `src/config.mjs` loads these files at startup: `.env`, `~/.secrets/tenx.env` and `~/.secrets/claude-account-3.env`.

| Variable | Account name in logs | Where it lives today |
|---|---|---|
| `CLAUDE_CODE_OAUTH_TOKEN` | `second` | `~/.secrets/tenx.env` |
| `CLAUDE_CODE_OAUTH_TOKEN_2` | `account-2` | not set |
| `CLAUDE_CODE_OAUTH_TOKEN_3` | `third` | `~/.secrets/claude-account-3.env` |
| `CLAUDE_CODE_OAUTH_TOKEN_4` | `account-4` | not set |

To add an account, append one line to a secrets file and lock it down:

```
echo 'CLAUDE_CODE_OAUTH_TOKEN_4=<token>' >> ~/.secrets/tenx.env   # the owner types this, or uses a secret prompt
chmod 600 ~/.secrets/tenx.env
```

For a new file under `~/.secrets/`, also add a `loadDotEnv(...)` line for it in `src/config.mjs`. A variable that is already set in the environment is never overwritten.

## 3. Choose the order

In the repo's `.env`:

```
TENX_BUILDER_ACCOUNT_FIRST=third              # this account goes first: second | account-2 | third | account-4
TENX_BUILDER_FALLBACK=anthropic/claude-haiku-5.5   # used only after every account is resting (paid, OpenRouter)
```

The others follow in table order. Model and effort per stage come from `routing.yaml` (`implement` and `change-code`, currently `claude-sonnet-5-5`).

## 4. Restart and check

```
sudo -n systemctl restart tenx-factory
curl -s localhost:8787/healthz
```

To test one token without running a build (no output except the answer):

```
set -a; . ~/.secrets/claude-account-3.env; set +a
env CLAUDE_CODE_OAUTH_TOKEN="$CLAUDE_CODE_OAUTH_TOKEN_3" ANTHROPIC_API_KEY= claude -p --model claude-sonnet-5-5 "say ok"
```

During a run, the ledger (`ledger/<product>.jsonl`, stages `implement` and `change-code`) shows `model: claude-sonnet-5-5` with `cost_usd: 0`. When an account hits its limit, `var/logs/harness.jsonl` shows `builder.account_rest`, with the account's name.

## How it works (for debugging)

- `src/claudeaccounts.mjs`: lists the accounts that have a token, puts `TENX_BUILDER_ACCOUNT_FIRST` first, and rests an account for an hour after a usage-limit error.
- `src/builder.mjs`, `runClaudeBuilder`: tries each account in turn. A usage-limit error moves on to the next account; any other error stops the build round. After all accounts, `TENX_BUILDER_FALLBACK` runs on OpenRouter.
- `runClaudeBuilderOnce` gives Claude Code only that account's `CLAUDE_CODE_OAUTH_TOKEN`. It clears `ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN` and `ANTHROPIC_BASE_URL`, so the build can't fall onto an API key or another login. It also blanks the harness's own secrets inside the sandbox.
- Other harness calls that use Claude (`claudeCall` in `src/llm.mjs`, the fallback when Codex or OpenRouter fail) use the same accounts in the same order.

## Checking an account's usage

A `setup-token` token can run models but cannot read usage: its scope lacks `user:profile`, and Anthropic's usage endpoint refuses it. To see the 5-hour and weekly figures, log in to that account on claude.ai and open Settings → Usage, or run `/usage` in an interactive Claude Code session logged in to it.
