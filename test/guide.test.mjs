// src/guide.mjs: edge cases from the mold alone.
import test from 'node:test';
import assert from 'node:assert/strict';
import { builderGuide } from '../src/guide.mjs';

const mold = {
  parameters: [
    { name: 'refund_window_end', value: 30, unit: 'calendar days from delivery' },
    { name: 'approval_limit', value: 250, unit: 'dollars' },
    { name: 'return_history_limit', value: 3, unit: 'returns' },
    { name: 'retry_initial_delay', value: 2, unit: 'seconds' },
  ],
  rules: [
    { id: 'R1', title: 'Refund window', parameters: ['refund_window_end'] },
    { id: 'R10', title: 'Approval', parameters: ['approval_limit'] },
    { id: 'R11', title: 'Review', parameters: ['return_history_limit'] },
    { id: 'R14', title: 'Retry', parameters: ['retry_initial_delay'] },
  ],
  approval: { limit: 250, inclusive_limit_needs_approval: false },
  services: [{ tool: 'payments_refund', money_field: 'amount' }],
  delivery_kinds: [{ kind: 'ticket.created' }, { kind: 'approval.decided' }],
};

test('boundaries per rule, by kind of parameter', () => {
  const g = builderGuide(mold).join('\n');
  assert.match(g, /R1 .*day 30 and day 31/);
  assert.match(g, /R10 .*exactly at \{approval_limit\} and one cent above/);
  assert.match(g, /R11 .*exactly at \{return_history_limit\} and one above/);
  assert.doesNotMatch(g, /R14/);
  assert.match(g, /goes ahead without approval/);
  assert.match(g, /payments_refund/);
  assert.match(g, /ticket\.created, approval\.decided/);
});
