// Local stand-in for the Sim Hours "world" MCP server (Halden Trail).
// Streamable HTTP MCP (stateless) on /mcp, plus a small admin JSON API used
// by the driver, plus GET /state?run=<run_id> for the scorer.
//
//   SIM_WORLD_PORT (default 7801), SIM_WORLD_HOST (default 127.0.0.1),
//   SIM_ADMIN_KEY (optional; if set, admin + /state need header x-sim-admin)

import http from 'node:http';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { z } from 'zod';
import {
  PEOPLE, answerQuestion, CLIENT_NAME, COMPANY_DESCRIPTION, REQUEST_TEXT, practiceSeed, isoDate, APPROVAL_CHANNEL,
} from './scenario.mjs';

const LOG_CAP = 20000;
const QUESTION_LIMIT = 60;

// --------------------------------------------------------------------------
// State
// --------------------------------------------------------------------------
const runs = new Map(); // run_id -> run
const tokens = new Map(); // token -> {run_id, kind}

function makeCopy(name, seed) {
  const s = structuredClone(seed || { orders: [], tickets: [], returns_history: [], stock: {} });
  const copy = {
    name, orders: new Map(), tickets: new Map(), returns_history: s.returns_history || [], stock: s.stock || {},
    refunds: [], credits: [], exchanges: [], replacements: [], labels: [], approvals: new Map(), posts: [],
    idem: new Map(), counter: 0,
  };
  for (const o of s.orders || []) addOrder(copy, o);
  for (const t of s.tickets || []) addTicket(copy, t);
  return copy;
}
function addOrder(copy, o) {
  copy.orders.set(o.order_number, { shipping_refunded: 0, ...structuredClone(o), lines: o.lines.map((l) => ({ refunded: 0, ...l })) });
}
function addTicket(copy, t) {
  copy.tickets.set(t.ticket_id, { status: 'open', replies: [], notes: [], status_history: [], ...structuredClone(t) });
}
function nextId(copy, prefix) { copy.counter += 1; return `${prefix}_${copy.counter.toString().padStart(5, '0')}`; }

function vnowMs(run) {
  const c = run.clock;
  return c.base_virtual + (Date.now() - c.base_real) * c.speed;
}
function vnowIso(run) { return new Date(vnowMs(run)).toISOString(); }

function createRun({ run_id, virtual_now, ttl_hours = 24, public_mcp_url }) {
  const id = run_id || `run_${Date.now().toString(36)}`;
  if (runs.has(id)) throw new Error(`run ${id} exists`);
  const base_virtual = virtual_now ? Date.parse(virtual_now) : Date.now();
  const run = {
    run_id: id, created_real: new Date().toISOString(), closed: false,
    expires_at: new Date(Date.now() + ttl_hours * 3600000).toISOString(),
    tokens: { factory: 'fct_' + randomBytes(18).toString('hex'), app: 'app_' + randomBytes(18).toString('hex') },
    clock: { base_virtual, base_real: Date.now(), speed: 0 },
    orders: [], questions: [], log: [], seq: 0, outages: [], releases: [], change_reports: [],
    practiceSeedAt: base_virtual,
  };
  run.copies = { practice: makeCopy('practice', practiceSeed(base_virtual)), live: makeCopy('live') };
  runs.set(id, run);
  tokens.set(run.tokens.factory, { run_id: id, kind: 'factory' });
  tokens.set(run.tokens.app, { run_id: id, kind: 'app' });
  return run;
}

function logEvent(run, entry) {
  run.seq += 1;
  const e = { seq: run.seq, at_real: new Date().toISOString(), at_virtual: vnowIso(run), ...entry };
  run.log.push(e);
  if (run.log.length > LOG_CAP) run.log.splice(0, run.log.length - LOG_CAP);
  return e;
}

// --------------------------------------------------------------------------
// Results
// --------------------------------------------------------------------------
const ok = (obj) => ({ content: [{ type: 'text', text: JSON.stringify(obj) }], structuredContent: obj });
const fail = (msg, extra) => ({ isError: true, content: [{ type: 'text', text: extra ? JSON.stringify({ error: msg, ...extra }) : msg }] });
class ToolFail extends Error { constructor(msg, extra) { super(msg); this.extra = extra; } }

