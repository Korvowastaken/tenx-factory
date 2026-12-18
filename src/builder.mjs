// Running a coding agent (the builder) on a product workspace, inside a sandbox that hides the holdout checks.
// VPS: bubblewrap. The whole filesystem is read-only, the product workspace is writable, and tmpfs is laid over
//      the holdout store, the harness state dir, ~/.secrets, the repo .env, ~/.config/gh and ~/.t3.
//      The builder's own CLI state (~/.codex, or ~/.claude and ~/.claude.json) stays writable so it can sign in.
//      no-new-privs (always set by bwrap) stops sudo.
// Sandbox image: a separate `builder` Unix user that cannot read /srv/tenx-holdouts (mode 0700, tenx-examiner).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { config, ROOT } from './config.mjs';
import { runCodex, runClaude } from './llm.mjs';
import { gatewayFrom } from './llm.mjs';
import { openrouterAllowed, addOpenrouterSpend } from './guards.mjs';
import { usableAccounts, isUsageLimit, rest } from './claudeaccounts.mjs';
import { log } from './log.mjs';

const HOME = os.homedir();

export function sandboxWrap(workdir) {
  if (config.sandbox) {
    // In the image the harness runs as root; builders as `builder` (see deploy/Dockerfile).
    return { cmd: 'setpriv', args: ['--reuid=builder', '--regid=builder', '--init-groups', '--no-new-privs', '--', 'env', `HOME=/home/builder`] };
  }
  // ROOT (the harness repo: its code, .env and records) is hidden wherever it lives; on the VPS it was only
  // covered by ~/projects, and in WSL (~/tenx-factory) it was readable.
  const hide = [ROOT, config.holdoutDir, config.home, path.join(HOME, '.secrets'), path.join(HOME, '.config', 'gh'), path.join(HOME, '.t3'), path.join(HOME, 'projects')]
    .filter(p => fs.existsSync(p));
  const args = ['--ro-bind', '/', '/', '--dev', '/dev', '--proc', '/proc', '--tmpfs', '/tmp'];
  for (const h of hide) args.push('--tmpfs', h);
  for (const p of ['.codex', '.claude', '.claude.json'].map(n => path.join(HOME, n))) if (fs.existsSync(p)) args.push('--bind', p, p);
  // The workspace lives under the (hidden) harness state dir; bind it back in, writable.
  args.push('--bind', workdir, workdir);
  // The kit's node_modules (read-only) so the builder can run the app and its own tests.
  args.push('--ro-bind', path.join(ROOT, 'node_modules'), path.join(ROOT, 'node_modules'));
  args.push('--die-with-parent', '--new-session', '--chdir', workdir);
  return { cmd: 'bwrap', args };
}

/** Latest Codex rate-limit reading from its own session logs (percent used in the 5-hour and weekly windows). */
export function codexUsage() {
  try {
    const root = path.join(HOME, '.codex', 'sessions');
    const files = [];
    const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (p.endsWith('.jsonl')) files.push([fs.statSync(p).mtimeMs, p]); } };
    walk(root);
    files.sort((a, b) => b[0] - a[0]);
    for (const [, f] of files.slice(0, 5)) {
      const m = [...fs.readFileSync(f, 'utf8').matchAll(/"primary":\{"used_percent":([\d.]+)[^}]*?(?:"resets_at":(\d+))?\},"secondary":\{"used_percent":([\d.]+)[^}]*?(?:"resets_at":(\d+))?\}/g)].pop();
      // A reading is only as fresh as the last Codex call: a window whose reset time has passed counts as empty.
      const now = Date.now() / 1000;
      if (m) return { five_hour: m[2] && now > Number(m[2]) ? 0 : Number(m[1]), weekly: m[4] && now > Number(m[4]) ? 0 : Number(m[3]) };
    }
  } catch {}
  return null;
}
// Owner's cap: Codex usage must stay under 64% (applied to the five-hour and weekly windows). Builds stop at 62% to leave room for the run in progress.
const CODEX_WEEKLY_CAP = Number(process.env.TENX_CODEX_WEEKLY_CAP || 62);
// A builder attempt has used 5-10 points of the five-hour window, and the check happens only at the start,
// so a new Codex call starts only with at least 10 points of room under the owner's 64%.
const CODEX_5H_CAP = Number(process.env.TENX_CODEX_5H_CAP || 54);

