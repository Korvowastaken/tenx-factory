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
