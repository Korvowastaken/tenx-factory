import test from 'node:test';
import assert from 'node:assert/strict';
import { tolerant } from '../kit/fields.mjs';

test('tolerant answers a missing field from the one with the same meaning', () => {
  const o = tolerant({ order_number: 'HT-1', delivered_on: '2026-12-08', shipping_refunded: 0,
    lines: [{ refunded: 150, line_id: 'L1', price_paid: 18000 }] });
  assert.equal(o.delivery_date, '2026-12-08');
  assert.equal(o.lines[0].already_refunded, 150);
  assert.equal(o.lines[0].price_paid, 18000);
  assert.equal(o.refunded, undefined); // shipping_refunded means something else
  assert.equal(o.order_id, undefined);
  assert.ok('delivery_date' in o);
  assert.deepEqual(Object.keys(o), ['order_number', 'delivered_on', 'shipping_refunded', 'lines']);
  assert.equal(JSON.stringify(o), JSON.stringify({ order_number: 'HT-1', delivered_on: '2026-12-08', shipping_refunded: 0, lines: [{ refunded: 150, line_id: 'L1', price_paid: 18000 }] }));
});

test('unwrap returns a Sim Hours response and throws its errors', async () => {
  const { unwrap } = await import('../kit/world.mjs');
  assert.deepEqual(unwrap('t', { ok: true, data: { status: 'ok', replayed: false, response: { a: 1 }, tool: 't' }, error: null, grade: null }), { a: 1 });
  assert.throws(() => unwrap('payments_get', { ok: true, data: { status: 'error', replayed: false, response: { error: 'order_unknown' } }, error: null, grade: null }), /order_unknown/);
  assert.deepEqual(unwrap('view', { ok: true, data: { personas: [] }, error: null, grade: null }), { personas: [] });
  assert.deepEqual(unwrap('x', { order_number: 'A' }), { order_number: 'A' });
});

// The live Halden payments_get_order answer (run 1 debrief, HO-102): a wrapper and lines keyed by line id.
const LIVE_ORDER = { order: { customer: 'cust-102', delivered_on: '2026-11-28', dispute_open: false, email: 'blake.diaz@example.com', gift: false, id: 'HO-102',
  lines: { L1: { credited: 0, final_sale: false, line_id: 'L1', list_price: 42000, name: 'Two-person tent', paid: 42000, parts: [], qty: 1, refunded: 0, remaining: 42000, sku: 'tent-2p' } } } };

test('tolerant reads a live wrapped order with id-keyed lines like a list', () => {
  const res = tolerant(JSON.parse(JSON.stringify(LIVE_ORDER)), 'order');
  for (const order of [res, res.order]) {
    assert.equal(order.delivered_on, '2026-11-28');
    assert.ok(Array.isArray(order.lines));
    assert.equal(order.lines.length, 1);
    assert.equal(order.lines.filter(l => l.remaining > 0)[0].sku, 'tent-2p');
    assert.equal(order.lines.find(l => l.line_id === 'L1').paid, 42000);
    assert.equal(order.lines[0].already_refunded, 0);
    assert.equal(order.lines.L1.name, 'Two-person tent');
    assert.deepEqual(Object.keys(order.lines), ['L1']);
    assert.equal(Object.values(order.lines).length, 1);
    assert.equal(Object.entries(order.lines)[0][0], 'L1');
    assert.deepEqual([...order.lines].map(l => l.line_id), ['L1']);
    assert.equal((order.lines || order.items || []).reduce((s, l) => s + l.paid, 0), 42000);
  }
  assert.equal(res.delivery_date, '2026-11-28');
});

test('tolerant answers the tool noun on a record without the wrapper, and leaves plain records alone', () => {
  const flat = tolerant({ customer: 'C-1', lines: [{ line_id: 'L1', paid: 5000 }] }, 'order');
  assert.equal(flat.order.lines[0].paid, 5000);
  assert.equal(flat.order.order.customer, 'C-1');
  assert.equal(tolerant({ customer: 'C-1' }).order, undefined);
  // Not a keyed collection: values are not records named by their key.
  const meta = tolerant({ totals: { a: { x: 1 }, b: { x: 2 } } });
  assert.ok(!Array.isArray(meta.totals));
  assert.equal(JSON.stringify(tolerant({ a: { b: 1 } })), '{"a":{"b":1}}');
});
