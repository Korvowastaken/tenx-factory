import test from 'node:test';
import assert from 'node:assert/strict';
import { itemsOf, itemName, itemPrice, itemQty } from '../kit/fields.mjs';

test('itemsOf finds item lines whatever they are called', () => {
  const keyed = { order_id: 'O1', meals: { M1: { meal: 'Lamb tagine', unit_price: 1450, qty: 2 }, M2: { meal: 'Dal', unit_price: 900 } } };
  const l = itemsOf(keyed);
  assert.equal(l.length, 2);
  assert.equal(itemName(l[0]), 'Lamb tagine');
  assert.equal(itemPrice(l[0]), 1450);
  assert.equal(itemQty(l[0]), 2);
  assert.equal(itemQty(l[1]), 1);
  assert.equal(itemsOf({ result: { order: { lines: [{ name: 'X', price_cents: 5 }] } } }).length, 1);
  assert.equal(itemPrice({ name: 'X', line_total: 900, unit_price_cents: 450 }), 450);
});

test('itemsOf does not mistake a single sub-record for a list', () => {
  assert.equal(itemsOf({ customer: { name: 'Ann' } }).length, 0);
  assert.equal(itemsOf({ a: 1 }).length, 0);
  assert.equal(itemsOf(null).length, 0);
});
