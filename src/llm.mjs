// One model call, routed by model name to a backend:
//   - "gateway-*"            → the Sim Hours metered gateway (order.model_gateway or SIMHOURS_MODEL_* env)
//   - "provider/model" names → OpenRouter (VPS only; hard daily cap, see guards.mjs)
//   - claude-* names         → Claude Code CLI (subscription; billed $0 per call, tokens recorded)
//   - gpt-* names            → Codex CLI (subscription; billed $0 per call, tokens recorded)
// Every call is written to the ledger by the caller with the usage this returns.
import { usableAccounts, isUsageLimit, rest } from './claudeaccounts.mjs';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { config } from './config.mjs';
import { openrouterAllowed, addOpenrouterSpend } from './guards.mjs';
import { loadRouting, freeModels } from './describe.mjs';
import { log } from './log.mjs';

export class ModelUnavailable extends Error {}

/** Resolve gateway addresses: from the order's model_gateway if given, else from SIMHOURS_MODEL_* env. */
export function gatewayFrom(modelGateway) {
  const g = modelGateway || {};
  const pick = (...ks) => { for (const k of ks) { const v = k.split('.').reduce((o, p) => o?.[p], g); if (v) return v; } return null; };
  const gw = {
    openaiBaseUrl: pick('openai_base_url', 'openai.base_url', 'openai_url', 'addresses.openai', 'base_urls.openai') || config.models.openaiBaseUrl,
    anthropicBaseUrl: pick('anthropic_base_url', 'anthropic.base_url', 'anthropic_url', 'addresses.anthropic', 'base_urls.anthropic') || config.models.anthropicBaseUrl,
    apiKey: pick('api_key', 'key', 'token') || config.models.apiKey,
    models: pick('models') || null,
    budgetUsd: pick('budget_usd', 'budget') || null,
  };
  return gw.apiKey && (gw.openaiBaseUrl || gw.anthropicBaseUrl) ? gw : null;
}

function gatewayModel(gw, kind) {
  // kind: openai-default | openai-small | anthropic-default
  const list = Array.isArray(gw.models) ? gw.models.map(m => (typeof m === 'string' ? m : m.id || m.name)) : [];
  const env = process.env;
  if (kind === 'anthropic-default') return env.TENX_GATEWAY_ANTHROPIC_MODEL || list.find(m => /claude.*sonnet/i.test(m)) || list.find(m => /claude/i.test(m)) || 'claude-sonnet-5-5';
  if (kind === 'openai-small') return env.TENX_GATEWAY_SMALL_MODEL || list.find(m => /mini|nano|flash|haiku/i.test(m)) || 'gpt-5-mini';
  return env.TENX_GATEWAY_OPENAI_MODEL || list.find(m => /^gpt|^o\d/i.test(m)) || 'gpt-5';
}

/**
 * call({ model, system, user, schema?, maxTokens?, effort?, gateway?, timeoutMs? })
 * → { text, json, model, backend, usage: { input, cached, output }, cost_usd, duration_ms }
 */
