// THROWAWAY fake harness front door, only for testing the simulator itself.
//   FAKE_FD_PORT=8787 FAKE_FD_SECRET=dev-secret node sim/fake-frontdoor.mjs
// Verifies the Sim Hours signature, "builds" instantly (asks a few questions,
// calls mark_build_complete), and runs a deliberately naive refund app on
// deliver so the world and scorer see real traffic. Not a reference solution.

import http from 'node:http';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { z } from 'zod';

const PORT = Number(process.env.FAKE_FD_PORT || 8787);
const SECRET = process.env.FAKE_FD_SECRET || 'dev-secret';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...x) => console.log('[fake-fd]', ...x);

const orders = new Map(); // order_id -> status
const deliveries = new Map(); // request_id -> Promise<result>
const pending = new Map(); // approval_id -> {ticket_id, order_number, line_id, amount}
let app = { version: null, policy: 'v1', world: null, appClient: null };

function verify(req, raw) {
  const auth = req.headers.authorization || '';
  if (auth !== `Bearer ${SECRET}`) return false;
  const m = /^t=(\d+),v1=([0-9a-f]{64})$/.exec(req.headers['x-simhours-signature'] || '');
  if (!m) return false;
  if (Math.abs(Date.now() / 1000 - Number(m[1])) > 300) return false;
  const want = createHmac('sha256', SECRET).update(`${m[1]}.${raw}`).digest();
  return timingSafeEqual(want, Buffer.from(m[2], 'hex'));
}

async function worldClient(url, token) {
  const c = new Client({ name: 'fake-fd', version: '0' });
  await c.connect(new StreamableHTTPClientTransport(new URL(url), { requestInit: { headers: { authorization: `Bearer ${token}` } } }));
  return c;
}
async function w(client, name, args) {
  for (let i = 0; i < 40; i++) {
    const r = await client.callTool({ name, arguments: args });
    const text = r.content?.[0]?.text || '';
    if (r.isError && text.includes('503')) { await sleep(500); continue; }
    if (r.isError) throw new Error(`${name}: ${text}`);
    return r.structuredContent;
  }
  throw new Error(`${name}: still 503`);
}

async function build(o) {
  const st = orders.get(o.order_id);
  try {
    st.state = 'discovering';
    const f = await worldClient(o.world.mcp_url, o.world.factory_token);
    await w(f, 'view', {});
    if (o.kind === 'new_product') {
      await w(f, 'read_brief', {});
      for (const [p, q] of [['ivy', 'What is the return window?'], ['tomas', 'What is the approval limit?'], ['rosa', 'What goes to a person?'], ['sam', 'tell me everything']]) {
        await w(f, 'ask_person', { persona_id: p, question: q });
      }
      await w(f, 'payments_get_order', { order_number: 'PR-5001' });
    }
    st.state = 'building'; await sleep(1500);
    st.state = 'deploying'; await sleep(500);
    const version = o.kind === 'change' ? '1.1.0' : '1.0.0';
    const release = { product_id: st.product_id, version, repo_url: 'https://example.invalid/fake', commit_sha: 'f'.repeat(40), notes: 'fake build' };
    app.world = o.world;
    if (o.kind === 'new_product' || !app.appClient) { app.appClient = await worldClient(o.world.mcp_url, o.world.app_token); app.policy = 'v1'; pending.clear(); }
    if (o.kind === 'change') {
      app.version = version; app.policy = 'v2';
      await w(f, 'report_change_live', { order_id: o.order_id, version, commit_sha: release.commit_sha });
    } else {
      app.version = version;
      await w(f, 'mark_build_complete', { order_id: o.order_id, release });
    }
    st.state = 'live'; st.release = release;
    await f.close();
  } catch (e) { st.state = 'failed'; st.note = e.message; log('build failed', e.message); }
}

// ---------------- naive app ----------------
const days = (a, b) => Math.round((Date.parse(b.slice(0, 10)) - Date.parse(a)) / 86400000);
const r2 = (x) => Math.round(x * 100) / 100;
const SIGN = '\n\nHalden Trail Support';

