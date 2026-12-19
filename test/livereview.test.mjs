import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { readAudit, liveShapes, liveCases, readyForReview, withLiveShapes, liveFixNote, worthFixing } from '../src/livereview.mjs';

const events = [
  { request_id: 'LK-1', ev: 'record.shape', tool: 'orders_get', shape: { order: { meals: [{ meal: 'string', unit_price: 'number' }] } } },
  { request_id: 'LK-1', ev: 'read', tool: 'orders_get', args: { order_id: 'O1' }, result: '{"order":{"meals":[{"meal":"Dal","unit_price":900}]}}' },
  { request_id: 'LK-1', ev: 'effect.done', tool: 'helpdesk_reply', args: { ticket_id: 'LK-1' } },
  { request_id: 'LK-2', ev: 'record.shape', tool: 'orders_get', shape: { other: 'x' } },
  { request_id: 'LK-2', ev: 'effect.failed', tool: 'teamchat_post', error: 'channel_unknown' },
  { request_id: 'LK-2', ev: 'handle.error', error: 'Error: teamchat_post: channel_unknown' },
];
const rows = [
  { request_id: 'p1/LK-1', product_id: 'p1', kind: 'ticket.created', status: 'handled', summary: 'Asked which meal', payload_json: '{"ticket_id":"LK-1"}' },
  { request_id: 'p1/LK-2', product_id: 'p1', kind: 'ticket.created', status: 'deferred', summary: 'error', payload_json: '{}' },
  { request_id: 'p1/LK-3', product_id: 'p1', kind: 'ticket.created', status: 'in_flight', payload_json: '{}' },
  { request_id: 'p2/X-1', product_id: 'p2', kind: 'ticket.created', status: 'handled', payload_json: '{}' },
];

test('liveShapes keeps the first shape of each tool', () => {
  assert.deepEqual(liveShapes(events), { orders_get: { order: { meals: [{ meal: 'string', unit_price: 'number' }] } } });
});

test('liveCases joins answered deliveries of one product with their reads and actions', () => {
  const c = liveCases(rows, events, { productId: 'p1' });
  assert.equal(c.length, 2);
  assert.equal(c[0].request_id, 'LK-1');
  assert.equal(c[0].reads.length, 1);
  assert.equal(c[0].actions[0].ok, true);
  assert.equal(c[1].actions[0].ok, false);
  assert.equal(c[1].errors.length, 1);
});

test('readyForReview waits for enough cases, or fewer after a while', () => {
  assert.equal(readyForReview(8, 0), true);
  assert.equal(readyForReview(3, 0), false);
  assert.equal(readyForReview(3, 16 * 60000), true);
  assert.equal(readyForReview(2, 60 * 60000), false);
});

test('withLiveShapes adds the section once and replaces it later', () => {
  const a = withLiveShapes('# World\n\n## Read tools\nx\n', { orders_get: { a: 'number' } });
  assert.match(a, /## Live record shapes/);
  const b = withLiveShapes(a, { orders_get: { b: 'string' } });
  assert.equal(b.split('## Live record shapes').length, 2);
  assert.match(b, /"b": "string"/);
  assert.doesNotMatch(b, /"a": "number"/);
  assert.match(b, /## Read tools/);
  const c = withLiveShapes('# W\n\n## Live record shapes (seen in production)\nold\n\n## After\nkeep\n', { t: {} });
  assert.match(c, /## After\nkeep/);
  assert.doesNotMatch(c, /\nold\n/);
});

test('worthFixing needs two wrong cases or a quarter of them', () => {
  assert.equal(worthFixing([{ correct: false }], 10).fix, false);
  assert.equal(worthFixing([{ correct: false }, { correct: false }], 10).fix, true);
  assert.equal(worthFixing([{ correct: false }], 3).fix, true);
  assert.equal(worthFixing([], 5).fix, false);
  assert.equal(worthFixing(null, 0).fix, false);
});

test('readAudit tolerates missing files and broken lines', () => {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'audit-')), 'audit.jsonl');
  assert.deepEqual(readAudit(f), []);
  fs.writeFileSync(f, '{"ev":"read"}\nnot json\n\n{"ev":"x"}\n');
  assert.equal(readAudit(f).length, 2);
});

test('liveFixNote names the cases and the shapes', () => {
  const n = liveFixNote([{ request_id: 'LK-1', problem: 'asked which meal', should_have: 'refund Dal' }], { orders_get: { meals: [] } });
  assert.match(n, /LK-1: asked which meal/);
  assert.match(n, /orders_get/);
});