export async function callModel(opts) {
  const t0 = Date.now();
  let r;
  const gw = gatewayFrom(opts.gateway);
  if (opts.model.startsWith('gateway-')) {
    if (!gw) throw new ModelUnavailable('no model gateway configured');
    const kind = opts.model.replace('gateway-', '');
    r = kind.startsWith('anthropic') && gw.anthropicBaseUrl
      ? await anthropicCall(gw.anthropicBaseUrl, gw.apiKey, gatewayModel(gw, kind), opts)
      : await openaiCall(gw.openaiBaseUrl, gw.apiKey, gatewayModel(gw, kind), opts, 'gateway');
  } else if (opts.model.includes('/')) {
    if (!config.models.openrouterKey) throw new ModelUnavailable('no OpenRouter key');
    if (freeModels() && (opts.model.endsWith(':free') || opts.model === 'openrouter/free')) return freeCall(opts, t0);
    if (!(await openrouterAllowed(0.02))) {
      if (usableAccounts().length) return subscriptionFallback(opts, t0, 'OpenRouter daily cap reached');
      throw new ModelUnavailable('OpenRouter daily cap reached');
    }
    try { r = await openaiCall('https://openrouter.ai/api/v1', config.models.openrouterKey, opts.model, opts, 'openrouter'); }
    catch (e) { if (!usableAccounts().length) throw e; return subscriptionFallback(opts, t0, e); }
    addOpenrouterSpend(r.cost_usd || 0);
  } else if (opts.model.startsWith('claude')) {
    r = await claudeCall(opts);
  } else {
    // Codex (subscription) first; if it refuses (owner's usage cap, limit, error), Claude on the builder's
    // subscription, then the same model on OpenRouter. Claude comes before OpenRouter because the OpenRouter cap is
    // $3 a day and one build with Sol there costs about $2 (practice-11, 2026-12-16, Codex weekly window near its cap).
    try { r = await codexCall(opts); }
    catch (e) {
      const sub = process.env.TENX_CODEX_FALLBACK_MODEL ?? 'claude-sonnet-5-5';
      if (sub && usableAccounts().length) {
        try {
          r = await claudeCall({ ...opts, model: sub, effort: opts.effort || 'medium' });
          log('codex.fallback', { model: opts.model, to: sub, reason: String(e?.message || e).slice(0, 200) });
          r.duration_ms = Date.now() - t0;
          if (opts.schema) r.json = r.json || parseJson(r.text);
          return r;
        } catch (e2) { log('codex.fallback_failed', { to: sub, reason: String(e2?.message || e2).slice(0, 200) }); }
      }
      if (!config.models.openrouterKey || !(await openrouterAllowed(0.5))) {
        // Over the OpenRouter cap (owner, 2026-12-18: keep a run under $2.75): Sonnet on the Claude subscription
        // answers instead of failing the stage.
        if (!sub && usableAccounts().length) {
          r = await claudeCall({ ...opts, model: 'claude-sonnet-5-5', effort: opts.effort || 'medium' });
          log('codex.fallback', { model: opts.model, to: 'claude-sonnet-5-5', reason: 'openrouter cap; ' + String(e?.message || e).slice(0, 160) });
          r.duration_ms = Date.now() - t0;
          if (opts.schema) r.json = r.json || parseJson(r.text);
          return r;
        }
        throw e;
      }
      log('codex.fallback', { model: opts.model, reason: String(e?.message || e).slice(0, 200) });
      try { r = await openaiCall('https://openrouter.ai/api/v1', config.models.openrouterKey, `openai/${opts.model}`, opts, 'openrouter'); }
      catch (e3) { if (!usableAccounts().length) throw e3; return subscriptionFallback(opts, t0, e3); }
      addOpenrouterSpend(r.cost_usd || 0);
    }
  }
  r.duration_ms = Date.now() - t0;
  if (opts.schema) r.json = r.json || parseJson(r.text);
  return r;
}

// OpenRouter refused (out of credits: 402, rate limit, outage; 2026-12-18 contract check: every examiner and reader call
// got 402): the same kind of model on the Claude subscription answers. Haiku-class models map to Haiku, the rest to Sonnet.
async function subscriptionFallback(opts, t0, why) {
  const to = /haiku|flash|mini|lite/i.test(opts.model) ? 'claude-haiku-5-5' : 'claude-sonnet-5-5';
  log('openrouter.fallback', { model: opts.model, to, reason: String(why?.message || why).slice(0, 200) });
  const r = await claudeCall({ ...opts, model: to, effort: opts.effort || (to === 'claude-haiku-5-5' ? 'low' : 'medium') });
  r.duration_ms = Date.now() - t0;
  if (opts.schema) r.json = r.json || parseJson(r.text);
  return r;
}

// Free profile: the model asked for, then the rest of routing.yaml's free chain, each retried after a pause on a
// rate limit or outage. Never a paid model or a subscription.
async function freeCall(opts, t0) {
  const chain = [opts.model, ...((loadRouting().free_profile?.chain) || []).filter(m => m !== opts.model)];
  let last;
  for (const model of chain) {
    for (let i = 0; i < 3; i++) {
      try {
        const r = await openaiCall('https://openrouter.ai/api/v1', config.models.openrouterKey, model, opts, 'openrouter');
        r.duration_ms = Date.now() - t0;
        if (opts.schema) r.json = r.json || parseJson(r.text);
        if (opts.schema && !r.json && i < 2) { last = new Error(`${model} answer did not parse`); continue; }
        if (model !== opts.model) log('free.fallback', { model: opts.model, to: model });
        return r;
      } catch (e) {
        last = e;
        if (!/\b(429|5\d\d)\b|rate|timeout|abort/i.test(String(e?.message || e))) break;
        await new Promise(res => setTimeout(res, [4000, 12000, 0][i]));
      }
    }
  }
  log('free.failed', { model: opts.model, reason: String(last?.message || last).slice(0, 200) });
  throw last;
}