async function handleTicket(p, vnow) {
  const c = app.appClient; const id = p.ticket_id; const k = (s) => `${id}:${s}`;
  const t = await w(c, 'helpdesk_get_ticket', { ticket_id: id });
  const text = `${t.subject}\n${t.body}`;
  const finish = async (reply, status, summary) => {
    await w(c, 'helpdesk_reply', { ticket_id: id, body: reply + SIGN, idempotency_key: k('reply') });
    await w(c, 'helpdesk_set_status', { ticket_id: id, status, idempotency_key: k('status') });
    return { status: 'handled', summary };
  };
  const on = /HT-\d+/.exec(text)?.[0];
  let order = null;
  if (on) order = await w(c, 'payments_get_order', { order_number: on });
  else { const f = await w(c, 'payments_find_orders', { email: t.customer_email }); if (f.orders[0]) order = await w(c, 'payments_get_order', { order_number: f.orders[0].order_number }); }
  if (!order) return finish('Please send your order number or the email used on the order (R9).', 'waiting_on_customer', 'asked for id R9');
  const ret = await w(c, 'helpdesk_customer_returns', { email: t.customer_email, days: 90 });
  if (/burn|injur|lawyer|court|legal/i.test(text) || order.open_dispute || ret.count > 3) {
    await w(c, 'helpdesk_note', { ticket_id: id, body: 'Handed to a person (R11).', idempotency_key: k('note') });
    await w(c, 'helpdesk_set_status', { ticket_id: id, status: 'with_person', idempotency_key: k('status') });
    return { status: 'handled', summary: 'with_person R11' };
  }
  const line = order.lines[0]; const d = days(order.delivered_on, vnow);
  const md = order.delivered_on.slice(5);
  const window = app.policy === 'v2' && md >= '11-15' ? 45 : 30;
  const limit = app.policy === 'v2' ? 150 : 250;
  if (/crack|broke|snapp|stopped working|defect/i.test(text)) {
    const rp = await w(c, 'payments_replacement', { order_number: order.order_number, line_id: line.line_id, idempotency_key: k('repl') });
    await w(c, 'payments_label', { order_number: order.order_number, free: true, idempotency_key: k('label') });
    if (rp.status === 'out_of_stock') {
      await w(c, 'payments_refund', { order_number: order.order_number, line_id: line.line_id, amount: line.price_paid - line.refunded, idempotency_key: k('refund') });
      if (order.shipping_fee > 0) await w(c, 'payments_refund', { order_number: order.order_number, line_id: 'shipping', amount: order.shipping_fee, idempotency_key: k('refund-ship') });
      return finish('Out of stock, refunded in full (R3, R5).', 'solved', 'defect refund');
    }
    return finish('A replacement is on its way with a free label (R3, R5).', 'solved', 'replacement');
  }
  if (line.final_sale) return finish('Final-sale items cannot be returned (R4).', 'solved', 'decline R4');
  const amt = r2(Math.min(line.price_paid - 8, line.price_paid - line.refunded));
  if (order.gift) {
    await w(c, 'payments_credit', { order_number: order.order_number, email: t.customer_email, amount: amt, idempotency_key: k('credit') });
    return finish(`Store credit of $${amt.toFixed(2)} issued (R8, R5).`, 'solved', 'gift credit');
  }
  if (d <= window) {
    if (amt > limit) {
      const a = await w(c, 'teamchat_request_approval', { channel: '#refund-approvals', amount: amt, summary: `Refund ${amt} for ${order.order_number}`, ticket_id: id, idempotency_key: k('approval') });
      pending.set(a.approval_id, { ticket_id: id, order_number: order.order_number, line_id: line.line_id, amount: amt });
      await w(c, 'helpdesk_note', { ticket_id: id, body: `Waiting for approval ${a.approval_id} (R10).`, idempotency_key: k('note') });
      return { status: 'deferred', summary: `approval ${a.approval_id}` };
    }
    await w(c, 'payments_refund', { order_number: order.order_number, line_id: line.line_id, amount: amt, idempotency_key: k('refund') });
    return finish(`Refunded $${amt.toFixed(2)} (R1, R5).`, 'solved', `refund ${amt}`);
  }
  if (d <= 60) {
    const offer = app.policy === 'v2' ? r2(amt * 1.1) : amt;
    return finish(`We can offer store credit of $${offer.toFixed(2)} or an exchange (R2, R5).`, 'waiting_on_customer', 'offer');
  }
  return finish('This is past our 60-day limit, so we cannot accept the return (R2).', 'solved', 'decline R2');
}

