// src/documents.mjs: reading the client's written policy pages with read tools only; and webhook secrets per order.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readDocuments, documentsText, pageIds } from '../src/documents.mjs';
import { verifyWorldWebhook, signStandardWebhook } from '../src/frontdoor/auth.mjs';

const pages = { returns: 'Returns within 30 days of delivery.', damaged: 'Damaged items: photo first.' };
const tools = [
  { name: 'policy_list_pages', inputSchema: { properties: {} } },
  { name: 'policy_get_page', inputSchema: { properties: { slug: { type: 'string' } }, required: ['slug'] } },
  { name: 'policy_edit_page', inputSchema: { properties: { slug: { type: 'string' }, idempotency_key: { type: 'string' } }, required: ['slug'] } },
  { name: 'helpdesk_get_ticket', inputSchema: { properties: { ticket_id: { type: 'string' } }, required: ['ticket_id'] } },
  { name: 'read_brief', inputSchema: { properties: {} } },
];

function fakeFw() {
  const calls = [];
  return {
    calls,
    call: async (name, args) => {
      calls.push(name);
      if (name === 'policy_list_pages') return { pages: [{ slug: 'returns', title: 'Returns' }, { slug: 'damaged', title: 'Damaged' }] };
      if (name === 'policy_get_page') { if (!pages[args.slug]) throw new Error('not found'); return { slug: args.slug, text: pages[args.slug] }; }
      throw new Error(`unexpected ${name}`);
    },
  };
}

test('reads the list, then every page it names, and never a write or a non-policy tool', async () => {
  const fw = fakeFw();
  const docs = await readDocuments(fw, tools);
  assert.deepEqual(fw.calls.filter(c => c !== 'policy_get_page'), ['policy_list_pages']);
  assert.ok(!fw.calls.includes('policy_edit_page'));
  assert.ok(!fw.calls.includes('helpdesk_get_ticket') && !fw.calls.includes('read_brief'));
  const text = documentsText(docs);
  assert.match(text, /30 days of delivery/);
  assert.match(text, /photo first/);
});

test('stops after maxCalls', async () => {
  const fw = fakeFw();
  await readDocuments(fw, tools, { maxCalls: 2 });
  assert.equal(fw.calls.length, 2);
});

test('pageIds takes slugs and ids, not long text', () => {
  const ids = pageIds({ pages: [{ slug: 'a', text: 'x'.repeat(200) }, { id: 'b' }], other: ['c'] });
  assert.deepEqual([...ids].sort(), ['a', 'b', 'c']);
});

test('a world webhook signed with the secret of any order of the product is accepted', () => {
  const s1 = `whsec_${Buffer.from('first-secret-0123456789').toString('base64')}`;
  const s2 = `whsec_${Buffer.from('change-secret-012345678').toString('base64')}`;
  const body = Buffer.from('{"type":"approval.decided","data":{}}');
  const t = String(Math.floor(Date.now() / 1000));
  const headers = { 'webhook-id': 'msg_1', 'webhook-timestamp': t, 'webhook-signature': `v1,${signStandardWebhook(s1, 'msg_1', t, body)}` };
  assert.equal(verifyWorldWebhook({ headers, rawBody: body, secret: [s2, null, s1] }).ok, true);
  assert.equal(verifyWorldWebhook({ headers, rawBody: body, secret: s1 }).ok, true);
  assert.equal(verifyWorldWebhook({ headers, rawBody: body, secret: [s2] }).ok, false);
  assert.equal(verifyWorldWebhook({ headers, rawBody: body, secret: [] }).ok, false);
});
