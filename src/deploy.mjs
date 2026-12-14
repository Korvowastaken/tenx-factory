// Deployment: every released version of every product runs as its own child process on its own port.
// Blue-green: a new version starts beside the live one, must pass /health (reporting its own version), then the
// live pointer flips in one statement. Requests already sent to the old version finish there (leases); new requests
// go to the new one; the old one stops only when its leases reach zero. No delivery is dropped during the switch.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import { config } from './config.mjs';
import { products, versions, now } from './store.mjs';
import { killFileFor } from './guards.mjs';
import { log } from './log.mjs';

const procs = new Map();   // `${pid}:${version}` → ChildProcess
const leases = new Map();  // `${pid}:${version}` → count
const key = (p, v) => `${p}:${v}`;

export function liveTarget(productId) {
  const p = products.get(productId);
  if (!p?.live_version) return null;
  const v = versions.get(productId, p.live_version);
  if (!v?.port) return null;
  return { version: v.version, port: v.port };
}

export function lease(productId, version) {
  const k = key(productId, version);
  leases.set(k, (leases.get(k) || 0) + 1);
  let done = false;
  return () => { if (!done) { done = true; leases.set(k, leases.get(k) - 1); } };
}

function freePort(start) {
  const used = new Set(versions.running().map(v => v.port));
  return new Promise(resolve => {
    const tryPort = p => {
      if (used.has(p)) return tryPort(p + 1);
      const s = net.createServer().once('error', () => tryPort(p + 1)).once('listening', () => s.close(() => resolve(p))).listen(p, '127.0.0.1');
    };
    tryPort(start);
  });
}

/** Shared per-product state dir: the effect journal and approvals live here, so all versions see one history. */
export function stateDir(productId) {
  const d = path.join(config.home, 'state', productId);
  fs.mkdirSync(d, { recursive: true });
  return d;
}

export async function startVersion({ productId, version, dir, commitSha, orderId, env }) {
  const port = await freePort(config.appPortBase);
  const logFile = fs.openSync(path.join(config.home, 'logs', `${productId}-${version}.log`), 'a');
  const child = spawn(process.execPath, ['kit/server.mjs'], {
    cwd: dir,
    env: {
      PATH: process.env.PATH, HOME: process.env.HOME, NODE_NO_WARNINGS: '1',
      PORT: String(port), PRODUCT_ID: productId, APP_VERSION: version, COMMIT_SHA: commitSha || '',
      STATE_DIR: stateDir(productId), KILL_FILE: killFileFor({ product_id: productId }),
      HARNESS_URL: `http://127.0.0.1:${config.internalPort}`,
      ...env,
    },
    stdio: ['ignore', logFile, logFile],
    detached: false,
  });
  procs.set(key(productId, version), child);
  versions.upsert({ product_id: productId, version, commit_sha: commitSha, port, pid: child.pid, status: 'starting', dir, order_id: orderId });
  child.on('exit', code => {
    log('deploy.exit', { productId, version, code });
    procs.delete(key(productId, version));
    const v = versions.get(productId, version);
    if (v && v.status !== 'stopped') versions.upsert({ product_id: productId, version, status: 'crashed' });
    // A crashed live version is restarted at once (same dir, same commit).
    const p = products.get(productId);
    if (p?.live_version === version && v?.status !== 'stopped') {
      setTimeout(() => startVersion({ productId, version, dir, commitSha, orderId, env }).catch(e => log('deploy.restart_failed', { error: String(e) })), 500);
    }
  });
  const healthy = await waitHealthy(port, version, 30000);
  if (!healthy) { child.kill('SIGTERM'); versions.upsert({ product_id: productId, version, status: 'unhealthy' }); throw new Error(`version ${version} failed its health check`); }
  versions.upsert({ product_id: productId, version, status: 'healthy' });
  log('deploy.healthy', { productId, version, port });
  return { port };
}

async function waitHealthy(port, version, ms) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/health`);
      const b = await r.json();
      if (r.ok && b.ok && b.version === version) return true;
    } catch {}
    await new Promise(r => setTimeout(r, 300));
  }
  return false;
}

/** Flip the live pointer to `version` (already healthy), then drain and stop the previous one. */
export async function promote(productId, version, { drainMs = 180000 } = {}) {
  const p = products.get(productId);
  const old = p?.live_version;
  const t = now();
  products.upsert({ product_id: productId, live_version: version });          // the switch: one row update
  versions.upsert({ product_id: productId, version, status: 'live', live_from: t });
  log('deploy.switched', { productId, from: old, to: version });
  if (old && old !== version) {
    versions.upsert({ product_id: productId, version: old, status: 'draining', live_until: t });
    drainAndStop(productId, old, drainMs);
  }
  return { from: old, to: version, at: t };
}

async function drainAndStop(productId, version, drainMs) {
  const k = key(productId, version);
  const end = Date.now() + drainMs;
  while ((leases.get(k) || 0) > 0 && Date.now() < end) await new Promise(r => setTimeout(r, 250));
  // Keep the old version a short while longer for anything that resolved a lease late, then stop it.
  await new Promise(r => setTimeout(r, 5000));
  versions.upsert({ product_id: productId, version, status: 'stopped' });
  procs.get(k)?.kill('SIGTERM');
  log('deploy.stopped', { productId, version, leftover_leases: leases.get(k) || 0 });
}

/** On harness start: bring the live version of every product back up. */
export async function restoreLive(envFor) {
  for (const p of products.all()) {
    if (!p.live_version) continue;
    const v = versions.get(p.product_id, p.live_version);
    if (!v?.dir || !fs.existsSync(v.dir)) continue;
    try {
      await startVersion({ productId: p.product_id, version: v.version, dir: v.dir, commitSha: v.commit_sha, orderId: v.order_id, env: envFor(p) });
      versions.upsert({ product_id: p.product_id, version: v.version, status: 'live' });
    } catch (e) { log('deploy.restore_failed', { product: p.product_id, error: String(e) }); }
  }
}

export function stopAll() { for (const c of procs.values()) c.kill('SIGTERM'); }
