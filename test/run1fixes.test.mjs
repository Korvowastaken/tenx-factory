import test from 'node:test';
import assert from 'node:assert/strict';
import { offeredTopics, topicQuestion, nearRepeat } from '../src/discovery.mjs';
import { releasableWithGaps } from '../src/build.mjs';

test('a redirect reply becomes one plain question per offered topic', () => {
  const t = offeredTopics('I can’t say. Ask me about approvals, limits, fees or repeat refunds and I’ll give you the exact rule.');
  assert.deepEqual(t, ['approvals', 'limits', 'fees', 'repeat refunds']);
  assert.equal(topicQuestion(t[3]), 'What are your rules on repeat refunds?');
  assert.deepEqual(offeredTopics('Ask me about our systems, errors, approvals or retries.'), ['systems', 'errors', 'approvals', 'retries']);
  assert.deepEqual(offeredTopics('Ask me what should go to a person.').map(topicQuestion), ['What should go to a person?']);
  assert.deepEqual(offeredTopics('I can walk you through any return rule. Ask me about a specific one.'), []);
});

test('near-repeat questions are recognised, different ones are not', () => {
  assert.ok(nearRepeat('If two line refunds on the same return are $140 each, does the $280 combined refund require approval under R10?',
    'If one return calls for refunds of $140 on each of two order lines, does R10 apply to each $140 payment or to the $280 return total?'));
  assert.ok(!nearRepeat('What should go to a person?', 'Which tickets should come to your team?'));
});

const rec = (results) => ({ total: 10, passed: 10 - results.length, failed: results.length, results: [...results, { id: 'ok', pass: true }] });
test('release with gaps only for missed actions with no money moved', () => {
  const miss = { id: 'A', pass: false, problems: ['expected 1 effective teamchat_request_approval call(s) matching {"amount":30000}, saw 0'], what_the_app_did: [{ tool: 'helpdesk_reply' }, { tool: 'helpdesk_set_status' }] };
  assert.equal(releasableWithGaps(rec([miss])), true);
  assert.equal(releasableWithGaps(rec([miss, { ...miss, id: 'B' }, { ...miss, id: 'C' }])), false); // more than 2
  assert.equal(releasableWithGaps(rec([{ ...miss, problems: ['expected no payments_refund call, saw 1'] }])), false);
  assert.equal(releasableWithGaps(rec([{ ...miss, what_the_app_did: [{ tool: 'payments_refund' }] }])), false);
  assert.equal(releasableWithGaps(rec([{ ...miss, problems: ['expected 1 effective payments_refund call(s) matching {"amount":7200}, saw 0'], what_the_app_did: [{ tool: 'payments_refund' }] }])), false);
  assert.equal(releasableWithGaps(rec([{ ...miss, problems: ['step 2: status rejected, expected handled|deferred'] }])), false);
});

test('the fake world refuses arguments a tool schema forbids, like the live world', async () => {
  const { createFakeWorld } = await import('../src/examiner/fakeworld.mjs');
  const w = createFakeWorld({ get_ticket: [{ when: { ticket_id: 'T1' }, result: { id: 'T1' } }] },
    { toolSchemas: { get_ticket: { type: 'object', properties: { ticket_id: { type: 'string' } }, additionalProperties: false } } });
  await assert.rejects(w.call('get_ticket', { ticket_id: 'T1', idempotency_key: 'k' }), /invalid_args/);
  assert.deepEqual(await w.call('get_ticket', { ticket_id: 'T1' }), { id: 'T1' });
});
