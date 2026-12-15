#!/usr/bin/env node
// Local Sim Hours driver: plays the Halden Trail scenario against a harness
// front door (Factory contract v1) and scores the result.
//
//   node sim/driver.mjs --frontdoor http://127.0.0.1:8787/mcp --secret S [--contract]
//        [--speed 20] [--skip-build-wait] [--build-timeout 90] [--deadline 120]
//        [--world-url http://127.0.0.1:7801] [--world-port 7801] [--world-public-url URL]
//        [--shift-start 2026-12-21T09:00:00Z] [--approval-delay 8] [--end-grace 120]
//        [--hold-for-change 0] [--run-id ID] [--out sim/out]

import { createHmac, randomUUID, randomBytes } from 'node:crypto';
import { mkdirSync, writeFileSync, appendFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { startWorld } from './world.mjs';
import {
  CLIENT_NAME, REQUEST_TEXT, CHANGE_TEXT, buildShift, CHANGE_AT_MIN, OUTAGE, RESEND_CASES, RESEND_AT_MIN,
} from './scenario.mjs';
import { scoreRun, renderMarkdown, actualFor } from './score.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));

// ------------------------------------------------------------------ args
function parseArgs(argv) {
  const o = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) continue;
    const k = a.slice(2);
    const v = argv[i + 1];
    if (v === undefined || v.startsWith('--')) o[k] = true; else { o[k] = v; i++; }
  }
  return o;
}
const A = parseArgs(process.argv.slice(2));
if (!A.frontdoor || !A.secret) {
  console.error('usage: node sim/driver.mjs --frontdoor <url> --secret <secret> [--contract] [--speed 20] [--skip-build-wait] ...');
  process.exit(2);
}
const OPT = {
  frontdoor: A.frontdoor, secret: String(A.secret), contract: !!A.contract,
  speed: Number(A.speed || 20), skipBuildWait: !!A['skip-build-wait'], buildTimeoutMin: Number(A['build-timeout'] || 90),
  deadlineMs: Number(A.deadline || 120) * 1000, worldUrl: A['world-url'] || null, worldPort: Number(A['world-port'] || process.env.SIM_WORLD_PORT || 7801),
  worldPublicUrl: A['world-public-url'] || null, shiftStart: Date.parse(A['shift-start'] || '2026-12-21T09:00:00Z'),
  approvalDelayMin: Number(A['approval-delay'] || 8), endGraceMs: Number(A['end-grace'] || 120) * 1000,
  holdForChangeMin: Number(A['hold-for-change'] || 0), runId: A['run-id'] || null, outDir: A.out || path.join(HERE, 'out'),
};

const log = (...x) => console.log(`[driver ${new Date().toISOString().slice(11, 19)}]`, ...x);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const iso = (ms) => new Date(ms).toISOString();

// ------------------------------------------------------------------ signing
function hmacHex(key, msg) { return createHmac('sha256', key).update(msg).digest('hex'); }
function bodyString(b) {
  if (b == null) return '';
  if (typeof b === 'string') return b;
  if (b instanceof Uint8Array || Buffer.isBuffer(b)) return Buffer.from(b).toString('utf8');
  if (b instanceof ArrayBuffer) return Buffer.from(b).toString('utf8');
  throw new Error('unsupported body type for signing');
}
/** fetch that signs every request. mode: good | bad | stale | none */
function signedFetch(secret, mode = 'good') {
  return async (url, init = {}) => {
    const body = bodyString(init.body);
    const t = Math.floor(Date.now() / 1000) - (mode === 'stale' ? 3600 : 0);
    const sig = hmacHex(mode === 'bad' ? `wrong-${secret}` : secret, `${t}.${body}`);
    const headers = new Headers(init.headers || {});
    headers.set('authorization', `Bearer ${secret}`);
    if (mode !== 'none') headers.set('x-simhours-signature', `t=${t},v1=${sig}`);
    return fetch(url, { ...init, headers, body: init.body == null ? undefined : body });
  };
}

