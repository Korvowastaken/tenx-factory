import test from 'node:test';
import assert from 'node:assert/strict';
import { looseMatch, createFakeWorld } from '../src/examiner/fakeworld.mjs';

test('$contains matches text inside a string field', () => {
  assert.equal(looseMatch({ body: { $contains: ['R2'] } }, { body: 'Policy R1, R2.' }), true);
  assert.equal(looseMatch({ body: { $contains: ['R5'] } }, { body: 'Policy R1, R2.' }), false);
});
test('numbers compare to the cent, strings ignore case', () => {
  assert.equal(looseMatch({ amount: 172 }, { amount: 172.004 }), true);
  assert.equal(looseMatch({ amount: 172 }, { amount: 171.99 }), false);
  assert.equal(looseMatch({ status: 'Solved' }, { status: 'solved' }), true);
});
test('$any and $exists', () => {
  assert.equal(looseMatch({ s: { $any: ['a', 'b'] } }, { s: 'b' }), true);
  assert.equal(looseMatch({ s: { $exists: false } }, {}), true);
});
test('a repeated idempotency key changes nothing twice', async () => {
  const w = createFakeWorld({});
  await w.call('payments_refund', { amount: 10, idempotency_key: 'k1' });
  await w.call('payments_refund', { amount: 10, idempotency_key: 'k1' });
  assert.equal(w.effective.length, 1);
});
test('an unfixtured search answers with the sample emptied', async () => {
  const w = createFakeWorld({}, { samples: { payments_find_orders: [{ args: {}, result: { result: { email: 'x', orders: [{ n: 1 }] } } }] } });
  assert.deepEqual(await w.call('payments_find_orders', { email: 'y' }), { email: 'x', orders: [] });
});

test('a spent error fixture gives way to the next matching fixture, and transient errors are retried', async () => {
  const w = createFakeWorld({ payments_get_order: [
    { when: { order_number: 'PR-1' }, error: '503 Service Unavailable', fail_times: 1 },
    { when: { order_number: 'PR-1' }, result: { order_number: 'PR-1', lines: [] } },
  ] });
  const r = await w.call('payments_get_order', { order_number: 'PR-1' });
  assert.equal(r.order_number, 'PR-1');
  assert.equal(w.calls.length, 2);
});

test('a permanent error is not retried', async () => {
  const w = createFakeWorld({ payments_refund: [{ when: {}, error: 'card declined' }] });
  await assert.rejects(() => w.call('payments_refund', { amount: 1, idempotency_key: 'k' }));
  assert.equal(w.calls.length, 1);
});
