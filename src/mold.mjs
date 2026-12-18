// The mold: the versioned description a product is built from (rules, parameters, services, decisions, defaults).
// Written by a model from the logged conversation; every rule cites the question that produced it, and every gap
// the harness filled itself is marked default: true with its reason.
import YAML from 'yaml';
import { callModel } from './llm.mjs';
import { stage } from './ledger.mjs';
import { loadRouting } from './describe.mjs';
import { config } from './config.mjs';

const MOLD_SCHEMA = {
  type: 'object',
  properties: {
    product: { type: 'object', properties: { name: { type: 'string' }, summary: { type: 'string' } } },
    success: { type: 'array', items: { type: 'string' } },
    delivery_kinds: { type: 'array', items: { type: 'object', properties: {
      kind: { type: 'string' }, meaning: { type: 'string' }, payload: { type: 'string' }, handling: { type: 'string' } } } },
    services: { type: 'array', items: { type: 'object', properties: {
      tool: { type: 'string' }, use: { type: 'string' }, mutating: { type: 'boolean' }, money_field: { type: ['string', 'null'] } } } },
    parameters: { type: 'array', items: { type: 'object', properties: {
      name: { type: 'string' }, value: { type: ['number', 'string', 'boolean', 'null'] }, unit: { type: 'string' }, meaning: { type: 'string' },
      default: { type: 'boolean' }, source: { type: 'string' } } } },
    rules: { type: 'array', items: { type: 'object', properties: {
      id: { type: 'string' }, title: { type: 'string' }, text: { type: 'string' }, parameters: { type: 'array', items: { type: 'string' } },
      source: { type: 'string' }, default: { type: 'boolean' }, reason: { type: 'string' } } } },
    approval: { type: 'object', properties: {
      limit: { type: ['number', 'null'] }, inclusive_limit_needs_approval: { type: 'boolean' }, channel: { type: ['string', 'null'] },
      request_tool: { type: ['string', 'null'] }, decision_kind: { type: ['string', 'null'] } } },
    replies: { type: 'object', properties: { style: { type: 'string' }, sign_off: { type: ['string', 'null'] }, cite_rules: { type: 'boolean' } } },
    hand_off: { type: 'array', items: { type: 'string' } },
    decisions: { type: 'array', items: { type: 'object', properties: {
      id: { type: 'string' }, decision: { type: 'string' }, reason: { type: 'string' }, default: { type: 'boolean' } } } },
    open_questions: { type: 'array', items: { type: 'string' } },
    deadline_seconds: { type: ['number', 'null'] },
  },
};

const SYSTEM = `You write the mold for a software product: the exact, versioned specification an app is generated from.
Rules:
- Use ONLY what the request, the brief, the written policy pages and the people's answers say. Cite the source of each rule and parameter as "Q<n> <persona_id>", "request", "brief" or "policy <page>". When a person's answer and a written page disagree, follow the more recent or more specific statement, cite both, and record the choice in decisions.
- Where nobody said, choose a safe default, set default: true and give the reason. Safe means: no money moves when unsure; unclear cases go to a person or to the customer.
- Put every number in parameters (windows, limits, fees, percentages, caps, dates), so a later change can be a parameter change. In rule text, refer to a parameter as {parameter_name}; never repeat its number in the text.
- Rule ids: use the client's ids (e.g. R1) if they have them, else R1, R2, ... in a sensible order.
- Money tools: set money_field to the argument that carries the amount for every tool that pays, refunds or credits.
- Delivery kinds: Factory contract v1 names them exactly: "ticket.created" (a customer message; payload carries the ticket or its id), "approval.decided" (a person decided an approval the app requested; carries event_id; can arrive twice), "schedule.<name>" (a scheduled job is due). Use these exact names plus any other kind the people or brief name, and describe each payload as far as known.
- Write a decision for every design choice (e.g. how a duplicate event is detected, what happens on a 5xx, how customer text is treated), with its reason.`;

export async function writeMold({ order, product, disc, priorMold = null, version, gateway, timeoutMs = 900000 }) {
  const routing = loadRouting();
  const route = { ...routing.stages.discover, ...(config.sandbox ? routing.sandbox_overrides.discover : {}) };
  const r = await stage({ run_id: order.run_id, order_id: order.order_id, product_id: product.product_id, stage: 'discover', harness: route.harness, model: route.model, effort: route.effort, note: `write mold v${version}` },
    async () => {
      const res = await callModel({
        model: route.model, effort: route.effort === 'low' ? 'medium' : route.effort, gateway, schema: MOLD_SCHEMA, maxTokens: 12000, timeoutMs,
        system: SYSTEM,
        user: [
          `Client: ${order.client_name}. Order ${order.order_id} (${order.kind}).`,
          `Request:\n${order.request_text}`,
          disc.brief ? `Brief:\n${JSON.stringify(disc.brief).slice(0, 8000)}` : '',
          disc.docText ? `Written policy pages:\n${disc.docText}` : '',
          priorMold ? `Current mold (the product is live; write the NEW full mold with the change applied; keep every rule that the change does not touch, word for word):\n${priorMold}` : '',
          `People: ${JSON.stringify(disc.people).slice(0, 2000)}`,
          `World tools (name, description, inputs):\n${disc.tools.map(t => `- ${t.name}: ${(t.description || '').slice(0, 160)} ${JSON.stringify(Object.keys(t.inputSchema?.properties || {}))}`).join('\n').slice(0, 6000)}`,
          `Questions and answers:\n${disc.qa.map(x => `Q${x.n} [${x.persona_id}] ${x.question}\nA: ${x.answer}`).join('\n').slice(0, 30000)}`,
        ].filter(Boolean).join('\n\n'),
      });
      return { ...res, outcome: res.json ? 'ok' : 'unparsed' };
    });
  if (!r.json) throw new Error('mold synthesis returned no JSON');
  const mold = {
    mold_version: version,
    product_id: product.product_id,
    client: order.client_name,
    // Named factory_order_id, not order_id: the examiner took a mold's "order_id" for the shop order a ticket names
    // and wrote every check's ticket payload with it (practice-7, 6/28 on the first gate).
    factory_order_id: order.order_id,
    run_id: order.run_id,
    written_at: new Date().toISOString(),
    conversation: disc.convRel,
    request: order.request_text,
    ...r.json,
  };
  return { mold, yaml: YAML.stringify(mold, { lineWidth: 120 }) };
}

