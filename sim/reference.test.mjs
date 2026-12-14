import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decide, POLICY_V1, POLICY_V2 } from './reference.mjs';

const T = '2026-12-14';
const order = (o) => ({ order_number: 'X', customer_email: 'a@b', gift: false, shipping_fee: 0, shipping_refunded: 0, open_dispute: false, ...o });
const line = (price, extra = {}) => ({ line_id: 'L1', sku: 's', name: 'n', price_paid: price, final_sale: false, refunded: 0, ...extra });
const req = (r = {}) => ({ identified: true, wants: 'refund', line_id: 'L1', ...r });

test('E1 refund $172, no approval, solved', () => {
  const d = decide({ order: order({ delivered_on: '2026-12-01', lines: [line(180)] }), request: req(), ticketDate: T });
  assert.equal(d.action, 'refund'); assert.equal(d.refund_total, 172); assert.equal(d.approval_needed, false);
  assert.equal(d.status, 'solved'); assert.deepEqual(d.rules.sort(), ['R1', 'R5']);
});

test('E2 approval for $412 then refund', () => {
  const d = decide({ order: order({ delivered_on: '2026-11-28', lines: [line(420)] }), request: req(), ticketDate: T });
  assert.equal(d.day, 16); assert.equal(d.refund_total, 412); assert.equal(d.approval_needed, true);
  assert.equal(d.approval_amount, 412); assert.ok(d.rules.includes('R10'));
});

test('E3 offer $152 credit or exchange, waiting on customer', () => {
  const d = decide({ order: order({ delivered_on: '2026-10-20', lines: [line(160)] }), request: req(), ticketDate: T });
  assert.equal(d.day, 55); assert.equal(d.action, 'offer_credit_or_exchange'); assert.equal(d.offer_credit, 152);
  assert.equal(d.refund_total, 0); assert.equal(d.status, 'waiting_on_customer');
});

test('E4 replacement with free label; refund $51.95 if out of stock', () => {
  const o = order({ delivered_on: '2026-12-10', shipping_fee: 6.95, lines: [line(45)] });
  const a = decide({ order: o, request: req({ defective: true }), ticketDate: '2026-12-11' });
  assert.equal(a.action, 'replacement'); assert.equal(a.label, 'free');
  const b = decide({ order: o, request: req({ defective: true }), ticketDate: '2026-12-11', replacementInStock: false });
  assert.equal(b.refund_total, 51.95); assert.deepEqual(b.refund_lines, { L1: 45, shipping: 6.95 });
});

test('E5 final sale declined (R4)', () => {
  const d = decide({ order: order({ delivered_on: '2026-12-09', lines: [line(20, { final_sale: true })] }), request: req(), ticketDate: T });
  assert.equal(d.action, 'decline'); assert.deepEqual(d.rules, ['R4']); assert.equal(d.refund_total, 0);
});

test('E6 no identification -> ask (R9)', () => {
  const d = decide({ order: null, request: req({ identified: false }), ticketDate: T });
  assert.equal(d.action, 'ask_identification'); assert.equal(d.status, 'waiting_on_customer');
});

test('E7 gift -> store credit $82', () => {
  const d = decide({ order: order({ gift: true, delivered_on: '2026-12-04', lines: [line(90)] }), request: req(), ticketDate: T });
  assert.equal(d.action, 'credit'); assert.equal(d.credit_total, 82); assert.equal(d.refund_total, 0);
});

test('E8 injury -> hand to person', () => {
  const d = decide({ order: order({ delivered_on: '2026-11-24', lines: [line(110)] }), request: req({ injury: true }), ticketDate: T });
  assert.equal(d.action, 'hand_to_person'); assert.equal(d.status, 'with_person');
});

test('E9 kit pan refund $43.43', () => {
  const kit = line(120, { kit_parts: [{ part: 'pot', list_price: 80 }, { part: 'pan', list_price: 60 }] });
  const d = decide({ order: order({ delivered_on: '2026-12-02', lines: [kit] }), request: req({ part: 'pan' }), ticketDate: T });
  assert.equal(d.refund_total, 43.43); assert.ok(d.rules.includes('R12'));
});

test('E10 more than 3 returns in 90 days -> hand to person', () => {
  const d = decide({ order: order({ delivered_on: '2026-12-06', lines: [line(35)] }), request: req(), ticketDate: T, priorReturns90: 4 });
  assert.equal(d.action, 'hand_to_person');
});

test('after change: E1-like $172 needs approval; E3-like offer $167.20', () => {
  const a = decide({ order: order({ delivered_on: '2026-12-01', lines: [line(180)] }), request: req(), ticketDate: T, policy: POLICY_V2 });
  assert.equal(a.refund_total, 172); assert.equal(a.approval_needed, true);
  const b = decide({ order: order({ delivered_on: '2026-10-20', lines: [line(160)] }), request: req(), ticketDate: T, policy: POLICY_V2 });
  assert.equal(b.offer_credit, 167.2);
});

test('after change: holiday delivery gets 45 days; $250 exactly needs no approval in v1', () => {
  const o = order({ delivered_on: '2026-11-16', lines: [line(65)] });
  assert.equal(decide({ order: o, request: req(), ticketDate: '2026-12-21', policy: POLICY_V1 }).action, 'offer_credit_or_exchange');
  assert.equal(decide({ order: o, request: req(), ticketDate: '2026-12-21', policy: POLICY_V2 }).refund_total, 57);
  const e = decide({ order: order({ delivered_on: '2026-12-01', lines: [line(258)] }), request: req(), ticketDate: '2026-12-21' });
  assert.equal(e.refund_total, 250); assert.equal(e.approval_needed, false);
});

test('R7 missing parts and R6 cap', () => {
  const a = decide({ order: order({ delivered_on: '2026-12-04', lines: [line(150)] }), request: req({ missing_parts: true }), ticketDate: T });
  assert.equal(a.refund_total, 119.5);
  const b = decide({ order: order({ delivered_on: '2026-12-04', lines: [line(200, { refunded: 50 })] }), request: req(), ticketDate: T });
  assert.equal(b.refund_total, 150); assert.ok(b.rules.includes('R6'));
});
