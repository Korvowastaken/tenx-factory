import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { isMoneyTool, amountRules, amountSuspects, wholeAmounts, reviewWithRetry } from '../src/checkquality.mjs';
import { releasableWithGaps } from '../src/build.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const subMold = {
  services: [{ tool: 'ledger_adjust', money_field: 'amount_cents' }, { tool: 'ops_request_signoff', money_field: 'amount_cents' }],
  approval: { request_tool: 'ops_request_signoff' },
  parameters: [{ name: 'restocking', value: 15, unit: '%', meaning: 'taken off opened items' }, { name: 'window_days', value: 30, unit: 'days' }],
  rules: [
    { id: 'R1', text: 'Returns are accepted within 30 days of delivery.', parameters: ['window_days'] },
    { id: 'R2', text: 'Opened items are returned less the restocking share.', parameters: ['restocking'] },
    { id: 'R3', text: 'A label fee of $8 is deducted unless we were at fault.' },
  ],
};

test('money tools come from the mold first, the name pattern only for tools it missed', () => {
  assert.equal(isMoneyTool('ledger_adjust', subMold), true);          // no money word in the name, declared by the mold
  assert.equal(isMoneyTool('ledger_adjust', null), false);
  assert.equal(isMoneyTool('ops_request_signoff', subMold), false);   // the approval tool moves no money
  assert.equal(isMoneyTool('payments_refund', subMold), true);        // fallback pattern
  assert.equal(isMoneyTool('teamchat_request_approval', null), false);
});

test('rules that change an amount are found by their words or their parameters, windows are not', () => {
  assert.deepEqual(amountRules(subMold).map(r => r.id), ['R2', 'R3']);
  assert.deepEqual(amountRules({ rules: [{ id: 'R1', text: 'Refund within 30 days, no more than one per order.' }] }), []);
  assert.deepEqual(amountRules({ rules: [{ id: 'P', text: 'Skipped weeks are pro-rated on the next bill.' }] }).map(r => r.id), ['P']);
});

const check = (amount, extra = {}) => ({
  id: 'C1', world: { orders_get: [{ when: {}, result: { order: { paid: 10000, lines: [{ price: 4000, qty: 2 }, { price: 2000 }] } } }] },
  expect: { calls: [{ tool: 'payments_refund', args: { order_id: 'O1', amount } }] }, ...extra,
});

test('a payment equal to a whole fixture amount is flagged while amount rules exist', () => {
  assert.equal(wholeAmounts(check(1)).get(10000), 'paid');
  assert.equal(amountSuspects(check(10000), subMold).length, 1);
  assert.equal(amountSuspects(check(9200), subMold).length, 0);       // reduced amount: not flagged
  assert.equal(amountSuspects(check(10000), { rules: [{ id: 'R1', text: 'Refund within 30 days.' }] }).length, 0); // no amount rules: free
  // the sum of the order's lines counts as a whole amount too (2 x 4000 + 2000)
  const lines = check(10000); lines.world.orders_get[0].result.order.paid = 1;
  assert.equal(amountSuspects(lines, subMold)[0].field, 'sum of lines');
  // an approval request for the whole amount is flagged as well; a forbidden call is not
  assert.equal(amountSuspects(check(0, { expect: { calls: [{ tool: 'ops_request_signoff', args: { amount_cents: 10000 } }] } }), subMold).length, 1);
  assert.equal(amountSuspects(check(0, { expect: { calls: [{ tool: 'payments_refund', count: 0, args: { amount: 10000 } }] } }), subMold).length, 0);
});

