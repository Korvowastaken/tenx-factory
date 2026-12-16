import test from 'node:test';
import assert from 'node:assert/strict';
import { loosenCheck } from '../src/examiner.mjs';

test('loosenCheck relaxes reply counts and free phrases but keeps money', () => {
  const check = { id: 'C1', expect: { calls: [
    { tool: 'helpdesk.reply', args: { body: { $contains: ['final sale', 'R4', 'Thanks, Halden'] } } },
    { tool: 'helpdesk.add_note', count: 0, args: {} },
    { tool: 'payments.refund', count: 1, args: { amount_cents: 1250 } },
  ] } };
  const out = loosenCheck(check, { replies: { sign_off: 'Thanks, Halden' } });
  assert.deepEqual(out.expect.calls[0], { tool: 'helpdesk.reply', at_least: 1, args: { body: { $contains: ['R4', 'Thanks, Halden'] } } });
  assert.deepEqual(out.expect.calls[1], check.expect.calls[1]);
  assert.deepEqual(out.expect.calls[2], check.expect.calls[2]);
});