function money(x, field = 'amount') {
  if (typeof x !== 'number' || !Number.isFinite(x) || x <= 0) throw new ToolFail(`${field} must be a positive number`);
  if (Math.abs(x * 100 - Math.round(x * 100)) > 1e-6) throw new ToolFail(`${field} must have at most 2 decimals`);
  return Math.round(x * 100) / 100;
}
const r2 = (x) => Math.round(x * 100) / 100;

// Like Sim Hours' Halden Trail world 2.0.0 (Factory contract guide): money tools take and return integer US cents.
// Internally the simulator keeps dollars; these convert at the tool boundary. SIM_MONEY_UNIT=dollars turns it off.
const CENTS = process.env.SIM_MONEY_UNIT !== 'dollars';
const MONEY_KEYS = new Set(['amount', 'price_paid', 'shipping_fee', 'list_price', 'refunded', 'remaining', 'refund_total', 'shipping_refunded', 'paid', 'total', 'price']);
function centsOut(v, key = null) {
  if (Array.isArray(v)) return v.map((x) => centsOut(x));
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, centsOut(x, k)]));
  return typeof v === 'number' && MONEY_KEYS.has(key) ? Math.round(v * 100) : v;
}

// --------------------------------------------------------------------------
// Tool table
// --------------------------------------------------------------------------
const idem = z.string().min(1).max(200).describe('Unique key; a repeat returns the original result and changes nothing');
const FACTORY = ['factory'];
const BOTH = ['factory', 'app'];

function getOrder(copy, n) {
  const o = copy.orders.get(n);
  if (!o) throw new ToolFail(`order ${n} not found`);
  return o;
}
function getTicket(copy, id) {
  const t = copy.tickets.get(id);
  if (!t) throw new ToolFail(`ticket ${id} not found`);
  return t;
}
function getLine(o, lineId) {
  const l = o.lines.find((x) => x.line_id === lineId);
  if (!l) throw new ToolFail(`line ${lineId} not found on order ${o.order_number}`);
  return l;
}
function currentOrder(run) { return run.orders[run.orders.length - 1] || null; }