/** Throws when Codex usage (five-hour or weekly window) is at the owner's cap. Not applied in the sandbox (gateway models). */
export function assertCodexCaps() {
  const u = config.sandbox ? null : codexUsage();
  if (u && u.five_hour >= CODEX_5H_CAP) throw new Error(`Codex 5-hour usage ${u.five_hour}% is at the owner's cap (${CODEX_5H_CAP}%); Codex not started`);
  if (u && u.weekly >= CODEX_WEEKLY_CAP) throw new Error(`Codex weekly usage ${u.weekly}% is at the owner's cap (${CODEX_WEEKLY_CAP}%); Codex not started`);
}

/** Run the builder (Claude Code for claude-* models, else Codex) on `workdir` with `prompt`. Returns { usage, lastMessage, duration_ms }. */
export async function runBuilder({ workdir, prompt, model, effort = 'medium', timeoutMs = 20 * 60000, gateway }) {
  // claude-* → Claude Code on its own sign-in; provider/model → Claude Code pointed at OpenRouter with that model.
  if ((String(model).startsWith('claude') || String(model).includes('/')) && !config.sandbox) return runClaudeBuilder({ workdir, prompt, model, effort, timeoutMs });
  const t0 = Date.now();
  assertCodexCaps();
  const args = ['exec', '--skip-git-repo-check', '-m', model, '-c', `model_reasoning_effort=${effort}`, '-c', 'mcp_servers={}',
    '--dangerously-bypass-approvals-and-sandbox', '--json', '-C', workdir];
  const gw = config.sandbox ? gatewayFrom(gateway) : null;
  if (gw?.openaiBaseUrl) {
    args.push('-c', 'model_provider=simhours', '-c', `model_providers.simhours={name="simhours",base_url="${gw.openaiBaseUrl}",env_key="SIMHOURS_MODEL_API_KEY",wire_api="chat"}`);
  }
  if (config.sandbox) {
    // The builder user owns only the product workspace; the harness state dir stays root-only.
    const { execFileSync } = await import('node:child_process');
    execFileSync('chown', ['-R', 'builder:builder', workdir]);
    for (const d of ['state', 'logs', 'kill']) { try { fs.chmodSync(path.join(config.home, d), 0o700); } catch {} }
    fs.chmodSync(config.home, 0o711);
  }
  let productId;
  try { productId = JSON.parse(fs.readFileSync(path.join(workdir, 'product.json'), 'utf8')).product_id; } catch {}
  const r = await runCodex(args, prompt, timeoutMs, { wrap: sandboxWrap(workdir), cwd: workdir,
    env: { HARNESS_URL: `http://127.0.0.1:${config.internalPort}`, ...(productId ? { PRODUCT_ID: productId } : {}) } });
  return { ...r, duration_ms: Date.now() - t0 };
}

/** Claude Code as the builder: full tools, no permission prompts, inside the same bubblewrap sandbox as Codex. */
// Each turn re-sends the whole conversation, so turns are what cost tokens: capped per session (owner's choice: 15,
// raised only if practice runs show sessions ending unfinished). Only the tools a builder needs are offered.
const MAX_TURNS = Number(process.env.TENX_MAX_TURNS || 15);
const BUILDER_TOOLS = 'Read,Edit,Write,Bash,Glob,Grep';
// When the builder account's subscription window is used up mid-build, the session moves to this model on OpenRouter.
const FALLBACK_MODEL = process.env.TENX_BUILDER_FALLBACK || 'anthropic/claude-haiku-5.5';

