// A refused channel spelling is retried once with the other spelling, and the working one is kept.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fakeWorld, runApp } from '../kit/testing.mjs';

test('channel_unknown is retried with the other spelling', async () => {
  const seen = [];
  const world = fakeWorld({ teamchat_post: async args => {
    seen.push(args.channel);
    if (args.channel !== '#ops-alerts') throw new Error('teamchat_post: channel_unknown');
    return { ok: true };
  } });
  const logic = { async handle(d, ctx) {
    await ctx.effect('teamchat_post', { channel: 'ops-alerts', text: 'hi' }, { key: `post:${d.request_id}` });
    return { status: 'handled', summary: 'posted' };
  } };
  const { outputs } = await runApp({ policy: { parameters: {}, guard: {} }, logic, world, deliveries: [{ request_id: 'a', kind: 'x', payload: {} }, { request_id: 'b', kind: 'x', payload: {} }] });
  assert.equal(outputs[0].status, 'handled');
  assert.equal(outputs[1].status, 'handled');
  assert.deepEqual(seen, ['ops-alerts', '#ops-alerts', '#ops-alerts']);
});
