// The traffic channel: deliver → the product's live version.
// - request_id idempotency: the first result is stored and returned for every repeat; a repeat that arrives
//   while the first is still running waits for it instead of running twice.
// - Every answer records served_by_version.
// - Versions are leased per request, so a blue-green switch drains the old version only after its in-flight
//   requests finish (see deploy.mjs).
import { products, deliveries, orders, kvGet, kvSet } from './store.mjs';
import { liveTarget, lease } from './deploy.mjs';
import { appendJsonl, safeName } from './records.mjs';
import { isKilled } from './guards.mjs';
import { log } from './log.mjs';
import { resumeDelay } from './resume.mjs';

const inFlight = new Map(); // delivery key → Promise<result>
// Sim Hours does not tell the harness when a run closes. A live product with no delivery for TENX_QUIET_MIN minutes
// is logged once as traffic.quiet (a likely run end), so a watcher can check the run once instead of polling.
const quietMs = Number(process.env.TENX_QUIET_MIN || 4) * 60000;
const quietTimers = new Map(); // run_id → timer
function noteTraffic(runId, productId) {
  if (!runId) return;
  clearTimeout(quietTimers.get(runId));
  const since = new Date().toISOString();
  const t = setTimeout(() => { quietTimers.delete(runId); log('traffic.quiet', { run_id: runId, product_id: productId, since, minutes: quietMs / 60000 }); }, quietMs);
  t.unref?.();
  quietTimers.set(runId, t);
}
// Sim Hours reuses request ids across runs ("CK-1" in every contract check, 2026-12-16): a repeat is the same
// request id for the same product. Each run has its own product, so a new run's CK-1 is a new request.
const keyOf = (product_id, request_id) => (product_id ? `${product_id}/${request_id}` : String(request_id));

function stored(row) {
  return { request_id: row.request_id.includes('/') ? row.request_id.slice(row.request_id.indexOf('/') + 1) : row.request_id, status: row.status, served_by_version: row.served_by_version || '', summary: row.summary || '' };
}

/**
 * Cases a passing outage left unfinished: each is delivered to the live version again until it gets a real answer or the
 * delays run out, and the list is kept in the store so a restart picks it up. Larkspur runs 2 and 3 lost 15 and 22 of
 * their graded tickets this way: they were answered "deferred" and nobody ever came back to them.
 */
const RESUME_KEY = 'traffic.resume';
const resumeList = () => kvGet(RESUME_KEY, {}) || {};
function saveResume(key, item) { const l = resumeList(); if (item) l[key] = item; else delete l[key]; kvSet(RESUME_KEY, l); }
function scheduleResume(key, args, tries = 0) {
  const wait = resumeDelay(tries);
  if (wait == null) { saveResume(key, null); log('traffic.resume_gave_up', { request_id: args.request_id, tries }); return; }
  saveResume(key, { args, tries });
  setTimeout(() => resumeOne(key, args, tries).catch(e => log('traffic.resume_error', { request_id: args.request_id, error: String(e) })), wait).unref?.();
}
async function resumeOne(key, args, tries) {
  const product = products.get(args.product_id);
  if (!product || isKilled(product)) return saveResume(key, null);
  const target = liveTarget(args.product_id);
  if (!target) return scheduleResume(key, args, tries + 1);
  const release = lease(args.product_id, target.version);
  try {
    const r = await fetch(`http://127.0.0.1:${target.port}/deliver`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(args) });
    const body = await r.json().catch(() => ({}));
    if (!r.ok || !body.status || body.resumable) return scheduleResume(key, args, tries + 1);
    deliveries.finish(key, { request_id: args.request_id, status: body.status, served_by_version: target.version, summary: body.summary || '', latency_ms: 0 });
    saveResume(key, null);
    log('traffic.resumed', { request_id: args.request_id, status: body.status, tries: tries + 1, version: target.version });
  } catch { scheduleResume(key, args, tries + 1); } finally { release(); }
}
/** After a restart: carry on with every case still waiting. */
export function resumeDeliveries() { for (const [key, { args, tries }] of Object.entries(resumeList())) scheduleResume(key, args, tries); }

