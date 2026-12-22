// The Larkspur tickets recorded in run 3 (2026-12-19), read with the kit that got them wrong and must now get them right.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { itemsOf, itemName, itemPrice, itemQty, claimedQty } from '../kit/fields.mjs';
import { createWorld } from '../kit/world.mjs';
import { createRuntime } from '../kit/runtime.mjs';
import { resumeDelay } from '../src/resume.mjs';
import { createFakeWorld, channelsIn } from '../src/examiner/fakeworld.mjs';

const T = JSON.parse(fs.readFileSync(new URL('./larkspur-recorded.json', import.meta.url), 'utf8'));
// The client's rule: a missing item is refunded "at the meal's price". Amounts in cents, worked out by hand from the tickets.
const DUE = { 'LK-1': 1250, 'LK-2': 1400, 'LK-11': 400, 'LK-13': 2500, 'LK-18': 1400, 'LK-21': 3750, 'LK-22': 1800, 'LK-23': 1400, 'LK-24': 1250,
  ...Object.fromEntries([27, 28, 29, 30, 31, 32, 33, 34, 35].map(n => [`LK-${n}`, 1250])), ...Object.fromEntries([37, 38, 39, 40].map(n => [`LK-${n}`, 900])) };
const named = (text, lines) => {
  const words = t => t.toLowerCase().split(/[^a-z]+/).filter(w => w.length > 3);
  const hit = lines.filter(l => l.kind !== 'fee' && itemName(l) !== 'meal' && words(itemName(l)).some(w => words(text).includes(w)));
  return hit.length ? hit : lines.filter(l => itemName(l) === 'meal');
};

test('prices with decimals are read in the world\'s minor units, and the lines add up to the order total', () => {
  for (const [id, t] of Object.entries(T)) assert.equal(itemsOf({ lines: t.lines }).reduce((s, l) => s + itemPrice(l, 'cents') * itemQty(l), 0), t.total, id);
  assert.equal(itemPrice({ item: 'x', price: 1250 }, 'cents'), 1250);
  assert.equal(itemPrice({ item: 'x', price: '1250' }, 'cents'), 1250);
  assert.equal(itemPrice({ item: 'x', price: '12.50' }, 'dollars'), 12.5);
});

test('every recorded ticket gets the amount its customer is owed', () => {
  let n = 0;
  for (const [id, due] of Object.entries(DUE)) {
    if (!T[id]) continue; n++;
    const [line] = named(T[id].text, T[id].lines);
    assert.equal(itemPrice(line, 'cents') * claimedQty(T[id].text, line), due, `${id}: ${T[id].text}`);
  }
  assert.ok(n >= 20, `only ${n} recorded tickets`);
});

test('a hung read is tried again inside the retry budget', async () => {
  let calls = 0;
  const srv = http.createServer((req, res) => { let b = ''; req.on('data', c => b += c).on('end', () => {
    if (req.method !== 'POST') return res.writeHead(405).end();
    const m = JSON.parse(b); const send = r => res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ jsonrpc: '2.0', id: m.id, result: r }));
    if (m.method === 'initialize') return send({ protocolVersion: m.params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 't', version: '1' } });
    if (m.id === undefined) return res.writeHead(202).end();
    if (m.method === 'tools/call' && ++calls === 1) return; // hangs
    send({ content: [{ type: 'text', text: '{"ok_read":1}' }] });
  }); });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  try { assert.deepEqual(await createWorld({ url: `http://127.0.0.1:${srv.address().port}/mcp`, token: 't' }).call('get_x', {}, { attemptMs: 300 }), { ok_read: 1 }); assert.equal(calls, 2); }
  finally { srv.closeAllConnections(); srv.close(); }
});

test('a case lost to an outage is finished later, and its effects happen once', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'resume-'));
  let down = true; const done = [];
  const world = { call: async (tool, args) => { if (tool === 'get_ticket') { if (down) throw Object.assign(new Error('timed out'), { transient: true }); return { id: 'T1' }; } done.push(args.idempotency_key); return { ok: true }; } };
  const logic = { handle: async (d, ctx) => { await ctx.effect('note_seen', { x: 1 }, { key: 'seen:T1' }); await ctx.call('get_ticket', { ticket_id: 'T1' }); await ctx.effect('reply', { x: 2 }, { key: 'reply:T1' }); return { status: 'handled', summary: 'ok' }; } };
  const rt = createRuntime({ productId: 'p', version: '1', policy: {}, logic, world, stateDir: dir, log: () => {} });
  const first = await rt.deliver({ request_id: 'R1', payload: {} });
  assert.equal(first.status, 'deferred'); assert.equal(first.resumable, true);
  down = false;
  assert.equal((await rt.deliver({ request_id: 'R1', payload: {} })).status, 'handled');
  assert.equal(done.length, 2); assert.equal(new Set(done).size, 2);
  assert.ok(resumeDelay(0) > 0 && resumeDelay(99) === null);
});

test('the gate refuses a channel nobody named', async () => {
  const channels = channelsIn('approval in #accounts or #office-orders; Róisín is the customer-care lead; see a/b#frag');
  assert.deepEqual(channels, ['accounts', 'office-orders']);
  const w = createFakeWorld({}, { channels });
  await assert.rejects(w.call('teamchat_post', { channel: 'customer-care', text: 'x', idempotency_key: '1' }), /channel_unknown/);
  assert.ok(await w.call('teamchat_post', { channel: '#accounts', text: 'x', idempotency_key: '2' }));
});
