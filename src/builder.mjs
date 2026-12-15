// Running a coding agent (the builder) on a product workspace, inside a sandbox that hides the holdout checks.
// VPS: bubblewrap. The whole filesystem is read-only, the product workspace is writable, and tmpfs is laid over
//      the holdout store, the harness state dir, ~/.secrets, the repo .env, ~/.config/gh, ~/.claude and ~/.t3.
//      no-new-privs (always set by bwrap) stops sudo.
// Sandbox image: a separate `builder` Unix user that cannot read /srv/tenx-holdouts (mode 0700, tenx-examiner).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { config, ROOT } from './config.mjs';
import { runCodex } from './llm.mjs';
import { gatewayFrom } from './llm.mjs';

const HOME = os.homedir();

export function sandboxWrap(workdir) {
  if (config.sandbox) {
    // In the image the harness runs as root; builders as `builder` (see deploy/Dockerfile).
    return { cmd: 'setpriv', args: ['--reuid=builder', '--regid=builder', '--init-groups', '--no-new-privs', '--', 'env', `HOME=/home/builder`] };
  }
  const hide = [config.holdoutDir, config.home, path.join(HOME, '.secrets'), path.join(HOME, '.config', 'gh'), path.join(HOME, '.claude'), path.join(HOME, '.t3'), path.join(HOME, 'projects')]
    .filter(p => fs.existsSync(p));
  const args = ['--ro-bind', '/', '/', '--dev', '/dev', '--proc', '/proc', '--tmpfs', '/tmp'];
  for (const h of hide) args.push('--tmpfs', h);
  if (fs.existsSync(path.join(ROOT, '.env'))) args.push('--ro-bind', '/dev/null', path.join(ROOT, '.env'));
  args.push('--bind', path.join(HOME, '.codex'), path.join(HOME, '.codex'));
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

/** Run Codex as the builder on `workdir` with `prompt`. Returns { usage, lastMessage, duration_ms }. */
export async function runBuilder({ workdir, prompt, model, effort = 'medium', timeoutMs = 20 * 60000, gateway }) {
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