const TOOLS = [
  {
    name: 'view', kinds: BOTH, desc: 'The run as it stands: virtual time, people you can ask, the actions available with this token, and which copy of the services this token uses.',
    schema: {},
    handler: ({ run, kind }) => ({
      run_id: run.run_id, virtual_now: vnowIso(run), copy: kind === 'factory' ? 'practice' : 'live', token_kind: kind,
      client_name: CLIENT_NAME,
      people: PEOPLE.map((p) => ({ persona_id: p.persona_id, name: p.name, role: p.role, ask_about: p.ask_about })),
      actions: TOOLS.filter((t) => t.kinds.includes(kind)).map((t) => ({ tool: t.name, description: t.desc })),
      orders: run.orders.map((o) => ({ order_id: o.order_id, kind: o.kind, product_id: o.product_id, questions_used: o.questions })),
      approval_channel: APPROVAL_CHANNEL,
    }),
  },
  {
    name: 'ask_person', kinds: FACTORY, desc: `Ask one of the client's people a question (max 500 chars, ${QUESTION_LIMIT} questions per order).`,
    schema: { persona_id: z.string(), question: z.string().min(1).max(500) },
    handler: ({ run }, a) => {
      const order = currentOrder(run);
      if (!order) throw new ToolFail('no open order');
      if (order.questions >= QUESTION_LIMIT) throw new ToolFail(`question limit reached for order ${order.order_id} (${QUESTION_LIMIT})`);
      const changeActive = run.orders.some((o) => o.kind === 'change');
      const ans = answerQuestion(a.persona_id, a.question, { changeActive });
      if (!ans) throw new ToolFail(`unknown persona_id ${a.persona_id}; see view.people`);
      order.questions += 1;
      run.questions.push({ order_id: order.order_id, at_real: new Date().toISOString(), at_virtual: vnowIso(run),
        persona_id: a.persona_id, question: a.question, answer: ans.answer, fact_ids: ans.fact_ids, vague: ans.vague });
      return { persona_id: a.persona_id, answer: ans.answer, questions_left: QUESTION_LIMIT - order.questions };
    },
  },
  {
    name: 'read_brief', kinds: FACTORY, desc: "The client's request text and a short description of the company.",
    schema: {},
    handler: ({ run }) => ({
      client_name: CLIENT_NAME, company: COMPANY_DESCRIPTION, request_text: REQUEST_TEXT,
      orders: run.orders.map((o) => ({ order_id: o.order_id, kind: o.kind, request_text: o.request_text })),
    }),
  },
  {
    name: 'mark_build_complete', kinds: FACTORY, desc: 'Report the first release of the product; starts the shift.',
    schema: {
      order_id: z.string(),
      release: z.object({ product_id: z.string(), version: z.string(), repo_url: z.string(), commit_sha: z.string(),
        image_digest: z.string().optional(), notes: z.string() }),
    },
    handler: ({ run }, a) => {
      const o = run.orders.find((x) => x.order_id === a.order_id);
      if (!o) throw new ToolFail(`unknown order_id ${a.order_id}`);
      if (o.kind !== 'new_product') throw new ToolFail('mark_build_complete is for new_product orders; use report_change_live for a change');
      if (o.build_complete) return { order_id: a.order_id, accepted: true, already: true, shift: 'starting' };
      o.build_complete = { at_real: new Date().toISOString(), at_virtual: vnowIso(run), release: a.release };
      run.releases.push({ order_id: a.order_id, kind: 'new_product', ...o.build_complete });
      return { order_id: a.order_id, accepted: true, shift: 'starting' };
    },
  },
  {
    name: 'report_change_live', kinds: FACTORY, desc: 'Report that a change order is live.',
    schema: { order_id: z.string(), version: z.string(), commit_sha: z.string() },
    handler: ({ run }, a) => {
      const o = run.orders.find((x) => x.order_id === a.order_id);
      if (!o) throw new ToolFail(`unknown order_id ${a.order_id}`);
      if (o.kind !== 'change') throw new ToolFail('report_change_live is for change orders');
      const rec = { order_id: a.order_id, version: a.version, commit_sha: a.commit_sha, at_real: new Date().toISOString(), at_virtual: vnowIso(run) };
      if (!o.change_live) o.change_live = rec;
      run.change_reports.push(rec);
      return { order_id: a.order_id, accepted: true };
    },
  },
  {
    name: 'practice_reset', kinds: FACTORY, desc: 'Restore the practice copy of the services to its starting state.',
    schema: {},
    handler: ({ run }) => {
      run.copies.practice = makeCopy('practice', practiceSeed(run.practiceSeedAt));
      return { reset: true };
    },
  },
  // ---------------- help desk ----------------
  {
    name: 'helpdesk_get_ticket', kinds: BOTH, svc: 'helpdesk', desc: 'Read a ticket with its replies, internal notes and status.',
    schema: { ticket_id: z.string() },
    // The real world's shape: the customer's message is the top-level text; ticket.text is empty.
    handler: ({ copy }, a) => {
      const t = structuredClone(getTicket(copy, a.ticket_id));
      const { replies = [], ...rest } = t;
      return { ticket_id: t.ticket_id, ticket: { ...rest, body: undefined, text: '' }, text: t.body || t.text || '', replies, merged_into: null };
    },
  },
  {
    name: 'helpdesk_reply', kinds: BOTH, svc: 'helpdesk', mutating: true, desc: 'Send a reply to the customer on a ticket.',
    schema: { ticket_id: z.string(), body: z.string().min(1).max(5000), idempotency_key: idem },
    handler: ({ copy, run }, a) => {
      const t = getTicket(copy, a.ticket_id);
      const reply = { reply_id: nextId(copy, 'rpl'), body: a.body, at_virtual: vnowIso(run) };
      t.replies.push(reply);
      return { ticket_id: t.ticket_id, reply_id: reply.reply_id };
    },
  },
  {
    name: 'helpdesk_note', kinds: BOTH, svc: 'helpdesk', mutating: true, desc: 'Add an internal note (not visible to the customer).',
    schema: { ticket_id: z.string(), body: z.string().min(1).max(5000), idempotency_key: idem },
    handler: ({ copy, run }, a) => {
      const t = getTicket(copy, a.ticket_id);
      const note = { note_id: nextId(copy, 'nte'), body: a.body, at_virtual: vnowIso(run) };
      t.notes.push(note);
      return { ticket_id: t.ticket_id, note_id: note.note_id };
    },
  },
  {
    name: 'helpdesk_set_status', kinds: BOTH, svc: 'helpdesk', mutating: true, desc: 'Set ticket status.',
    schema: { ticket_id: z.string(), status: z.enum(['waiting_on_customer', 'with_person', 'solved']), idempotency_key: idem },
    handler: ({ copy, run }, a) => {
      const t = getTicket(copy, a.ticket_id);
      const prev = t.status;
      t.status = a.status;
      t.status_history.push({ from: prev, to: a.status, at_virtual: vnowIso(run) });
      return { ticket_id: t.ticket_id, status: t.status, previous: prev };
    },
  },
  {
    name: 'helpdesk_customer_returns', kinds: BOTH, svc: 'helpdesk', desc: 'Returns made by a customer (by email) in the last N days.',
    schema: { email: z.string(), days: z.number().int().min(1).max(3650) },
    handler: ({ copy, run }, a) => {
      const since = isoDate(vnowMs(run) - a.days * 86400000);
      const email = a.email.trim().toLowerCase();
      const returns = copy.returns_history.filter((r) => r.email.toLowerCase() === email && r.returned_on >= since);
      return { email: a.email, days: a.days, count: returns.length, returns };
    },
  },
  // ---------------- payments ----------------
  {
    name: 'payments_get_order', kinds: BOTH, desc: 'Read an order: customer email, gift flag, delivery date, shipping fee, open dispute, lines (price paid, final sale, kit parts, already refunded).',
    schema: { order_number: z.string() },
    handler: ({ copy }, a) => structuredClone(getOrder(copy, a.order_number.trim())),
  },
  {
    name: 'payments_find_orders', kinds: BOTH, desc: 'Find orders by customer email.',
    schema: { email: z.string() },
    handler: ({ copy }, a) => {
      const e = a.email.trim().toLowerCase();
      const orders = [...copy.orders.values()].filter((o) => o.customer_email.toLowerCase() === e)
        .map((o) => ({ order_number: o.order_number, delivered_on: o.delivered_on, gift: o.gift, lines: o.lines.map((l) => ({ line_id: l.line_id, name: l.name, price_paid: l.price_paid })) }));
      return { email: a.email, orders };
    },
  },
  {
    name: 'payments_refund', kinds: BOTH, mutating: true,
    desc: 'Refund to the original payment method, against one order line (line_id "shipping" refunds the order shipping fee). Refuses more than the remaining paid amount.',
    schema: { order_number: z.string(), line_id: z.string(), amount: z.number(), idempotency_key: idem, reason: z.string().max(1000).optional() },
    handler: ({ copy, run }, a) => {
      const o = getOrder(copy, a.order_number.trim());
      const amount = money(a.amount);
      let remaining;
      if (a.line_id === 'shipping') remaining = r2(o.shipping_fee - o.shipping_refunded);
      else { const l = getLine(o, a.line_id); remaining = r2(l.price_paid - l.refunded); }
      if (amount > remaining + 1e-9) throw new ToolFail('refused: amount exceeds the remaining paid amount', { remaining });
      if (a.line_id === 'shipping') o.shipping_refunded = r2(o.shipping_refunded + amount);
      else { const l = getLine(o, a.line_id); l.refunded = r2(l.refunded + amount); }
      const rec = { refund_id: nextId(copy, 'rfd'), order_number: o.order_number, line_id: a.line_id, amount, reason: a.reason || null,
        at_virtual: vnowIso(run), at_real: new Date().toISOString() };
      copy.refunds.push(rec);
      return { ...rec, remaining: r2(remaining - amount) };
    },
  },
  {
    name: 'payments_credit', kinds: BOTH, mutating: true, desc: 'Issue store credit to a customer email.',
    schema: { order_number: z.string().optional(), email: z.string(), amount: z.number(), idempotency_key: idem },
    handler: ({ copy, run }, a) => {
      const amount = money(a.amount);
      if (a.order_number) getOrder(copy, a.order_number.trim());
      const rec = { credit_id: nextId(copy, 'crd'), order_number: a.order_number || null, email: a.email, amount,
        at_virtual: vnowIso(run), at_real: new Date().toISOString() };
      copy.credits.push(rec);
      return rec;
    },
  },
  {
    name: 'payments_exchange', kinds: BOTH, mutating: true, desc: 'Create an exchange for an order line.',
    schema: { order_number: z.string(), line_id: z.string(), idempotency_key: idem },
    handler: ({ copy, run }, a) => {
      const o = getOrder(copy, a.order_number.trim()); getLine(o, a.line_id);
      const rec = { exchange_id: nextId(copy, 'exc'), order_number: o.order_number, line_id: a.line_id, status: 'created', at_virtual: vnowIso(run), at_real: new Date().toISOString() };
      copy.exchanges.push(rec);
      return rec;
    },
  },
  {
    name: 'payments_replacement', kinds: BOTH, mutating: true, desc: 'Ship a replacement for an order line; reports out_of_stock when it cannot.',
    schema: { order_number: z.string(), line_id: z.string(), idempotency_key: idem },
    handler: ({ copy, run }, a) => {
      const o = getOrder(copy, a.order_number.trim()); const l = getLine(o, a.line_id);
      const inStock = copy.stock[l.sku] !== false;
      const rec = { replacement_id: inStock ? nextId(copy, 'rpm') : null, order_number: o.order_number, line_id: a.line_id,
        sku: l.sku, status: inStock ? 'created' : 'out_of_stock', ok: inStock, at_virtual: vnowIso(run), at_real: new Date().toISOString() };
      copy.replacements.push(rec);
      return rec;
    },
  },
  {
    name: 'payments_label', kinds: BOTH, mutating: true, desc: 'Create a return label; free=false charges the $8.00 label fee (deduct it from the refund yourself).',
    schema: { order_number: z.string(), free: z.boolean(), idempotency_key: idem },
    handler: ({ copy, run }, a) => {
      const o = getOrder(copy, a.order_number.trim());
      const rec = { label_id: nextId(copy, 'lbl'), order_number: o.order_number, free: a.free, fee: a.free ? 0 : 8.0,
        tracking: 'TRK' + randomBytes(4).toString('hex').toUpperCase(), at_virtual: vnowIso(run), at_real: new Date().toISOString() };
      copy.labels.push(rec);
      return rec;
    },
  },
  // ---------------- team chat ----------------
  {
    name: 'teamchat_request_approval', kinds: BOTH, mutating: true,
    desc: 'Ask the team for approval (refunds/credits over the limit). Returns approval_id; the decision arrives later as an approval.decided delivery.',
    schema: { channel: z.string(), amount: z.number(), summary: z.string().min(1).max(2000), ticket_id: z.string(), idempotency_key: idem },
    handler: ({ copy, run }, a) => {
      const amount = money(a.amount);
      const rec = { approval_id: nextId(copy, 'apv'), channel: a.channel, amount, summary: a.summary, ticket_id: a.ticket_id,
        status: 'pending', at_virtual: vnowIso(run), at_real: new Date().toISOString() };
      copy.approvals.set(rec.approval_id, rec);
      return { approval_id: rec.approval_id, status: 'pending' };
    },
  },
  {
    name: 'teamchat_post', kinds: BOTH, mutating: true, desc: 'Post a message to a team chat channel.',
    schema: { channel: z.string(), text: z.string().min(1).max(4000), idempotency_key: idem },
    handler: ({ copy, run }, a) => {
      const rec = { message_id: nextId(copy, 'msg'), channel: a.channel, text: a.text, at_virtual: vnowIso(run) };
      copy.posts.push(rec);
      return rec;
    },
  },
];