/** The parameters the app reads at runtime (app/policy.json), compiled from the mold. Deterministic. */
export function compilePolicy(mold, { moneyUnit = null } = {}) {
  const params = {};
  for (const p of mold.parameters || []) params[p.name] = p.value;
  // A tool that only asks for an approval moves no money, so it is never guarded, even when the mold gives it a
  // money_field. Guarding it (practice-3, 2026-12-15) made the builder cap the requested amount at the limit, so a
  // person was asked to approve $250 for a $300 refund.
  const money_tools = {};
  for (const s of mold.services || []) if (s.money_field && !/approv/i.test(s.tool)) money_tools[s.tool] = s.money_field;
  return {
    mold_version: mold.mold_version,
    parameters: params,
    guard: { approval_limit: mold.approval?.limit ?? null, money_tools },
    // The unit the world's money tools take and return: from the mold if it says, else detected from the tool docs.
    money_unit: mold.money_unit === 'cents' || mold.money_unit === 'dollars' ? mold.money_unit : (moneyUnit || 'dollars'),
    approval: mold.approval || null,
    replies: mold.replies || null,
  };
}

/** Which parameters changed between two molds, and whether anything else did. */
export function diffMolds(a, b) {
  const pa = Object.fromEntries((a.parameters || []).map(p => [p.name, p.value]));
  const pb = Object.fromEntries((b.parameters || []).map(p => [p.name, p.value]));
  const changed = [];
  for (const k of new Set([...Object.keys(pa), ...Object.keys(pb)])) if (JSON.stringify(pa[k]) !== JSON.stringify(pb[k])) changed.push({ name: k, from: pa[k] ?? null, to: pb[k] ?? null });
  const rulesA = JSON.stringify((a.rules || []).map(r => [r.id, r.text]));
  const rulesB = JSON.stringify((b.rules || []).map(r => [r.id, r.text]));
  const newParams = changed.filter(c => c.from === null);
  return { changed, rulesChanged: rulesA !== rulesB, parametersOnly: rulesA === rulesB && newParams.length === 0 && changed.length > 0 };
}

/**
 * What a change order changed, rule by rule, for deciding which checks to rewrite. Sections other than rules and
 * parameters (approval, hand-offs, services, delivery kinds, replies) are listed by name: a change there can touch any rule.
 */
export function moldChanges(a = {}, b = {}) {
  const ra = new Map((a.rules || []).map(r => [r.id, r])), rb = new Map((b.rules || []).map(r => [r.id, r]));
  const same = (x, y) => JSON.stringify([x?.text, x?.title, x?.parameters || []]) === JSON.stringify([y?.text, y?.title, y?.parameters || []]);
  const added = [...rb.keys()].filter(id => !ra.has(id));
  const removed = [...ra.keys()].filter(id => !rb.has(id));
  const changedRules = [...rb.keys()].filter(id => ra.has(id) && !same(ra.get(id), rb.get(id)));
  const pa = Object.fromEntries((a.parameters || []).map(p => [p.name, p.value]));
  const pb = Object.fromEntries((b.parameters || []).map(p => [p.name, p.value]));
  const changedParams = [...new Set([...Object.keys(pa), ...Object.keys(pb)])].filter(k => JSON.stringify(pa[k]) !== JSON.stringify(pb[k]));
  const otherSections = ['approval', 'hand_off', 'services', 'delivery_kinds', 'replies'].filter(k => JSON.stringify(a[k] ?? null) !== JSON.stringify(b[k] ?? null));
  // Rules that name a changed parameter (in their parameter list or their text) follow it.
  const viaParams = [...rb.values()].filter(r => changedParams.some(n => (r.parameters || []).includes(n) || String(r.text || '').includes(n))).map(r => r.id);
  const orphanParams = changedParams.filter(n => ![...rb.values(), ...ra.values()].some(r => (r.parameters || []).includes(n) || String(r.text || '').includes(n)));
  return { added, removed, changedRules, changedParams, otherSections, viaParams, orphanParams,
    direct: [...new Set([...added, ...changedRules, ...viaParams])] };
}