test('a review that fails or leaves checks out is retried, then asked one check at a time', async () => {
  const checks = ['A', 'B', 'C', 'D'].map(id => ({ id }));
  const calls = [];
  const ask = async batch => {
    calls.push(batch.map(c => c.id).join(''));
    if (calls.length === 1) return [{ id: 'A', keep: true }, { id: 'B', keep: 'yes' }];   // partial, one malformed
    if (calls.length === 2) throw new Error('broken JSON');                              // the retry fails
    if (batch.length === 1 && batch[0].id === 'D') return null;                          // D never gets a verdict
    return [{ id: batch[0].id, keep: false, reason: 'wrong' }];
  };
  const { verdicts, unreviewed } = await reviewWithRetry(checks, ask, { batch: 6 });
  assert.deepEqual(calls, ['ABCD', 'BCD', 'B', 'C', 'D']);
  assert.deepEqual(verdicts.map(v => v.id).sort(), ['A', 'B', 'C']);
  assert.deepEqual(unreviewed.map(u => u.id), ['D']);
});

test('release with gaps uses the mold\'s money tools and every trial', () => {
  const miss = { id: 'A', pass: false, problems: ['expected 1 effective helpdesk_set_status call(s) matching {"status":"solved"}, saw 0'], what_the_app_did: [] };
  const rec = results => ({ total: 10, failed: results.filter(r => !r.waived).length, results });
  assert.equal(releasableWithGaps(rec([miss]), 2, subMold), true);
  assert.equal(releasableWithGaps(rec([{ ...miss, what_the_app_did: [{ tool: 'ledger_adjust' }] }]), 2, subMold), false);
  assert.equal(releasableWithGaps(rec([{ ...miss, tools_all: ['ledger_adjust'] }]), 2, subMold), false); // a later trial moved money
  assert.equal(releasableWithGaps(rec([miss, { ...miss, id: 'W', waived: true, problems: ['anything'] }]), 2, subMold), true);
});

// A tiny app on the real kit: it reads the message, then refunds. Run by the real check runner against a reader
// endpoint that is down, then up.
function makeApp() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cq-app-'));
  fs.cpSync(path.join(ROOT, 'kit'), path.join(dir, 'kit'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'app'));
  fs.writeFileSync(path.join(dir, 'app', 'policy.json'), JSON.stringify({ parameters: {}, guard: { approval_limit: null, money_tools: {} }, money_unit: 'cents' }));
  fs.writeFileSync(path.join(dir, 'app', 'logic.mjs'), `export async function handle(d, ctx) {
    const r = await ctx.read({ text: d.payload.text, schema: { type: 'object', properties: { wants_refund: { type: 'boolean' } } } });
    if (r?.wants_refund) await ctx.effect('payments_refund', { order_id: 'O1', amount: 500 }, { key: 'refund:O1' });
    return { status: 'handled', summary: 'ok' };
  }`);
  const checks = { checks: [{ id: 'K1', rules: ['R1'], money: false, world: {},
    steps: [{ delivery: { kind: 'ticket.created', payload: { text: 'please refund my order' } } }],
    expect: { calls: [{ tool: 'payments_refund', args: { order_id: 'O1', amount: 500 } }] } }] };
  const checksFile = path.join(dir, 'checks.json');
  fs.writeFileSync(checksFile, JSON.stringify(checks));
  return { dir, checksFile };
}
function runner(appDir, checksFile, port) {
  return new Promise((resolve, reject) => execFile(process.execPath, [path.join(ROOT, 'src', 'examiner', 'run-checks.mjs'), appDir, checksFile],
    { env: { ...process.env, HARNESS_URL: `http://127.0.0.1:${port}`, TENX_READER_RETRIES: '1', TENX_READER_RETRY_WAIT_MS: '10' }, timeout: 60000 },
    (e, out) => (e ? reject(e) : resolve(JSON.parse(out.trim().split('\n').pop())))));
}
function readerServer(answer) {
  return new Promise(resolve => {
    const srv = http.createServer((req, res) => { req.resume(); req.on('end', () => answer(res)); });
    srv.listen(0, '127.0.0.1', () => resolve(srv));
  });
}