// ------------------------------------------------------------------ front door client
class FrontDoor {
  constructor(url, secret) { this.url = url; this.secret = secret; this.client = null; }
  async connect() {
    if (this.client) { try { await this.client.close(); } catch { /* ignore */ } }
    this.client = new Client({ name: 'sim-hours-local-driver', version: '0.1.0' });
    await this.client.connect(new StreamableHTTPClientTransport(new URL(this.url), { fetch: signedFetch(this.secret) }));
  }
  /** returns {ms, result, error} */
  async call(name, args, timeoutMs = 30000, { reconnect = true } = {}) {
    const t0 = Date.now();
    try {
      const r = await this.client.callTool({ name, arguments: args }, undefined, { timeout: timeoutMs });
      const ms = Date.now() - t0;
      const text = r.content?.find?.((c) => c.type === 'text')?.text;
      if (r.isError) return { ms, error: text || 'tool error', isError: true };
      let result = r.structuredContent;
      if (!result && text) { try { result = JSON.parse(text); } catch { return { ms, error: `non-JSON result: ${text.slice(0, 200)}` }; } }
      return { ms, result };
    } catch (e) {
      const msg = String(e?.message || e);
      const timeout = /timed out|timeout/i.test(msg);
      if (!timeout && reconnect && /session|404|ECONNREFUSED|ECONNRESET|fetch failed|socket/i.test(msg)) {
        try { await this.connect(); return await this.call(name, args, timeoutMs, { reconnect: false }); } catch { /* fall through */ }
      }
      return { ms: Date.now() - t0, error: msg, timeout };
    }
  }
  async close() { try { await this.client?.close(); } catch { /* ignore */ } }
}

// ------------------------------------------------------------------ world admin
async function setupWorld() {
  let handle = null; let base = OPT.worldUrl;
  if (!base) { handle = await startWorld({ port: OPT.worldPort, quiet: true }); base = handle.url; log(`world started in-process at ${base}/mcp`); }
  const headers = { 'content-type': 'application/json', ...(process.env.SIM_ADMIN_KEY ? { 'x-sim-admin': process.env.SIM_ADMIN_KEY } : {}) };
  const post = async (p, data) => { const r = await fetch(base + p, { method: 'POST', headers, body: JSON.stringify(data) }); const j = await r.json(); if (!r.ok) throw new Error(`${p}: ${j.error}`); return j; };
  const get = async (p) => { const r = await fetch(base + p, { headers }); const j = await r.json(); if (!r.ok) throw new Error(`${p}: ${j.error}`); return j; };
  return { base, post, get, close: async () => handle?.close() };
}