async function runClaudeBuilder({ workdir, prompt, model, effort, timeoutMs }) {
  if (model.includes('/')) return runClaudeBuilderOnce({ workdir, prompt, model, effort, timeoutMs });
  let last = null;
  // The builder starts on the owner's chosen account (Robel, 2026-12-16: the third account for the builder).
  for (const acct of usableAccounts(Date.now(), process.env.TENX_BUILDER_ACCOUNT_FIRST || null)) {
    try { return { ...(await runClaudeBuilderOnce({ workdir, prompt, model, effort, timeoutMs, token: acct.token })), account: acct.name }; }
    catch (e) {
      if (!isUsageLimit(e)) throw e;
      last = e; rest(acct.name, e);
      log('builder.account_rest', { account: acct.name, reason: String(e?.message || e).slice(0, 200) });
    }
  }
  if (!config.models.openrouterKey) throw last || new Error('no Claude account usable and no OpenRouter key');
  log('builder.fallback', { from: model, to: FALLBACK_MODEL, reason: String(last?.message || 'every Claude account is resting').slice(0, 200) });
  const r = await runClaudeBuilderOnce({ workdir, prompt, model: FALLBACK_MODEL, effort, timeoutMs });
  return { ...r, fallback_from: model, model: FALLBACK_MODEL };
}

async function runClaudeBuilderOnce({ workdir, prompt, model, effort, timeoutMs, token = null }) {
  const t0 = Date.now();
  let productId;
  try { productId = JSON.parse(fs.readFileSync(path.join(workdir, 'product.json'), 'utf8')).product_id; } catch {}
  const args = ['-p', '--output-format', 'stream-json', '--verbose', '--model', model, '--effort', effort,
    '--max-turns', String(MAX_TURNS), '--tools', BUILDER_TOOLS,
    '--dangerously-skip-permissions', '--strict-mcp-config', '--no-session-persistence'];
  // The builder gets its own credential and none of the harness's keys.
  const env = { HARNESS_URL: `http://127.0.0.1:${config.internalPort}`, ...(productId ? { PRODUCT_ID: productId } : {}),
    OPENROUTER_API_KEY: '', TENX_REGISTRATION_SECRET: '', SIMHOURS_REGISTRATION_SECRET: '' };
  const viaOpenRouter = model.includes('/');
  // Subscription path: only the builder account's token may sign Claude Code in (never an API key or another login).
  if (!viaOpenRouter) {
    const tok = token || process.env.CLAUDE_CODE_OAUTH_TOKEN;
    if (!tok) throw new Error('builder needs CLAUDE_CODE_OAUTH_TOKEN (the builder account, from claude setup-token)');
    Object.assign(env, { CLAUDE_CODE_OAUTH_TOKEN: tok, ANTHROPIC_API_KEY: null, ANTHROPIC_AUTH_TOKEN: null, ANTHROPIC_BASE_URL: null });
  }
  if (viaOpenRouter) {
    // Paid per token from the OpenRouter key, so the owner's daily cap applies before each builder session.
    if (!config.models.openrouterKey) throw new Error('builder model needs OpenRouter, but no OPENROUTER_API_KEY is set');
    if (!model.endsWith(':free') && !(await openrouterAllowed(0.5))) throw new Error('OpenRouter daily cap reached; builder not started');
    Object.assign(env, { ANTHROPIC_BASE_URL: 'https://openrouter.ai/api', ANTHROPIC_AUTH_TOKEN: config.models.openrouterKey, ANTHROPIC_API_KEY: '' });
  }
  const r = await runClaude(args, prompt, timeoutMs, { wrap: sandboxWrap(workdir), cwd: workdir, env });
  // Claude Code's own price estimate; the daily cap re-reads OpenRouter's real figure every 30 s.
  // Claude Code prices an unknown model at Anthropic rates; OpenRouter's free models cost nothing (2026-12-18: the ledger
  // showed $2.47 for a free run while OpenRouter's own daily usage did not move).
  const cost_usd = viaOpenRouter && !model.endsWith(':free') ? (r.api_cost_usd || 0) : 0;
  if (viaOpenRouter) addOpenrouterSpend(cost_usd);
  return { ...r, cost_usd, duration_ms: Date.now() - t0 };
}