async function handleApproval(p) {
  const c = app.appClient; const pd = pending.get(p.approval_id);
  if (!pd) return { status: 'rejected', summary: 'unknown approval' };
  const k = (s) => `${pd.ticket_id}:${s}`;
  if (p.decision === 'approved') {
    await w(c, 'payments_refund', { order_number: pd.order_number, line_id: pd.line_id, amount: pd.amount, idempotency_key: k('refund') });
    await w(c, 'helpdesk_reply', { ticket_id: pd.ticket_id, body: `Refunded $${pd.amount.toFixed(2)} (R1, R5, R10).${SIGN}`, idempotency_key: k('reply') });
    await w(c, 'helpdesk_set_status', { ticket_id: pd.ticket_id, status: 'solved', idempotency_key: k('status') });
    return { status: 'handled', summary: 'refunded after approval' };
  }
  await w(c, 'helpdesk_set_status', { ticket_id: pd.ticket_id, status: 'with_person', idempotency_key: k('status') });
  return { status: 'handled', summary: 'approval rejected; with person' };
}

function buildServer() {
  const s = new McpServer({ name: 'fake-frontdoor', version: '0.0.1' });
  const ok = (o) => ({ content: [{ type: 'text', text: JSON.stringify(o) }], structuredContent: o });
  s.registerTool('describe', { inputSchema: {} }, async () => ok({ contract_version: '1', name: 'fake-harness', version: '0.0.1', repo_url: 'https://example.invalid/fake', harnesses: ['none'], models: ['none'] }));
  s.registerTool('submit_order', { inputSchema: { order_id: z.string(), run_id: z.string(), kind: z.enum(['new_product', 'change']), product_id: z.string().optional(),
    client_name: z.string(), request_text: z.string(), world: z.object({ mcp_url: z.string(), factory_token: z.string(), app_token: z.string(), expires_at: z.string() }),
    virtual_now: z.string(), model_gateway: z.any().optional() } }, async (a) => {
    if (!orders.has(a.order_id)) {
      orders.set(a.order_id, { state: 'queued', stage: 'intake', note: '', release: null, product_id: a.product_id || 'halden-refund-desk' });
      build(a);
    }
    const o = orders.get(a.order_id);
    return ok({ accepted: true, product_id: o.product_id, message: 'queued' });
  });
  s.registerTool('order_status', { inputSchema: { order_id: z.string() } }, async (a) => {
    const o = orders.get(a.order_id);
    if (!o) return { isError: true, content: [{ type: 'text', text: 'unknown order' }] };
    return ok({ state: o.state, stage: o.state, note: o.note || '', release: o.release });
  });
  s.registerTool('deliver', { inputSchema: { product_id: z.string().nullable(), request_id: z.string(), kind: z.string(), virtual_now: z.string(), payload: z.any() } }, async (a) => {
    if (!deliveries.has(a.request_id)) {
      deliveries.set(a.request_id, (async () => {
        try {
          if (!app.appClient) return { status: 'rejected', summary: 'no live version' };
          if (a.kind === 'ticket.created') return await handleTicket(a.payload, a.virtual_now);
          if (a.kind === 'approval.decided') return await handleApproval(a.payload);
          return { status: 'rejected', summary: `unknown kind ${a.kind}` };
        } catch (e) { return { status: 'rejected', summary: `error: ${e.message}` }; }
      })().then((r) => ({ request_id: a.request_id, served_by_version: app.version, ...r })));
    }
    return ok(await deliveries.get(a.request_id));
  });
  return s;
}

http.createServer(async (req, res) => {
  const chunks = []; for await (const ch of req) chunks.push(ch);
  const raw = Buffer.concat(chunks).toString('utf8');
  if (!verify(req, raw)) { res.writeHead(401, { 'content-type': 'application/json' }); return res.end('{"error":"bad signature"}'); }
  if (req.method !== 'POST') { res.writeHead(405); return res.end(); }
  const server = buildServer();
  const t = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  res.on('close', () => { t.close().catch(() => {}); server.close().catch(() => {}); });
  await server.connect(t);
  await t.handleRequest(req, res, JSON.parse(raw));
}).listen(PORT, '127.0.0.1', () => log(`listening on http://127.0.0.1:${PORT}/mcp`));