export function parseJson(text) {
  if (text == null) return null;
  const s = String(text).trim();
  try { return JSON.parse(s); } catch {}
  const fence = s.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fence) { try { return JSON.parse(fence[1]); } catch {} }
  const a = s.indexOf('{'), b = s.lastIndexOf('}');
  if (a >= 0 && b > a) { try { return JSON.parse(s.slice(a, b + 1)); } catch {} }
  return null;
}

async function openaiCall(base, key, model, opts, backend) {
  const body = {
    model, max_tokens: opts.maxTokens || 4000, temperature: 0,
    messages: [...(opts.system ? [{ role: 'system', content: opts.system }] : []), { role: 'user', content: opts.user }],
  };
  if (opts.schema) body.response_format = { type: 'json_schema', json_schema: { name: 'out', strict: false, schema: opts.schema } };
  if (backend === 'openrouter') body.usage = { include: true };
  const res = await fetch(`${base.replace(/\/$/, '')}/chat/completions`, {
    method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
    body: JSON.stringify(body), signal: AbortSignal.timeout(opts.timeoutMs || 120000),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) {
    // Some gateways reject response_format: retry once without it.
    if (opts.schema && res.status === 400 && !opts._noFormat) return openaiCall(base, key, model, { ...opts, schema: null, _noFormat: true, user: opts.user + '\n\nAnswer with JSON only.' }, backend);
    throw new Error(`${backend} ${res.status}: ${JSON.stringify(j).slice(0, 300)}`);
  }
  const u = j.usage || {};
  return {
    text: j.choices?.[0]?.message?.content ?? '', model: j.model || model, backend,
    usage: { input: u.prompt_tokens || 0, cached: u.prompt_tokens_details?.cached_tokens || 0, output: u.completion_tokens || 0 },
    cost_usd: typeof u.cost === 'number' ? u.cost : null,
  };
}

async function anthropicCall(base, key, model, opts) {
  const body = {
    model, max_tokens: opts.maxTokens || 4000, temperature: 0,
    system: (opts.system || '') + (opts.schema ? `\n\nAnswer with one JSON object matching this JSON schema, nothing else:\n${JSON.stringify(opts.schema)}` : ''),
    messages: [{ role: 'user', content: opts.user }],
  };
  const res = await fetch(`${base.replace(/\/$/, '')}/v1/messages`, {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': key, authorization: `Bearer ${key}`, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify(body), signal: AbortSignal.timeout(opts.timeoutMs || 120000),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`gateway-anthropic ${res.status}: ${JSON.stringify(j).slice(0, 300)}`);
  const u = j.usage || {};
  return {
    text: (j.content || []).filter(c => c.type === 'text').map(c => c.text).join(''), model: j.model || model, backend: 'gateway',
    usage: { input: (u.input_tokens || 0) + (u.cache_read_input_tokens || 0), cached: u.cache_read_input_tokens || 0, output: u.output_tokens || 0 },
    cost_usd: null,
  };
}

/** `-c mcp_servers.<name>.enabled=false` for each MCP server in ~/.codex/config.toml: `mcp_servers={}` alone did not
 * turn them off, and their failed sign-ins came right before the 15-minute hang in Halden run 4. */
export function codexMcpOff() {
  try {
    const home = process.env.CODEX_HOME || path.join(os.homedir(), '.codex');
    const names = [...fs.readFileSync(path.join(home, 'config.toml'), 'utf8').matchAll(/^\[mcp_servers\.("?)([^\]"]+)\1\]/gm)].map(m => m[2]);
    return names.flatMap(n => ['-c', `mcp_servers.${n}.enabled=false`]);
  } catch { return []; }
}

/** A text-only Codex call (no tools needed): read-only sandbox, final message captured. */
async function codexCall(opts) {
  (await import('./builder.mjs')).assertCodexCaps();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tenx-codex-'));
  const out = path.join(dir, 'last.txt');
  const args = ['exec', '--skip-git-repo-check', '-m', opts.model, '-c', `model_reasoning_effort=${opts.effort || 'low'}`, '-c', 'mcp_servers={}', ...codexMcpOff(), '-c', 'approval_policy="never"',
    '--sandbox', 'read-only', '--json', '-C', dir, '--output-last-message', out];
  if (opts.schema) { fs.writeFileSync(path.join(dir, 'schema.json'), JSON.stringify(strictify(opts.schema))); args.push('--output-schema', path.join(dir, 'schema.json')); }
  const prompt = (opts.system ? opts.system + '\n\n' : '') + opts.user + (opts.schema ? '\n\nYour final message must be only the JSON object.' : '');
  const { usage } = await runCodex(args, prompt, opts.timeoutMs || 600000);
  const text = fs.existsSync(out) ? fs.readFileSync(out, 'utf8') : '';
  fs.rmSync(dir, { recursive: true, force: true });
  return { text, model: opts.model, backend: 'codex-cli', usage, cost_usd: 0 };
}

/** A text-only Claude Code call: no tools, no settings, no MCP servers, run from an empty directory. */
async function claudeCall(opts) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tenx-claude-'));
  const args = ['-p', '--output-format', 'json', '--model', opts.model, '--effort', opts.effort || 'low', '--tools', '',
    '--setting-sources', '', '--strict-mcp-config', '--no-session-persistence'];
  if (opts.system) args.push('--system-prompt', opts.system);
  if (opts.schema) args.push('--json-schema', JSON.stringify(opts.schema));
  try {
    const accts = usableAccounts(Date.now(), process.env.TENX_BUILDER_ACCOUNT_FIRST || null);
    if (!accts.length) throw new ModelUnavailable('no Claude account usable (none set, or all resting after a usage limit)');
    let last;
    for (const a of accts) {
      try {
        const r = await runClaude(args, opts.user, opts.timeoutMs || 600000, { cwd: dir, env: { CLAUDE_CODE_OAUTH_TOKEN: a.token, ANTHROPIC_API_KEY: null, ANTHROPIC_AUTH_TOKEN: null, ANTHROPIC_BASE_URL: null } });
        return { text: r.lastMessage, json: r.structured ?? null, model: opts.model, backend: 'claude-code', usage: r.usage, cost_usd: 0, account: a.name };
      } catch (e) { if (!isUsageLimit(e)) throw e; last = e; rest(a.name, e); log('claude.account_rest', { account: a.name }); }
    }
    throw last;
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

/**
 * Run `claude -p <args>` with the prompt on stdin. Reads the final `result` event of --output-format json or stream-json.
 * → { code, usage, lastMessage, structured, api_cost_usd }
 */
export function runClaude(args, prompt, timeoutMs, { wrap = null, cwd, env: extraEnv = {} } = {}) {
  return new Promise((resolve, reject) => {
    const cmd = wrap ? wrap.cmd : 'claude';
    const full = wrap ? [...wrap.args, 'claude', ...args] : args;
    // A null value removes the variable (e.g. so no API key or other endpoint can override the builder account's token).
    const env = { ...process.env, NO_COLOR: '1', ...extraEnv };
    for (const k of Object.keys(env)) if (env[k] === null) delete env[k];
    const child = spawn(cmd, full, { cwd, env, stdio: ['pipe', 'pipe', 'pipe'] });
    const usage = { input: 0, cached: 0, output: 0, reasoning: 0 };
    let result = null, buf = '', errTail = '';
    const take = line => {
      if (!line.trim().startsWith('{')) return;
      try { const e = JSON.parse(line); if (e.type === 'result') result = e; } catch {}
    };
    const timer = setTimeout(() => { child.kill('SIGTERM'); }, timeoutMs);
    child.stdout.on('data', d => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) { take(buf.slice(0, i)); buf = buf.slice(i + 1); }
    });
    child.stderr.on('data', d => { errTail = (errTail + d).slice(-2000); });
    child.on('error', e => { clearTimeout(timer); reject(e); });
    child.on('close', code => {
      clearTimeout(timer);
      take(buf);
      // Reaching the turn cap is not a failure: the files written so far stay, and the gate judges them.
      if (result?.subtype === 'error_max_turns') { log('claude.max_turns', { turns: result.num_turns }); result.is_error = false; result.result = result.result || `stopped at the turn cap (${result.num_turns} turns)`; }
      if (!result || result.is_error) {
        const why = result ? `${result.subtype}: ${String(result.result || '').slice(0, 300)}` : errTail.slice(-300);
        log('claude.failed', { code, err: why });
        return reject(new Error(`claude exited ${code}: ${why}`));
      }
      const u = result.usage || {};
      usage.input = (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0);
      usage.cached = u.cache_read_input_tokens || 0;
      usage.output = u.output_tokens || 0;
      usage.reasoning = u.output_tokens_details?.thinking_tokens || 0;
      resolve({ code, usage, lastMessage: result.result || '', structured: result.structured_output ?? null, api_cost_usd: result.total_cost_usd ?? null });
    });
    child.stdin.end(prompt);
  });
}

// Codex's --output-schema wants strict JSON schemas (additionalProperties false, every property required).
function strictify(s) {
  if (!s || typeof s !== 'object') return s;
  if (Array.isArray(s)) return s.map(strictify);
  const o = { ...s };
  if (o.type === 'object' && o.properties) {
    o.additionalProperties = false;
    o.required = Object.keys(o.properties);
    o.properties = Object.fromEntries(Object.entries(o.properties).map(([k, v]) => [k, strictify(v)]));
  }
  if (o.items) o.items = strictify(o.items);
  for (const k of ['anyOf', 'oneOf']) if (o[k]) o[k] = o[k].map(strictify);
  return o;
}

/** Run `codex <args>` with the prompt on stdin; parse --json events for usage. */
export function runCodex(args, prompt, timeoutMs, { wrap = null, cwd, env: extraEnv = {} } = {}) {
  return new Promise((resolve, reject) => {
    const cmd = wrap ? wrap.cmd : 'codex';
    const full = wrap ? [...wrap.args, 'codex', ...args, '-'] : [...args, '-'];
    const child = spawn(cmd, full, { cwd, env: { ...process.env, NO_COLOR: '1', ...extraEnv }, stdio: ['pipe', 'pipe', 'pipe'] });
    const usage = { input: 0, cached: 0, output: 0, reasoning: 0 };
    let lastMessage = '', buf = '', errTail = '';
    const timer = setTimeout(() => { child.kill('SIGTERM'); }, timeoutMs);
    // A Codex call that goes quiet is stuck (one hung 15 minutes in Halden run 4 and cost the change order): with no
    // event for TENX_CODEX_IDLE_S seconds it is stopped, so the caller's fallback starts at once.
    const idleMs = Number(process.env.TENX_CODEX_IDLE_S || 240) * 1000;
    let idle = setTimeout(() => { log('codex.idle_kill', { seconds: idleMs / 1000 }); child.kill('SIGTERM'); }, idleMs);
    const touch = () => { clearTimeout(idle); idle = setTimeout(() => { log('codex.idle_kill', { seconds: idleMs / 1000 }); child.kill('SIGTERM'); }, idleMs); };
    child.stdout.on('data', d => {
      buf += d; touch();
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i); buf = buf.slice(i + 1);
        if (!line.startsWith('{')) continue;
        try {
          const e = JSON.parse(line);
          if (e.type === 'turn.completed' && e.usage) {
            usage.input += e.usage.input_tokens || 0; usage.cached += e.usage.cached_input_tokens || 0;
            usage.output += e.usage.output_tokens || 0; usage.reasoning += e.usage.reasoning_output_tokens || 0;
          }
          if (e.type === 'item.completed' && e.item?.type === 'agent_message') lastMessage = e.item.text;
        } catch {}
      }
    });
    child.stderr.on('data', d => { errTail = (errTail + d).slice(-2000); });
    child.on('error', e => { clearTimeout(timer); clearTimeout(idle); reject(e); });
    child.on('close', code => {
      clearTimeout(timer); clearTimeout(idle);
      if (code !== 0 && !lastMessage) { log('codex.failed', { code, err: errTail.slice(-500) }); return reject(new Error(`codex exited ${code}: ${errTail.slice(-300)}`)); }
      resolve({ code, usage, lastMessage });
    });
    child.stdin.end(prompt);
  });
}