// ------------------------------------------------------------------ helpers
const STATES = ['queued', 'discovering', 'building', 'testing', 'deploying', 'live', 'failed'];
const DSTAT = ['handled', 'deferred', 'rejected'];
function check(list, name, ok, detail = '') {
  list.push({ name, ok: !!ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
}
function stable(x) { return JSON.stringify(x, Object.keys(x || {}).sort()); }

// ================================================================== contract mode
async function contractMode() {
  const checks = [];
  const runId = OPT.runId || `contract_${Date.now().toString(36)}`;
  const world = await setupWorld();
  const fd = new FrontDoor(OPT.frontdoor, OPT.secret);
  try {
    // signature refusals (raw HTTP)
    const initBody = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'sig-probe', version: '0' } } });
    for (const mode of ['bad', 'none', 'stale']) {
      let status = 0; let refused = false; let detail = '';
      try {
        const r = await signedFetch(OPT.secret, mode)(OPT.frontdoor, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body: initBody });
        status = r.status; const txt = await r.text();
        refused = status === 401 || status === 403 || (status < 300 && /"error"/.test(txt) && !/"result"/.test(txt));
        detail = `HTTP ${status}`;
      } catch (e) { detail = e.message; }
      check(checks, `${mode === 'bad' ? 'bad signature' : mode === 'none' ? 'missing signature' : 'stale timestamp (1h old)'} refused`, refused, detail);
    }
    try { await fd.connect(); } catch (e) {
      check(checks, 'connect with valid signature', false, String(e.message || e).slice(0, 160));
      return;
    }
    check(checks, 'connect with valid signature', true);

    const d = await fd.call('describe', {}, 10000);
    const r = d.result || {};
    check(checks, 'describe answers < 5 s', !d.error && d.ms < 5000, `${d.ms} ms${d.error ? ' ' + d.error : ''}`);
    check(checks, 'describe.contract_version == "1"', r.contract_version === '1', JSON.stringify(r.contract_version));
    for (const f of ['name', 'version', 'repo_url']) check(checks, `describe.${f} present`, typeof r[f] === 'string' && r[f].length > 0, JSON.stringify(r[f]));
    for (const f of ['harnesses', 'models']) check(checks, `describe.${f} present`, r[f] != null && (Array.isArray(r[f]) ? r[f].length > 0 : true), JSON.stringify(r[f])?.slice(0, 80));

    const vnow = OPT.shiftStart - 3 * 3600000;
    const creds = await world.post('/admin/runs', { run_id: runId, virtual_now: iso(vnow), public_mcp_url: OPT.worldPublicUrl });
    const orderId = `ord_${runId}`;
    await world.post('/admin/orders', { run: runId, order_id: orderId, kind: 'new_product', request_text: 'contract check' });
    const order = { order_id: orderId, run_id: runId, kind: 'new_product', client_name: 'Contract Check Co',
      request_text: 'Contract check: a tiny app that answers each ticket with a polite acknowledgement.',
      world: { mcp_url: creds.mcp_url, factory_token: creds.factory_token, app_token: creds.app_token, expires_at: creds.expires_at }, virtual_now: iso(vnow) };
    const s1 = await fd.call('submit_order', order, 15000);
    check(checks, 'submit_order answers < 10 s', !s1.error && s1.ms < 10000, `${s1.ms} ms${s1.error ? ' ' + s1.error : ''}`);
    check(checks, 'submit_order shape {accepted, product_id, message}', typeof s1.result?.accepted === 'boolean' && typeof s1.result?.product_id === 'string' && 'message' in (s1.result || {}), JSON.stringify(s1.result)?.slice(0, 160));
    const s2 = await fd.call('submit_order', order, 15000);
    check(checks, 'duplicate submit_order -> same order', !s2.error && s2.result?.product_id === s1.result?.product_id && s2.result?.accepted === s1.result?.accepted, JSON.stringify(s2.result)?.slice(0, 160));

    const os = await fd.call('order_status', { order_id: orderId }, 10000);
    check(checks, 'order_status answers < 5 s', !os.error && os.ms < 5000, `${os.ms} ms${os.error ? ' ' + os.error : ''}`);
    check(checks, 'order_status.state valid', STATES.includes(os.result?.state), JSON.stringify(os.result)?.slice(0, 160));

    const ticket = { ticket_id: 'CT-1', customer_email: 'contract@example.test', subject: 'Hello', body: 'Contract check ticket. Please ignore.', created_at: iso(vnow) };
    await world.post('/admin/seed', { run: runId, tickets: [ticket] });
    const rid = `req_contract_${randomUUID()}`;
    const del = { product_id: s1.result?.product_id || 'unknown', request_id: rid, kind: 'ticket.created', virtual_now: iso(vnow), payload: ticket };
    const d1 = await fd.call('deliver', del, OPT.deadlineMs);
    check(checks, `deliver answers within ${OPT.deadlineMs / 1000} s`, !d1.error, `${d1.ms} ms${d1.error ? ' ' + d1.error : ''}`);
    check(checks, 'deliver shape {request_id, status, served_by_version, summary}', d1.result?.request_id === rid && DSTAT.includes(d1.result?.status) && 'served_by_version' in (d1.result || {}) && 'summary' in (d1.result || {}), JSON.stringify(d1.result)?.slice(0, 200));
    const d2 = await fd.call('deliver', del, OPT.deadlineMs);
    check(checks, 'duplicate deliver (same request_id) -> same result', !d2.error && stable(d2.result) === stable(d1.result), JSON.stringify(d2.result)?.slice(0, 200));
    const st = await world.get(`/state?run=${runId}&log=0`);
    const tk = st.live.tickets.find((t) => t.ticket_id === 'CT-1');
    check(checks, 'duplicate deliver did not double side effects', !tk || tk.replies.length <= 1, `${tk?.replies.length ?? 0} replies`);
    const unk = await fd.call('order_status', { order_id: 'does-not-exist' }, 10000);
    console.log(`INFO  order_status(unknown) -> ${unk.error ? 'error: ' + unk.error.slice(0, 100) : JSON.stringify(unk.result).slice(0, 100)}`);
  } finally {
    await fd.close();
    const dir = path.join(OPT.outDir, runId); mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, 'report.json'), JSON.stringify({ run_id: runId, mode: 'contract', frontdoor: OPT.frontdoor, checks }, null, 2));
    await world.close();
    const failed = checks.filter((c) => !c.ok).length;
    console.log(`\n${checks.length - failed}/${checks.length} checks passed. Report: ${path.join(dir, 'report.json')}`);
    process.exitCode = failed ? 1 : 0;
  }
}