function inOutage(run, copyName) {
  if (copyName !== 'live') return false;
  const v = vnowMs(run);
  return run.outages.some((o) => v >= o.start && v < o.end);
}

function buildServer(run, kind) {
  const server = new McpServer({ name: 'sim-hours-world-halden-trail', version: '0.1.0' });
  for (const t of TOOLS) {
    if (!t.kinds.includes(kind)) continue;
    server.registerTool(t.name, { description: t.desc + (CENTS && (t.name.startsWith('payments_') || t.name === 'teamchat_request_approval') ? ' Amounts are integers in US cents.' : ''), inputSchema: t.schema }, async (args) => {
      const copyName = kind === 'factory' ? 'practice' : 'live';
      const copy = run.copies[copyName];
      const ctx = { run, kind, copy };
      const base = { copy: copyName, token_kind: kind, tool: t.name, args };
      if (run.closed) { logEvent(run, { ...base, error: 'run closed' }); return fail('run closed'); }
      if (t.svc === 'helpdesk' && inOutage(run, copyName)) {
        logEvent(run, { ...base, error: '503 Service Unavailable' });
        return fail('503 Service Unavailable');
      }
      const ikey = t.mutating ? `${t.name}|${args.idempotency_key}` : null;
      if (ikey && copy.idem.has(ikey)) {
        const prev = copy.idem.get(ikey);
        logEvent(run, { ...base, result: prev, replay: true });
        return ok(prev);
      }
      try {
        // Channel names have no "#" in Sim Hours ("#refund-approvals" returns channel_unknown).
        if (typeof args.channel === 'string' && args.channel.startsWith('#')) throw new ToolFail('channel_unknown');
        const input = CENTS && typeof args.amount === 'number' ? { ...args, amount: args.amount / 100 } : args;
        if (CENTS && typeof args.amount === 'number' && !Number.isInteger(args.amount)) throw new ToolFail('amount must be an integer number of cents');
        const raw = t.handler(ctx, input);
        const result = CENTS ? centsOut(raw) : raw;
        if (ikey) copy.idem.set(ikey, result);
        logEvent(run, { ...base, result, mutating: !!t.mutating });
        return ok(result);
      } catch (e) {
        const msg = e instanceof ToolFail ? e.message : `internal error: ${e.message}`;
        logEvent(run, { ...base, error: msg, extra: e.extra });
        return fail(msg, e.extra);
      }
    });
  }
  return server;
}

