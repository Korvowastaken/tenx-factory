// kit/flow.mjs: routing, approval for the true amount, and resuming work after an approval decision.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fakeWorld, runApp } from '../kit/testing.mjs';
import { route, requestApproval, onApprovalDecided, runSteps } from '../kit/flow.mjs';

const policy = { parameters: {}, guard: { approval_limit: 250, money_tools: { pay: 'amount' } } };

// A tiny app: a ticket asks for a payment of 300 (above the 250 limit), so it asks for approval first.
const logic = {
  handle: route({
    'ticket.created': async (d, ctx) => {
      const amountCents = 30000;
      const { approvalId } = await requestApproval(ctx, {
        tool: 'ask_approval', args: { amount: ctx.money.fromCents(amountCents), ticket_id: d.payload.ticket_id },
        key: `approval:${d.payload.ticket_id}`, subject: d.payload.ticket_id, operation: 'pay', amountCents, meta: { ticket_id: d.payload.ticket_id, amountCents },
      });
      return { status: 'deferred', summary: `approval ${approvalId} requested` };
    },
    'approval.decided': async (d, ctx) => onApprovalDecided(ctx, { approvalId: d.payload.approval_id, decision: d.payload.decision, eventId: d.payload.event_id }, {
      approved: async ({ meta, approvalId }) => {
        await runSteps(ctx, [
          { tool: 'pay', args: { amount: ctx.money.fromCents(meta.amountCents) }, key: `pay:${meta.ticket_id}`, approvalId },
          { tool: 'reply', args: { ticket_id: meta.ticket_id, body: 'paid' }, key: `reply:${meta.ticket_id}:paid` },
        ]);
        return { status: 'handled', summary: 'paid after approval' };
      },
      denied: async ({ meta }) => {
        await runSteps(ctx, [{ tool: 'reply', args: { ticket_id: meta.ticket_id, body: 'declined' }, key: `reply:${meta.ticket_id}:declined` }]);
        return { status: 'handled', summary: 'declined' };
      },
    }),
  }),
};
logic.handle = logic.handle.bind(null);
const app = { handle: (d, ctx) => logic.handle(d, ctx) };

const ticket = { kind: 'ticket.created', payload: { ticket_id: 'T1' } };
const decided = (decision, event_id, request_id) => ({ kind: 'approval.decided', ...(request_id ? { request_id } : {}), payload: { approval_id: 'AP-1', decision, event_id } });

test('an unknown delivery kind is rejected', async () => {
  const { outputs } = await runApp({ policy, logic: app, world: fakeWorld(), deliveries: [{ kind: 'mystery.kind', payload: {} }] });
  assert.equal(outputs[0].status, 'rejected');
});

test('approval is asked for the true amount; a duplicate decision pays once', async () => {
  const world = fakeWorld();
  const { outputs } = await runApp({ policy, logic: app, world, deliveries: [ticket, decided('approved', 'E1'), decided('approved', 'E1')] });
  assert.equal(outputs[0].status, 'deferred');
  assert.equal(world.effects.find(e => e.tool === 'ask_approval').args.amount, 300);
  assert.equal(world.effects.filter(e => e.tool === 'pay').length, 1);
  assert.equal(world.effects.filter(e => e.tool === 'reply').length, 1);
});

test('a payment that failed after the decision is resumed by the re-sent decision', async () => {
  let failOnce = true;
  const world = fakeWorld({ pay: async args => { if (failOnce) { failOnce = false; throw Object.assign(new Error('pay: 400 refused'), { transient: false }); } return { ok: true, amount: args.amount }; } });
  const { outputs } = await runApp({ policy, logic: app, world, deliveries: [ticket, decided('approved', 'E1', 'r2'), decided('approved', 'E1', 'r3')] });
  assert.notEqual(outputs[1].status, 'handled');           // the first attempt failed
  assert.equal(outputs[2].status, 'handled');              // the re-sent decision finished it
  assert.equal(world.effects.filter(e => e.tool === 'pay').length, 1);
});

test('a conflicting later decision does not change the first one', async () => {
  const world = fakeWorld();
  await runApp({ policy, logic: app, world, deliveries: [ticket, decided('approved', 'E1'), decided('denied', 'E2')] });
  assert.equal(world.effects.filter(e => e.tool === 'pay').length, 1);
  assert.equal(world.effects.filter(e => e.tool === 'reply' && e.args.body === 'declined').length, 0);
});

test('a denial pays nothing', async () => {
  const world = fakeWorld();
  await runApp({ policy, logic: app, world, deliveries: [ticket, decided('denied', 'E1')] });
  assert.equal(world.effects.filter(e => e.tool === 'pay').length, 0);
});
