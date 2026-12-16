// Harness configuration, read once from the environment.
// Nothing secret is ever written into the repo: secrets come from env or files under ~/.secrets.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function loadDotEnv(file) {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
  }
}
loadDotEnv(path.join(ROOT, '.env'));
loadDotEnv(path.join(os.homedir(), '.secrets', 'tenx.env'));
loadDotEnv(path.join(os.homedir(), '.secrets', 'claude-account-3.env'));

const env = process.env;
const sandbox = !!env.SIMHOURS_WORKDIR;

function readSecretFile(p) {
  try { return fs.readFileSync(p, 'utf8').trim() || null; } catch { return null; }
}

export const config = {
  sandbox,
  port: Number(env.PORT || 8787),
  host: env.HOST || (sandbox ? '0.0.0.0' : '127.0.0.1'),
  internalPort: Number(env.TENX_INTERNAL_PORT || 8788),
  home: path.resolve(env.TENX_HOME || env.SIMHOURS_WORKDIR || path.join(ROOT, 'var')),
  // Records graders read live in the harness repo (ledger/, deliveries/, conversations/ ...).
  recordsDir: path.resolve(env.TENX_RECORDS || (sandbox ? path.join(env.SIMHOURS_WORKDIR, 'records') : ROOT)),
  holdoutDir: env.TENX_HOLDOUT_DIR || (sandbox ? '/srv/tenx-holdouts' : '/srv/tenx-holdouts'),
  name: 'tenx-factory',
  version: env.TENX_VERSION || '0.1.0',
  repoUrl: env.TENX_REPO_URL || 'https://github.com/Korvowastaken/tenx-factory',
  ghOwner: env.TENX_GH_OWNER || 'Korvowastaken',
  gitRemote: env.SIMHOURS_GIT_REMOTE || null, // sandbox: push product repos here instead of GitHub
  // Public base address of the front door; the world posts its webhooks to <publicUrl>/hooks/<product_id>.
  // Not set in the sandbox image unless the run provides one (over relay, webhooks arrive another way).
  publicUrl: (env.TENX_PUBLIC_URL || (sandbox ? '' : 'https://77-216-252-43.sslip.io')).replace(/\/$/, '') || null,
  budgetUsd: Number(env.SIMHOURS_BUDGET_USD || env.TENX_BUDGET_USD || 25),
  signatureToleranceSec: Number(env.TENX_SIG_TOLERANCE || 300),
  appPortBase: Number(env.TENX_APP_PORT_BASE || 9100),
  // Registration secret(s): Sim Hours shows one at registration. Several may be active (rotation).
  registrationSecrets: () => {
    const list = [];
    for (const k of ['SIMHOURS_REGISTRATION_SECRET', 'SIMHOURS_SECRET', 'TENX_REGISTRATION_SECRET']) if (env[k]) list.push(env[k]);
    const f = readSecretFile(env.TENX_SECRET_FILE || path.join(os.homedir(), '.secrets', 'simhours-registration-secret'));
    if (f) list.push(...f.split('\n').map(s => s.trim()).filter(Boolean));
    return [...new Set(list)];
  },
  models: {
    openaiBaseUrl: env.SIMHOURS_MODEL_OPENAI_BASE_URL || null,
    anthropicBaseUrl: env.SIMHOURS_MODEL_ANTHROPIC_BASE_URL || null,
    apiKey: env.SIMHOURS_MODEL_API_KEY || null,
    openrouterKey: env.OPENROUTER_API_KEY || null,
  },
  gitAuthor: { name: env.TENX_GIT_NAME || 'Robel Yakob', email: env.TENX_GIT_EMAIL || '107710628+Korvowastaken@users.noreply.github.com' },
};

// In the sandbox image the harness runs as root and builders as another user: files the harness creates are private by default.
if (sandbox) process.umask(0o077);
fs.mkdirSync(config.home, { recursive: true });