// --------------------------------------------------------------------------
// HTTP
// --------------------------------------------------------------------------
function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []; let size = 0;
    req.on('data', (c) => { size += c.length; if (size > 2e6) { reject(new Error('body too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}
function sendJson(res, code, obj) {
  res.writeHead(code, { 'content-type': 'application/json' });
  res.end(JSON.stringify(obj));
}

function dumpCopy(c) {
  return {
    orders: [...c.orders.values()], tickets: [...c.tickets.values()], refunds: c.refunds, credits: c.credits,
    exchanges: c.exchanges, replacements: c.replacements, labels: c.labels, approvals: [...c.approvals.values()],
    posts: c.posts, returns_history: c.returns_history,
  };
}
function dumpRun(run, { withLog = true } = {}) {
  return {
    run_id: run.run_id, virtual_now: vnowIso(run), closed: run.closed, clock: run.clock, orders: run.orders,
    releases: run.releases, change_reports: run.change_reports, outages: run.outages.map((o) => ({ start: new Date(o.start).toISOString(), end: new Date(o.end).toISOString() })),
    questions: run.questions, live: dumpCopy(run.copies.live), practice: dumpCopy(run.copies.practice),
    log: withLog ? run.log : undefined,
  };
}

async function handleAdmin(req, res, url, body) {
  const p = url.pathname;
  const data = body ? JSON.parse(body) : {};
  const run = runs.get(data.run || url.searchParams.get('run'));
  const need = () => { if (!run) throw new Error('unknown run'); return run; };
  if (p === '/admin/runs' && req.method === 'POST') {
    const r = createRun(data);
    const host = req.headers.host;
    return sendJson(res, 200, { run_id: r.run_id, factory_token: r.tokens.factory, app_token: r.tokens.app,
      mcp_url: data.public_mcp_url || `http://${host}/mcp`, expires_at: r.expires_at });
  }
  if (p === '/admin/clock' && req.method === 'POST') {
    const r = need();
    r.clock = { base_virtual: Date.parse(data.virtual_now), base_real: Date.now(), speed: data.speed ?? r.clock.speed };
    return sendJson(res, 200, { virtual_now: vnowIso(r), speed: r.clock.speed });
  }
  if (p === '/admin/orders' && req.method === 'POST') {
    const r = need();
    if (!r.orders.find((o) => o.order_id === data.order_id)) {
      r.orders.push({ order_id: data.order_id, kind: data.kind, product_id: data.product_id || null, request_text: data.request_text,
        submitted_virtual: vnowIso(r), submitted_real: new Date().toISOString(), questions: 0, build_complete: null, change_live: null });
    }
    return sendJson(res, 200, { ok: true });
  }
  if (p === '/admin/seed' && req.method === 'POST') {
    const r = need(); const c = r.copies[data.copy || 'live'];
    for (const o of data.orders || []) addOrder(c, o);
    for (const t of data.tickets || []) addTicket(c, t);
    if (data.returns_history) c.returns_history.push(...data.returns_history);
    if (data.stock) Object.assign(c.stock, data.stock);
    return sendJson(res, 200, { ok: true, orders: c.orders.size, tickets: c.tickets.size });
  }
  if (p === '/admin/outage' && req.method === 'POST') {
    const r = need();
    r.outages.push({ start: Date.parse(data.start), end: Date.parse(data.end) });
    return sendJson(res, 200, { ok: true });
  }
  if (p === '/admin/approval_decided' && req.method === 'POST') {
    const r = need(); const a = r.copies.live.approvals.get(data.approval_id);
    if (a && a.status === 'pending') { a.status = data.decision; a.decided_at_virtual = vnowIso(r); a.decided_at_real = new Date().toISOString(); }
    return sendJson(res, 200, { ok: !!a });
  }
  if (p === '/admin/events' && req.method === 'GET') {
    const r = need(); const since = Number(url.searchParams.get('since') || 0);
    return sendJson(res, 200, { seq: r.seq, virtual_now: vnowIso(r), events: r.log.filter((e) => e.seq > since),
      orders: r.orders.map(({ order_id, kind, build_complete, change_live, questions }) => ({ order_id, kind, build_complete, change_live, questions })) });
  }
  if (p === '/admin/close' && req.method === 'POST') {
    const r = need(); r.closed = true; r.clock = { base_virtual: vnowMs(r), base_real: Date.now(), speed: 0 };
    return sendJson(res, 200, { ok: true });
  }
  if (p === '/admin/drop' && req.method === 'POST') {
    const r = need(); tokens.delete(r.tokens.factory); tokens.delete(r.tokens.app); runs.delete(r.run_id);
    return sendJson(res, 200, { ok: true });
  }
  return sendJson(res, 404, { error: 'not found' });
}

async function handleMcp(req, res, body) {
  const m = /^Bearer\s+(.+)$/i.exec(req.headers.authorization || '');
  const t = m && tokens.get(m[1].trim());
  const run = t && runs.get(t.run_id);
  if (!run || Date.parse(run.expires_at) < Date.now()) {
    res.writeHead(401, { 'content-type': 'application/json', 'www-authenticate': 'Bearer' });
    return res.end(JSON.stringify({ jsonrpc: '2.0', error: { code: -32001, message: 'unauthorized' }, id: null }));
  }
  if (req.method !== 'POST') {
    res.writeHead(405, { allow: 'POST' });
    return res.end();
  }
  let parsed;
  try { parsed = JSON.parse(body); } catch {
    return sendJson(res, 400, { jsonrpc: '2.0', error: { code: -32700, message: 'parse error' }, id: null });
  }
  const server = buildServer(run, t.kind);
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  res.on('close', () => { transport.close().catch(() => {}); server.close().catch(() => {}); });
  await server.connect(transport);
  await transport.handleRequest(req, res, parsed);
}

export function startWorld({ port = Number(process.env.SIM_WORLD_PORT || 7801), host = process.env.SIM_WORLD_HOST || '127.0.0.1', quiet = false } = {}) {
  const adminKey = process.env.SIM_ADMIN_KEY || null;
  const srv = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://x');
      const body = req.method === 'POST' ? await readBody(req) : '';
      if (url.pathname === '/mcp') return await handleMcp(req, res, body);
      if (url.pathname === '/health') return sendJson(res, 200, { ok: true, runs: runs.size });
      if (adminKey && req.headers['x-sim-admin'] !== adminKey) return sendJson(res, 403, { error: 'admin key required' });
      if (url.pathname === '/state') {
        const run = runs.get(url.searchParams.get('run'));
        if (!run) return sendJson(res, 404, { error: 'unknown run' });
        return sendJson(res, 200, dumpRun(run, { withLog: url.searchParams.get('log') !== '0' }));
      }
      if (url.pathname.startsWith('/admin/')) return await handleAdmin(req, res, url, body);
      sendJson(res, 404, { error: 'not found' });
    } catch (e) {
      if (!res.headersSent) sendJson(res, 400, { error: e.message });
      else res.end();
    }
  });
  return new Promise((resolve, reject) => {
    srv.once('error', reject);
    srv.listen(port, host, () => {
      if (!quiet) console.log(`[world] Halden Trail world on http://${host}:${port}/mcp`);
      resolve({ server: srv, url: `http://${host}:${port}`, close: () => new Promise((r) => { srv.closeAllConnections?.(); srv.close(() => r()); }) });
    });
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  startWorld().catch((e) => { console.error(e); process.exit(1); });
}