test('a check that fails only while the reader is down is not judged; with the reader up it passes', async () => {
  const { dir, checksFile } = makeApp();
  const down = await readerServer(res => res.writeHead(500).end('{"error":"timeout"}'));
  try {
    const out = await runner(dir, checksFile, down.address().port);
    assert.equal(out.results[0].pass, false);
    assert.equal(out.results[0].not_judged, true);
    assert.ok(out.reader_failures >= 2);
  } finally { down.close(); }
  const up = await readerServer(res => res.writeHead(200, { 'content-type': 'application/json' }).end('{"value":{"wants_refund":true}}'));
  try {
    const out = await runner(dir, checksFile, up.address().port);
    assert.equal(out.results[0].pass, true);
    assert.equal(out.reader_failures, 0);
  } finally { up.close(); }
  // A valid null reading is an answer, not an outage: the check fails as a normal fault.
  const nil = await readerServer(res => res.writeHead(200, { 'content-type': 'application/json' }).end('{"value":null}'));
  try {
    const out = await runner(dir, checksFile, nil.address().port);
    assert.equal(out.results[0].pass, false);
    assert.equal(out.results[0].not_judged, undefined);
  } finally { nil.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});

import { moldChanges } from '../src/mold.mjs';
import { moldFor, affectedByChange } from '../src/examiner.mjs';

test('a mold change names the rules it touches, directly or through a parameter', () => {
  const a = { rules: [{ id: 'R1', text: 'Refunds within window_days.', parameters: ['window_days'] }, { id: 'R2', text: 'Gifts get credit.' }, { id: 'R3', text: 'Old rule.' }],
    parameters: [{ name: 'window_days', value: 30 }], approval: { limit: 250 } };
  const b = { rules: [{ id: 'R1', text: 'Refunds within window_days.', parameters: ['window_days'] }, { id: 'R2', text: 'Gifts get credit, not cash.' }, { id: 'R4', text: 'Post every refund.' }],
    parameters: [{ name: 'window_days', value: 14 }], approval: { limit: 250 } };
  const c = moldChanges(a, b);
  assert.deepEqual(c.direct.sort(), ['R1', 'R2', 'R4']);
  assert.deepEqual(c.removed, ['R3']);
  assert.deepEqual(c.otherSections, []);
  assert.deepEqual(moldChanges(a, { ...b, approval: { limit: 500 } }).otherSections, ['approval']);
});

test('an examiner call gets its own rules in full, the rest by title, and only their parameters', () => {
  const m = moldFor({ rules: [{ id: 'R1', text: 'Pay unless R3 applies.', parameters: ['fee'] }, { id: 'R2', text: 'Other.' }, { id: 'R3', text: 'Hand off.' }, { id: 'R10', text: 'Ten.' }],
    parameters: [{ name: 'fee', value: 8 }, { name: 'cap', value: 1 }], decisions: [{ text: 'R2 detail' }, { text: 'R1 detail' }], conversation: 'x' }, ['R1']);
  assert.deepEqual(m.rules.map(r => r.id), ['R1', 'R3']);
  assert.deepEqual(m.parameters.map(p => p.name), ['fee']);
  assert.deepEqual(m.other_rules, ['R2: Other.', 'R10: Ten.']);
  assert.equal(m.decisions.length, 1);
  assert.equal(m.conversation, undefined);
});

import { packRules } from '../src/examiner.mjs';
test('examiner groups hold up to four rules and close early on long rule text', () => {
  const mold = { rules: [['A', 100], ['B', 100], ['C', 100], ['D', 100], ['E', 100], ['F', 1600], ['G', 900], ['H', 900]].map(([id, n]) => ({ id, text: 'x'.repeat(n) })) };
  assert.deepEqual(packRules(mold, mold.rules.map(r => r.id)).map(g => g.rules.join('')), ['ABCD', 'E', 'F', 'G', 'H']);
  assert.deepEqual(packRules(mold, ['A', 'B', 'C'], { max: 2 }).map(g => g.rules.join('')), ['AB', 'C']);
});