export async function deliver(args) {
  const { product_id, request_id, kind } = args;
  const key = keyOf(product_id, request_id);
  const prev = deliveries.get(key);
  if (prev && prev.status !== 'in_flight') { deliveries.bumpAttempts(key); log('traffic.repeat', { request_id }); return stored(prev); }
  if (inFlight.has(key)) { deliveries.bumpAttempts(key); log('traffic.repeat_inflight', { request_id }); return inFlight.get(key); }

  const p = handle(args).finally(() => inFlight.delete(key));
  inFlight.set(key, p);
  return p;
}

async function handle(args) {
  const { product_id, request_id, kind, virtual_now, payload } = args;
  const t0 = Date.now();
  const product = products.get(product_id);
  const key = keyOf(product_id, request_id);
  deliveries.insert({ request_id: key, product_id, run_id: product?.run_id, kind, virtual_now, payload });

  const finish = r => {
    const result = { request_id, status: r.status, served_by_version: r.served_by_version || '', summary: r.summary || '' };
    const latency_ms = Date.now() - t0;
    deliveries.finish(key, { ...result, latency_ms });
    appendJsonl(`deliveries/${safeName(product?.run_id || 'no-run')}.jsonl`, {
      request_id, product_id, kind, virtual_now, status: result.status, served_by_version: result.served_by_version,
      received_at: new Date(t0).toISOString(), answered_at: new Date().toISOString(), latency_ms, summary: result.summary,
    });
    log('traffic.answered', { request_id, kind, status: result.status, version: result.served_by_version, latency_ms });
    noteTraffic(product?.run_id, product_id);
    return result;
  };

  if (!product) return finish({ status: 'rejected', summary: `unknown product_id ${product_id}` });
  if (isKilled(product)) return finish({ status: 'rejected', served_by_version: product.live_version, summary: 'kill switch is on for this product; nothing was done' });

  const deadline = product.deadline_ms || 60000;
  const soft = Math.max(5000, Math.min(deadline * 0.75, deadline - 15000));
  for (let attempt = 0; attempt < 2; attempt++) {
    const target = liveTarget(product_id);
    if (!target) {
      // No live version yet (e.g. still building): wait a little for one, then reject.
      if (Date.now() - t0 < soft - 2000) { await new Promise(r => setTimeout(r, 2000)); attempt--; continue; }
      return finish({ status: 'rejected', summary: 'no live version of this product' });
    }
    const release = lease(product_id, target.version);
    try {
      const body = JSON.stringify({ product_id, request_id, kind, virtual_now, payload });
      const call = fetch(`http://127.0.0.1:${target.port}/deliver`, { method: 'POST', headers: { 'content-type': 'application/json' }, body })
        .then(async r => ({ ok: r.ok, code: r.status, body: await r.json().catch(() => ({})) }));
      const remaining = soft - (Date.now() - t0);
      const timer = new Promise(r => setTimeout(() => r({ timeout: true }), Math.max(1000, remaining)));
      const res = await Promise.race([call, timer]);
      if (res.timeout) {
        // The app keeps working; answer within the deadline as deferred. The lease is released when the call ends.
        // When it finishes, keep its real answer so a repeat delivery gets that, not "still processing".
        call.then(r => {
          if (r.ok && r.body?.status) {
            deliveries.finish(key, { request_id, status: r.body.status, served_by_version: target.version, summary: r.body.summary || '', latency_ms: Date.now() - t0 });
            log('traffic.background_done', { request_id, status: r.body.status, version: target.version });
            if (r.body.resumable) scheduleResume(key, { product_id, request_id, kind, virtual_now, payload });
          }
        }).finally(release).catch(() => {});
        return finish({ status: 'deferred', served_by_version: target.version, summary: 'accepted; still processing (will finish in the background)' });
      }
      release();
      if (res.ok && res.body?.resumable) scheduleResume(key, { product_id, request_id, kind, virtual_now, payload });
      if (res.ok && res.body?.status) return finish({ status: res.body.status, served_by_version: target.version, summary: res.body.summary });
      log('traffic.app_error', { request_id, version: target.version, code: res.code, body: res.body });
      if (attempt === 1) return finish({ status: 'deferred', served_by_version: target.version, summary: `app error (${res.code}); queued for a person` });
    } catch (e) {
      release();
      log('traffic.connect_error', { request_id, version: target.version, error: String(e) });
      if (attempt === 1) return finish({ status: 'deferred', served_by_version: target.version, summary: 'app unreachable; queued for a person' });
      await new Promise(r => setTimeout(r, 1000));
    }
  }
}
