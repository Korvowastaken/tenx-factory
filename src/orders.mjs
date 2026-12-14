// submit_order / order_status. Orders are stored first, answered at once, and worked in the background.
// The same order_id twice is one order. Builds run one at a time (memory); a change order jumps the queue.
import { orders, products } from './store.mjs';
import { runNewProduct, runChange, newProductId } from './build.mjs';
import { BudgetExceeded } from './guards.mjs';
import { appendJsonl } from './records.mjs';
import { log } from './log.mjs';

const queue = [];
let running = false;

export async function submitOrder(args) {
  const existing = orders.get(args.order_id);
  if (existing) return { accepted: true, product_id: existing.product_id, message: `order ${args.order_id} already received (state ${existing.state})` };
  const kind = args.kind === 'change' ? 'change' : 'new_product';
  if (kind === 'change' && !products.get(args.product_id || '')) {
    return { accepted: false, product_id: args.product_id ?? null, message: `unknown product_id ${args.product_id}` };
  }
  const product_id = kind === 'change' ? args.product_id : newProductId(args);
  const o = orders.insert({ ...args, kind, product_id });
  appendJsonl('orders/orders.jsonl', { ts: new Date().toISOString(), order_id: o.order_id, run_id: o.run_id, kind, product_id, client_name: o.client_name, virtual_now: o.virtual_now, request_text: o.request_text, has_model_gateway: !!args.model_gateway });
  enqueue(o.order_id, kind === 'change');
  return { accepted: true, product_id, message: kind === 'change' ? 'change accepted; building it beside the live version' : 'order accepted; discovery starts now' };
}

export function orderStatus(order_id) {
  const o = orders.get(order_id);
  if (!o) return { order_id, state: 'failed', stage: 'unknown', note: 'unknown order_id', release: null };
  return { order_id, state: o.state, stage: o.stage, note: o.note, release: o.release_json ? JSON.parse(o.release_json) : null };
}

function enqueue(orderId, urgent) {
  if (urgent) queue.unshift(orderId); else queue.push(orderId);
  setImmediate(pump);
}

async function pump() {
  if (running) return;
  const id = queue.shift();
  if (!id) return;
  running = true;
  const o = orders.get(id);
  try {
    if (o.kind === 'change') await runChange(o); else await runNewProduct(o);
  } catch (e) {
    const note = e instanceof BudgetExceeded ? `stopped: ${e.message}` : `failed: ${String(e?.message || e).slice(0, 300)}`;
    orders.update(id, { state: 'failed', note });
    log('order.failed', { order: id, error: String(e?.stack || e).slice(0, 1500) });
  } finally {
    running = false;
    setImmediate(pump);
  }
}

/** After a restart, orders that were mid-build are resumed from the start of their flow. */
export function resumePending() {
  for (const o of orders.pending()) { log('order.resume', { order: o.order_id, state: o.state }); enqueue(o.order_id, o.kind === 'change'); }
}
