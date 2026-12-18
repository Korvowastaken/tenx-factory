// submit_order / order_status. Orders are stored first, answered at once, and worked in the background.
// The same order_id twice is one order. Builds run one at a time (memory); a change order jumps the queue.
import { orders, products } from './store.mjs';
import { runNewProduct, runChange, newProductId } from './build.mjs';
import { BudgetExceeded } from './guards.mjs';
import { appendJsonl } from './records.mjs';
import { log } from './log.mjs';

const queue = [];
let running = false;
let current = null;

// The answer depends only on the order, so a repeat of the same order_id gets the first answer word for word.
const acceptedMessage = kind => kind === 'change' ? 'change accepted; building it beside the live version' : 'order accepted; discovery starts now';
const isUrl = s => { try { return /^https?:$/.test(new URL(String(s)).protocol); } catch { return false; } };

export async function submitOrder(args) {
  let existing = orders.get(args.order_id);
  // Sim Hours reuses order ids across runs ("check-order-1" in every contract check, 2026-12-16): the same id from
  // another run is a new order. The old one is kept as <order_id>@<its run_id>.
  if (existing && args.run_id && existing.run_id && existing.run_id !== args.run_id) {
    const kept = `${existing.order_id}@${existing.run_id}`;
    orders.rename(existing.order_id, kept);
    // Its build, if still going, stops at its next state change; never resume it after a restart.
    if (!['live', 'failed'].includes(existing.state)) orders.update(kept, { state: 'failed', note: `superseded by run ${args.run_id}` });
    log('order.id_reused', { order: args.order_id, old_run: existing.run_id, run: args.run_id });
    existing = null;
  }
  if (existing) return { accepted: true, product_id: existing.product_id, message: acceptedMessage(existing.kind) };
  const kind = args.kind === 'change' ? 'change' : 'new_product';
  if (kind === 'change' && !products.get(args.product_id || '')) {
    return { accepted: false, product_id: args.product_id ?? null, message: `unknown product_id ${args.product_id}` };
  }
  const product_id = kind === 'change' ? args.product_id : newProductId(args);
  const o = orders.insert({ ...args, kind, product_id });
  // Sim Hours' contract check sends placeholder values (world.mcp_url "check-..."): accept, build nothing.
  if (!isUrl(args.world?.mcp_url)) {
    orders.update(o.order_id, { state: 'failed', stage: 'intake', note: 'world.mcp_url is not a URL; nothing was built' });
    log('order.not_built', { order: o.order_id, reason: 'world.mcp_url is not a URL' });
    return { accepted: true, product_id, message: acceptedMessage(kind) };
  }
  // A new run's order supersedes every unfinished order from earlier runs: their runs have ended, and the pump works one
  // order at a time (a contract check's leftover change blocked Halden run 3's order, 2026-12-16).
  if (kind === 'new_product' && args.run_id) {
    for (const p of orders.pending()) {
      if (p.order_id === o.order_id || !p.run_id || p.run_id === args.run_id) continue;
      orders.update(p.order_id, { state: 'failed', note: `superseded by run ${args.run_id}` });
      log('order.superseded', { order: p.order_id, old_run: p.run_id, run: args.run_id });
    }
  }
  appendJsonl('orders/orders.jsonl', { ts: new Date().toISOString(), order_id: o.order_id, run_id: o.run_id, kind, product_id, client_name: o.client_name, virtual_now: o.virtual_now, request_text: o.request_text, has_model_gateway: !!args.model_gateway });
  enqueue(o.order_id, kind === 'change');
  return { accepted: true, product_id, message: acceptedMessage(kind) };
}

// Exactly the contract's fields, all strings (Sim Hours refused nulls and extra fields, code output_schema, 2026-12-15).
// release is the released version, or "" before there is one.
export function orderStatus(order_id) {
  const o = orders.get(order_id);
  if (!o) return { state: 'failed', stage: 'unknown', note: 'unknown order_id', release: '' };
  let release = '';
  try { release = o.release_json ? String(JSON.parse(o.release_json).version || '') : ''; } catch {}
  return { state: o.state || 'queued', stage: o.stage || '', note: o.note || '', release };
}

function enqueue(orderId, urgent) {
  // An order arriving while the startup resume runs was queued twice and built again after going live (contract check, 2026-12-18).
  if (queue.includes(orderId) || current === orderId) return;
  if (urgent) queue.unshift(orderId); else queue.push(orderId);
  setImmediate(pump);
}

async function pump() {
  if (running) return;
  const id = queue.shift();
  if (!id) return;
  running = true; current = id;
  const o = orders.get(id);
  if (!o || o.state === 'failed') { running = false; current = null; setImmediate(pump); return; }
  try {
    if (o.kind === 'change') await runChange(o); else await runNewProduct(o);
  } catch (e) {
    const note = e instanceof BudgetExceeded ? `stopped: ${e.message}` : `failed: ${String(e?.message || e).slice(0, 300)}`;
    orders.updateRun(o, { state: 'failed', note });
    log('order.failed', { order: id, error: String(e?.stack || e).slice(0, 1500) });
  } finally {
    running = false; current = null;
    setImmediate(pump);
  }
}

/** After a restart, orders that were mid-build are resumed from the start of their flow. */
export function resumePending() {
  for (const o of orders.pending()) { log('order.resume', { order: o.order_id, state: o.state }); enqueue(o.order_id, o.kind === 'change'); }
}