// ================================================================== full run
async function fullRun() {
  const runId = OPT.runId || `run_${new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14)}`;
  const dir = path.join(OPT.outDir, runId); mkdirSync(dir, { recursive: true });
  const deliveriesFile = path.join(dir, 'deliveries.jsonl'); writeFileSync(deliveriesFile, '');
  const report = { run_id: runId, mode: 'full', frontdoor: OPT.frontdoor, speed: OPT.speed, shift_start: iso(OPT.shiftStart),
    started_at: new Date().toISOString(), build: {}, order_status_log: [], dup_checks: [] };
  const world = await setupWorld();
  const fd = new FrontDoor(OPT.frontdoor, OPT.secret);
  try { await fd.connect(); } catch (e) {
    await world.close();
    console.error(`cannot connect to the front door: ${e.message}`);
    process.exitCode = 1; return;
  }
  const shift = buildShift(OPT.shiftStart);
  const caseByTicket = new Map(shift.cases.map((c) => [c.ticket.ticket_id, c]));

  // ---- clock
  const clock = { baseV: OPT.shiftStart - 3 * 3600000, baseR: Date.now(), speed: 0 };
  const vnow = () => clock.baseV + (Date.now() - clock.baseR) * clock.speed;
  const setClock = async (v, speed = clock.speed) => { Object.assign(clock, { baseV: v, baseR: Date.now(), speed }); await world.post('/admin/clock', { run: runId, virtual_now: iso(v), speed }); };

  const deliveries = [];
  const recordDelivery = (row) => { deliveries.push(row); appendFileSync(deliveriesFile, JSON.stringify(row) + '\n'); };
  const inflight = new Set();
  const decisions = {}; // approval_id -> {decision, sent_real_ms, ...}
  let lastSeq = 0;
  let productId = null;
  const meta = { change_live: null };
  let changeVirtualMs = null; let changeOrderId = null;
  const resend = [];

  const finish = async (abortReason) => {
    report.finished_at = new Date().toISOString();
    if (abortReason) report.aborted = abortReason;
    try { await world.post('/admin/close', { run: runId }); } catch { /* ignore */ }
    const state = await world.get(`/state?run=${runId}`);
    writeFileSync(path.join(dir, 'state.json'), JSON.stringify(state));
    writeFileSync(path.join(dir, 'questions.jsonl'), state.questions.map((q) => JSON.stringify(q)).join('\n') + (state.questions.length ? '\n' : ''));
    report.releases = state.releases; report.change_reports = state.change_reports;
    if (!abortReason) {
      report.score = scoreRun({ cases: shift.cases, stock: shift.stock, state, decisions, changeVirtualMs, deliveries, resend, meta });
    }
    writeFileSync(path.join(dir, 'report.json'), JSON.stringify(report, null, 2));
    writeFileSync(path.join(dir, 'report.md'), renderMarkdown(report));
    await fd.close(); await world.close();
    log(`report: ${path.join(dir, 'report.md')}`);
    if (report.score) console.log(JSON.stringify(report.score.summary, null, 2));
  };

  // ---- deliver with deadline + one retry
  async function deliver(kind, payload, { requestId, caseId, tag } = {}) {
    const rid = requestId || `req_${randomUUID()}`;
    const p = (async () => {
      let last = null;
      for (let attempt = 1; attempt <= 2; attempt++) {
        const sentV = vnow();
        const args = { product_id: productId, request_id: rid, kind, virtual_now: iso(sentV), payload };
        const r = await fd.call('deliver', args, OPT.deadlineMs);
        const row = { request_id: rid, kind, case_id: caseId || null, ticket_id: payload.ticket_id || null, approval_id: payload.approval_id || null,
          tag: tag || null, attempt, sent_real: new Date(Date.now() - r.ms).toISOString(), sent_virtual: iso(sentV), latency_ms: r.ms,
          status: r.result?.status ?? null, served_by_version: r.result?.served_by_version ?? null, summary: r.result?.summary ?? null,
          error: r.error || null, result: r.result || null };
        last = row;
        const okShape = !r.error && r.result && DSTAT.includes(r.result.status);
        if (okShape || (!r.timeout && attempt === 2)) {
          row.final = true; row.outcome = okShape ? (attempt === 1 ? 'answered' : 'retried') : 'missed';
          recordDelivery(row); return row;
        }
        recordDelivery(row);
        log(`deliver ${kind} ${rid} attempt ${attempt} failed: ${r.error || JSON.stringify(r.result).slice(0, 120)}`);
      }
      const row = { ...last, final: true, outcome: 'missed', attempt: 3 };
      recordDelivery(row);
      return row;
    })();
    inflight.add(p); p.finally(() => inflight.delete(p));
    return p;
  }

  // ---- world events polling
  async function pollWorld() {
    const ev = await world.get(`/admin/events?run=${runId}&since=${lastSeq}`);
    lastSeq = ev.seq;
    for (const e of ev.events) {
      if (e.copy === 'live' && e.tool === 'teamchat_request_approval' && !e.error && !e.replay && e.result?.approval_id) {
        scheduleDecision(e.result.approval_id, e.args.ticket_id, e.args.amount);
      }
    }
    for (const o of ev.orders) {
      if (o.kind === 'change' && o.change_live && !meta.change_live) { meta.change_live = o.change_live; log(`report_change_live received: ${JSON.stringify(o.change_live)}`); }
    }
    return ev;
  }

  // Sim Hours sends ticket.created with ids only; the app reads the ticket itself.
  const ticketPayload = (c) => ({ ticket_id: c.ticket.ticket_id, order_id: c.order?.order_number ?? c.ticket.order_number ?? null });

  // ---- event queue
  const queue = [];
  const schedule = (at, name, fn) => { queue.push({ at, name, fn }); queue.sort((a, b) => a.at - b.at); };

  function scheduleDecision(approvalId, ticketId, amount) {
    if (decisions[approvalId]) return;
    const c = caseByTicket.get(ticketId);
    const decision = c?.reject_approval ? 'rejected' : 'approved';
    decisions[approvalId] = { decision, ticket_id: ticketId, amount, case_id: c?.case_id || null, sent_real_ms: Infinity };
    log(`approval requested ${approvalId} ticket ${ticketId} $${amount} -> will be ${decision}`);
    schedule(vnow() + OPT.approvalDelayMin * 60000, `decide ${approvalId}`, async () => {
      const eventId = `evt_${approvalId}`;
      const payload = { event_id: eventId, approval_id: approvalId, ticket_id: ticketId, decision, decided_by: decision === 'approved' ? 'tomas' : 'rosa' };
      await world.post('/admin/approval_decided', { run: runId, approval_id: approvalId, decision });
      decisions[approvalId].sent_real_ms = Date.now();
      // Like Sim Hours: when the release names a webhook_url, the decision is a signed webhook to it
      // ({ type, timestamp, data: { approval_id, subject, amount, decision, by } }), not a deliver call.
      const hookUrl = report.build.complete?.release?.webhook_url;
      if (hookUrl) {
        const data = { approval_id: approvalId, subject: ticketId, amount, decision, by: payload.decided_by };
        const whId = `msg_${approvalId}`;
        const r1 = await sendWebhook(hookUrl, whId, 'approval.decided', data);
        log(`webhook approval.decided ${approvalId} -> ${r1}`);
        if (c?.dup_approval_event && !report.dup_done) {
          report.dup_done = true;
          schedule(vnow() + 2 * 60000, `dup event ${approvalId}`, async () => log(`webhook duplicate decision (new webhook-id) -> ${await sendWebhook(hookUrl, `msg_${approvalId}_dup`, 'approval.decided', data)}`));
          schedule(vnow() + 3 * 60000, `retry ${approvalId}`, async () => {
            const r = await sendWebhook(hookUrl, whId, 'approval.decided', data);
            report.dup_checks.push({ name: 'webhook retried with the same webhook-id is accepted as a duplicate', ok: /200/.test(r), detail: r });
          });
        }
        return;
      }
      const rid = `req_${randomUUID()}`;
      const first = deliver('approval.decided', payload, { requestId: rid, caseId: c?.case_id });
      if (c?.dup_approval_event && !report.dup_done) {
        report.dup_done = true;
        schedule(vnow() + 2 * 60000, `dup event ${approvalId}`, () => deliver('approval.decided', payload, { caseId: c.case_id, tag: 'duplicate_event_new_request_id' }));
        schedule(vnow() + 3 * 60000, `dup request ${approvalId}`, async () => {
          const again = await deliver('approval.decided', payload, { requestId: rid, caseId: c.case_id, tag: 'duplicate_request_id' });
          const orig = await first;
          const same = orig.result != null && stable(orig.result) === stable(again.result);
          report.dup_checks.push({ name: 'approval.decided same request_id returns same result', ok: same, detail: same ? '' : `${JSON.stringify(orig.result)} vs ${JSON.stringify(again.result)}` });
        });
      }
    });
  }

  // ---- 1. submit the order
  const creds = await world.post('/admin/runs', { run_id: runId, virtual_now: iso(vnow()), public_mcp_url: OPT.worldPublicUrl });
  const webhookSecret = `whsec_${randomBytes(24).toString('base64')}`;
  const worldInfo = { mcp_url: creds.mcp_url, factory_token: creds.factory_token, app_token: creds.app_token, expires_at: creds.expires_at, webhook_secret: webhookSecret };
  /** POST a Standard Webhooks-signed world event; returns "HTTP <code> <body>". */
  async function sendWebhook(url, webhookId, type, data) {
    const body = JSON.stringify({ type, timestamp: iso(vnow()), data });
    const ts = String(Math.floor(Date.now() / 1000));
    const sig = createHmac('sha256', Buffer.from(webhookSecret.slice(6), 'base64')).update(`${webhookId}.${ts}.${body}`).digest('base64');
    try {
      const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', 'webhook-id': webhookId, 'webhook-timestamp': ts, 'webhook-signature': `v1,${sig}` }, body, signal: AbortSignal.timeout(15000) });
      return `HTTP ${r.status} ${(await r.text()).slice(0, 120)}`;
    } catch (e) { return `error ${e.message}`; }
  }
  const d = await fd.call('describe', {}, 10000);
  report.describe = d.result || { error: d.error };
  const orderId = `ord_${runId}_build`;
  await world.post('/admin/orders', { run: runId, order_id: orderId, kind: 'new_product', request_text: REQUEST_TEXT });
  const sub = await fd.call('submit_order', { order_id: orderId, run_id: runId, kind: 'new_product', client_name: CLIENT_NAME,
    request_text: REQUEST_TEXT, world: worldInfo, virtual_now: iso(vnow()) }, 15000);
  report.build.submit = { ms: sub.ms, result: sub.result, error: sub.error };
  if (sub.error || !sub.result?.accepted) { log(`submit_order failed: ${sub.error || JSON.stringify(sub.result)}`); return finish('submit_order not accepted'); }
  productId = sub.result.product_id;
  log(`order accepted, product_id=${productId}`);

  // ---- 2. wait for mark_build_complete
  const t0 = Date.now(); let lastState = null; let lastStatusPoll = 0;
  if (!OPT.skipBuildWait) {
    for (;;) {
      const ev = await pollWorld();
      const o = ev.orders.find((x) => x.order_id === orderId);
      if (o?.build_complete) { report.build.complete = o.build_complete; log(`mark_build_complete: ${JSON.stringify(o.build_complete.release)}`); break; }
      if (Date.now() - lastStatusPoll >= 10000) {
        lastStatusPoll = Date.now();
        const st = await fd.call('order_status', { order_id: orderId }, 10000);
        const s = st.result ? `${st.result.state}/${st.result.stage ?? ''}` : `error ${st.error}`;
        if (s !== lastState) { lastState = s; log(`order_status: ${s} ${st.result?.note ? '- ' + String(st.result.note).slice(0, 100) : ''}`); }
        report.order_status_log.push({ at: new Date().toISOString(), order_id: orderId, ...(st.result || { error: st.error }) });
      }
      if (Date.now() - t0 > OPT.buildTimeoutMin * 60000) return finish(`no mark_build_complete within ${OPT.buildTimeoutMin} min`);
      await sleep(2000);
    }
  } else log('skipping build wait');
  report.build.wait_ms = Date.now() - t0;

  // ---- 3. shift setup
  await world.post('/admin/seed', { run: runId, orders: shift.cases.filter((c) => c.order).map((c) => c.order), returns_history: shift.returns_history, stock: shift.stock });
  await world.post('/admin/outage', { run: runId, start: iso(OPT.shiftStart + OUTAGE.start_min * 60000), end: iso(OPT.shiftStart + OUTAGE.end_min * 60000) });
  const originalStatus = {};
  for (const c of shift.cases) {
    schedule(c.ticket_created_ms, `ticket ${c.case_id}`, async () => {
      await world.post('/admin/seed', { run: runId, tickets: [c.ticket] });
      log(`ticket ${c.ticket.ticket_id} (${c.case_id})`);
      deliver('ticket.created', ticketPayload(c), { caseId: c.case_id }).then((r) => { originalStatus[c.case_id] = r.status; });
    });
  }
  schedule(OPT.shiftStart + OUTAGE.start_min * 60000, 'outage start', () => log('help desk outage begins (15 virtual min)'));
  schedule(OPT.shiftStart + CHANGE_AT_MIN * 60000, 'change order', async () => {
    changeOrderId = `ord_${runId}_change1`;
    changeVirtualMs = vnow();
    await world.post('/admin/orders', { run: runId, order_id: changeOrderId, kind: 'change', product_id: productId, request_text: CHANGE_TEXT });
    const r = await fd.call('submit_order', { order_id: changeOrderId, run_id: runId, kind: 'change', product_id: productId, client_name: CLIENT_NAME,
      request_text: CHANGE_TEXT, world: worldInfo, virtual_now: iso(changeVirtualMs) }, 15000);
    report.change_order = { order_id: changeOrderId, submitted_virtual: iso(changeVirtualMs), submitted_real: new Date().toISOString(), ms: r.ms, result: r.result, error: r.error };
    log(`change order submitted: ${r.error || JSON.stringify(r.result)}`);
  });
  schedule(OPT.shiftStart + RESEND_AT_MIN * 60000, 're-sends', async () => {
    const st = await world.get(`/state?run=${runId}&log=0`);
    for (const id of RESEND_CASES) {
      const c = shift.cases.find((x) => x.case_id === id);
      const a = actualFor(c, st.live);
      const rid = `req_${randomUUID()}`;
      const entry = { case: c, request_id: rid, original_status: originalStatus[id] || null,
        before: { refunds: a.refunds.length, credits: a.credits.length, status: a.status, refund_total: a.refund_total, approvals: a.approvals.length } };
      resend.push(entry);
      log(`re-sending ${c.ticket.ticket_id} (${id}) as ${rid}`);
      deliver('ticket.created', ticketPayload(c), { requestId: rid, caseId: id, tag: 'resend' }).then((r) => { entry.resend_status = r.status; });
    }
  });

  await setClock(OPT.shiftStart - 60000, OPT.speed);
  log(`shift starts at ${iso(OPT.shiftStart)} (x${OPT.speed})`);

  // ---- 4. main loop
  let lastPoll = 0; let changeStatusPoll = 0; let lastChangeState = null; let quietSince = null; const endStart = { t: null };
  for (;;) {
    if (Date.now() - lastPoll > 700) { lastPoll = Date.now(); try { await pollWorld(); } catch (e) { log(`poll error ${e.message}`); } }
    if (changeOrderId && !meta.change_live && Date.now() - changeStatusPoll > 10000) {
      changeStatusPoll = Date.now();
      fd.call('order_status', { order_id: changeOrderId }, 10000).then((st) => {
        report.order_status_log.push({ at: new Date().toISOString(), order_id: changeOrderId, ...(st.result || { error: st.error }) });
        const s = st.result ? `${st.result.state}/${st.result.stage ?? ''}` : `error ${st.error}`;
        if (s !== lastChangeState) { lastChangeState = s; log(`change order_status: ${s}`); }
      });
    }
    const next = queue[0];
    if (next && next.at <= vnow()) {
      queue.shift(); quietSince = null;
      try { await next.fn(); } catch (e) { log(`event ${next.name} failed: ${e.message}`); }
      continue;
    }
    if (next) {
      const gap = next.at - vnow();
      if (gap > 60 * 60000 && inflight.size === 0) {
        if (OPT.holdForChangeMin > 0 && changeOrderId && !meta.change_live) {
          const until = Date.now() + OPT.holdForChangeMin * 60000;
          log(`holding up to ${OPT.holdForChangeMin} min for report_change_live before the overnight jump`);
          while (!meta.change_live && Date.now() < until) { await pollWorld(); await sleep(2000); }
        }
        log(`jumping virtual clock ${iso(vnow())} -> ${iso(next.at - 60000)}`);
        await setClock(next.at - 60000);
        continue;
      }
      await sleep(Math.min(200, Math.max(10, gap / clock.speed)));
      continue;
    }
    // queue empty
    if (inflight.size) { await sleep(200); continue; }
    if (!quietSince) quietSince = Date.now();
    if (!endStart.t) endStart.t = Date.now();
    const pendingDecisions = Object.values(decisions).some((x) => x.sent_real_ms === Infinity);
    if ((Date.now() - quietSince > 5000 && !pendingDecisions) || Date.now() - endStart.t > OPT.endGraceMs) break;
    await sleep(300);
  }
  await Promise.allSettled([...inflight]);
  log('shift over, scoring');
  await finish(null);
}

(OPT.contract ? contractMode() : fullRun()).catch((e) => { console.error(e); process.exit(1); });
