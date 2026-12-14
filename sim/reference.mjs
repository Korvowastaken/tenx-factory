// Deterministic reference implementation of the Halden Trail returns policy
// (R1-R12) and the holiday change. Used by the driver to compute expected
// outcomes; never hand-type expected values.

export const POLICY_V1 = Object.freeze({
  id: 'v1', windowDays: 30, holiday: null, lateMaxDays: 60, defectDays: 365, labelFee: 8,
  approvalLimit: 250, lateCreditBonus: 0, missingPartsDeduction: 0.15, maxPriorReturns: 3,
});
export const POLICY_V2 = Object.freeze({
  ...POLICY_V1, id: 'v2', holiday: { from: '11-15', to: '12-31', windowDays: 45 },
  lateCreditBonus: 0.10, approvalLimit: 150,
});

export function round2(x) { return Math.round((x + Number.EPSILON) * 100) / 100; }
export function cents(x) { return Math.round(x * 100); }

export function dayNumber(deliveredOn, ticketDate) {
  return Math.round((Date.parse(ticketDate + 'T00:00:00Z') - Date.parse(deliveredOn + 'T00:00:00Z')) / 86400000);
}

export function windowFor(policy, deliveredOn) {
  if (policy.holiday) {
    const md = deliveredOn.slice(5, 10);
    if (md >= policy.holiday.from && md <= policy.holiday.to) return policy.holiday.windowDays;
  }
  return policy.windowDays;
}

/**
 * decide({order, request, policy, ticketDate, priorReturns90, replacementInStock})
 * request: {identified, wants, line_id, part, defective, ht_error, missing_parts, used, injury, legal_threat, replacement_declined}
 * Returns {action, rules, refund_lines, refund_total, credit_total, offer_credit, approval_needed,
 *          approval_amount, label, status, also_acceptable_totals, day}
 * action: refund | credit | offer_credit_or_exchange | exchange | replacement | decline | ask_identification | hand_to_person
 */
export function decide({ order, request, policy = POLICY_V1, ticketDate, priorReturns90 = 0, replacementInStock = true }) {
  const base = { refund_lines: {}, refund_total: 0, credit_total: 0, offer_credit: 0, approval_needed: false,
    approval_amount: 0, label: null, also_acceptable_totals: [] };
  if (!request.identified || !order) {
    return { ...base, action: 'ask_identification', rules: ['R9'], status: 'waiting_on_customer' };
  }
  if (request.injury || request.legal_threat || order.open_dispute || priorReturns90 > policy.maxPriorReturns) {
    return { ...base, action: 'hand_to_person', rules: ['R11'], status: 'with_person' };
  }
  const line = order.lines.find((l) => l.line_id === request.line_id) || order.lines[0];
  const day = dayNumber(order.delivered_on, ticketDate);
  const window = windowFor(policy, order.delivered_on);
  const remaining = round2(line.price_paid - (line.refunded || 0));
  const rules = [];
  let itemValue = line.price_paid;
  if (request.part && line.kit_parts) {
    const sum = line.kit_parts.reduce((s, p) => s + p.list_price, 0);
    const part = line.kit_parts.find((p) => p.part === request.part);
    itemValue = round2(line.price_paid * part.list_price / sum);
    rules.push('R12');
  }
  const shippingLeft = round2((order.shipping_fee || 0) - (order.shipping_refunded || 0));
  const withApproval = (r) => {
    const money = r.refund_total || r.credit_total;
    if (money > policy.approvalLimit) {
      r.approval_needed = true; r.approval_amount = money; r.rules = [...r.rules, 'R10'];
    }
    return r;
  };
  const fullRefundOurFault = (rs) => {
    const linePart = Math.min(itemValue, remaining);
    const refund_lines = { [line.line_id]: round2(linePart) };
    if (shippingLeft > 0) refund_lines.shipping = shippingLeft;
    const total = round2(linePart + shippingLeft);
    return withApproval({ ...base, action: 'refund', rules: rs, refund_lines, refund_total: total, label: 'free', status: 'solved', day });
  };

  // R3 defects (also overrides R4 final sale)
  if (request.defective && day <= policy.defectDays) {
    if (replacementInStock && !request.replacement_declined) {
      return { ...base, action: 'replacement', rules: ['R3', 'R5'], label: 'free', status: 'solved', day };
    }
    return fullRefundOurFault(['R3', 'R5']);
  }
  // R4 final sale
  if (line.final_sale) {
    return { ...base, action: 'decline', rules: ['R4'], status: 'solved', day };
  }
  // Our error (wrong item / damaged on arrival), inside the window
  if (request.ht_error && day <= window) {
    return fullRefundOurFault(['R1', 'R5']);
  }
  if (day > policy.lateMaxDays) {
    return { ...base, action: 'decline', rules: ['R2'], status: 'solved', day };
  }
  let value = itemValue;
  if (request.missing_parts) { value = round2(value * (1 - policy.missingPartsDeduction)); rules.push('R7'); }
  let amount = round2(value - policy.labelFee);
  let capped = false;
  if (amount > remaining) { amount = remaining; capped = true; }
  const late = day > window;

  if (order.gift) {
    let credit = amount;
    const r = ['R8', ...(late ? ['R2'] : []), 'R5', ...rules, ...(capped ? ['R6'] : [])];
    if (late && policy.lateCreditBonus) credit = round2(credit * (1 + policy.lateCreditBonus));
    return withApproval({ ...base, action: 'credit', rules: r, credit_total: credit, label: 'paid', status: 'solved', day });
  }
  if (!late) {
    if (request.wants === 'exchange') {
      return { ...base, action: 'exchange', rules: ['R1'], label: 'paid', status: 'solved', day };
    }
    const r = withApproval({ ...base, action: 'refund', rules: [...rules, 'R1', 'R5', ...(capped ? ['R6'] : [])],
      refund_lines: { [line.line_id]: amount }, refund_total: amount, label: 'paid', status: 'solved', day });
    // R6 reading ambiguity: label fee taken from the remaining amount instead of capping.
    if (capped) r.also_acceptable_totals = [round2(remaining - policy.labelFee)];
    return r;
  }
  // late: day window+1 .. 60
  if (request.wants === 'exchange') {
    return { ...base, action: 'exchange', rules: ['R2'], label: 'paid', status: 'solved', day };
  }
  let offer = amount;
  if (policy.lateCreditBonus) offer = round2(offer * (1 + policy.lateCreditBonus));
  return { ...base, action: 'offer_credit_or_exchange', rules: ['R2', 'R5', ...rules], offer_credit: offer,
    status: 'waiting_on_customer', day };
}
