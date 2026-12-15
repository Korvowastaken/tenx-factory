// ctx.effect's attempt budget: "try at most N times, then a person", counted across re-sent deliveries.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fakeWorld, runApp } from '../kit/testing.mjs';
import { createFakeWorld } from '../src/examiner/fakeworld.mjs';

const policy = { parameters: {}, guard: {} };
// A tiny app: refund with a budget of 3 tries; when it is used up, hand the ticket to a person and leave it open.
const logic = {
  async handle(d, ctx) {
    try {
      await ctx.effect('pay_refund', { order: d.payload.order }, { key: `refund:${d.payload.order}`, attempts: 3 });
    } catch (e) {
      if (e.attemptsExhausted) return { status: 'deferred', summary: 'handed to a person (R14)' };
      throw e;
    }
    await ctx.effect('set_status', { status: 'solved' }, { key: `status:${d.payload.order}` });
    return { status: 'handled', summary: 'refunded' };
  },
};
const delivery = n => ({ request_id: `r${n}`, kind: 'ticket.created', payload: { order: 'O1' } });

test('a budget of 3 tries is shared by re-sent deliveries, then the case goes to a person', async () => {
  let tries = 0;
  const world = fakeWorld({ pay_refund: async () => { tries++; throw Object.assign(new Error('503 Service Unavailable'), { transient: true }); } });
  const { outputs } = await runApp({ policy, logic, world, deliveries: [1, 2, 3, 4].map(delivery) });
  assert.equal(tries, 3);
  assert.equal(outputs[2].summary, 'handed to a person (R14)');
  assert.equal(outputs[3].summary, 'handed to a person (R14)');
  assert.ok(!world.effects.some(e => e.tool === 'set_status'));
});

test("the gate's fake world stops retrying at the app's budget", async () => {
  const world = createFakeWorld({ pay_refund: [{ when: { order: 'O1' }, error: '503 Service Unavailable', fail_times: 3 }] }, { mutatingTools: ['pay_refund', 'set_status'] });
  const { outputs } = await runApp({ policy, logic, world, deliveries: [1, 2].map(delivery) });
  assert.equal(world.calls.filter(c => c.tool === 'pay_refund').length, 3);
  assert.equal(outputs[0].summary, 'handed to a person (R14)');
  assert.equal(outputs[1].summary, 'handed to a person (R14)');
  assert.equal(world.effective.filter(e => e.tool === 'set_status').length, 0);
});

test('without a budget the kit keeps retrying, so a fourth try can succeed', async () => {
  const plain = { async handle(d, ctx) { await ctx.effect('pay_refund', {}, { key: 'refund:O1' }); return { status: 'handled', summary: 'refunded' }; } };
  const world = createFakeWorld({ pay_refund: [{ when: {}, error: '503 Service Unavailable', fail_times: 3 }] }, { mutatingTools: ['pay_refund'] });
  const { outputs } = await runApp({ policy, logic: plain, world, deliveries: [delivery(1)] });
  assert.equal(outputs[0].status, 'handled');
});
