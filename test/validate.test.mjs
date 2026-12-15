import test from 'node:test';
import assert from 'node:assert/strict';
import { validateFixtures } from '../src/examiner.mjs';

const ticket = id => ({ status: 'open', ticket_id: id, customer_email: 'a@x.test', subject: 's', body: 'Order PR-1.', created_at: '2026-12-15T09:00:00Z' });

test('a check whose delivered ticket is not in its own world data is dropped', () => {
  const c = { id: 'C1', rules: ['R1'], world: { helpdesk_get_ticket: [{ when: { ticket_id: 'PT-1' }, result: ticket('PT-1') }] },
    steps: [{ delivery: { kind: 'ticket.created', payload: { ticket_id: 'T-9' } } }], expect: { calls: [] } };
  const r = validateFixtures([c], null);
  assert.equal(r.kept.length, 0);
  assert.match(r.dropped[0].reason, /T-9/);
});

test('a consistent check is kept, and ids expected not to be acted on are ignored', () => {
  const c = { id: 'C2', rules: ['R1'], world: { helpdesk_get_ticket: [{ when: { ticket_id: 'PT-1' }, result: ticket('PT-1') }], payments_get_order: [{ when: { order_number: 'PR-1' }, result: { order_number: 'PR-1' } }] },
    steps: [{ delivery: { kind: 'ticket.created', payload: { ticket_id: 'PT-1' } } }],
    expect: { calls: [{ tool: 'payments_refund', args: { order_number: 'PR-1', amount: 5 } }, { tool: 'payments_refund', args: { order_number: 'PR-404' }, count: 0 }] } };
  assert.equal(validateFixtures([c], null).kept.length, 1);
});
