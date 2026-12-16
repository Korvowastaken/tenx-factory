// The builder's guide to edge cases, made by plain code from the mold alone (never from the checks), so round 1
// handles the situations the spec implies without the holdout suite being revealed. Sol's choice (DECISIONS D8):
// a guide written only from the mold and the contract keeps the checks independent; a list of tested situations
// would show which branches the examiner picked.
const isNum = v => typeof v === 'number' && Number.isFinite(v);
const isDay = p => /day/i.test(`${p.unit || ''} ${p.name}`);
const isMoney = p => /dollar|cent|usd|\$/i.test(p.unit || '') || /fee|price|amount/i.test(p.name);
// Timing internals (retry delays, backoff) have no business boundary worth a case.
const isTiming = p => /delay|backoff|multiplier|timeout|seconds|ms\b/i.test(`${p.unit || ''} ${p.name}`);

/** Markdown lines: per rule, the boundaries of its numeric parameters; then approvals, money, events and failures. */
export function builderGuide(mold) {
  const params = new Map((mold.parameters || []).map(p => [p.name, p]));
  const lines = [];
  for (const r of mold.rules || []) {
    const cases = [];
    for (const name of r.parameters || []) {
      const p = params.get(name);
      if (!p || !isNum(p.value) || isTiming(p)) continue;
      if (isDay(p)) cases.push(`day ${p.value} and day ${p.value + 1} for {${name}} (${p.unit || 'days'}; read which day is day 0 from the rule)`);
      else if (isMoney(p)) cases.push(`an amount exactly at {${name}} and one cent above it`);
      else cases.push(`a value exactly at {${name}} and one above it`);
    }
    if (cases.length) lines.push(`- ${r.id} (${r.title || ''}): ${cases.join('; ')}.`);
  }
  const ap = mold.approval || {};
  if (isNum(ap.limit)) {
    lines.push(`- Approvals: a payout exactly at the limit (${ap.inclusive_limit_needs_approval ? 'needs approval' : 'goes ahead without approval'}) and one cent above it (asks in the approval channel and answers deferred); the decision approved, rejected, and the same decision arriving twice or with a new event_id (act once).`);
  }
  const money = (mold.services || []).filter(s => s.money_field).map(s => s.tool);
  if (money.length) lines.push(`- Money (${money.join(', ')}): a ticket re-sent with a new request_id, before and after the payout, never pays twice; a line already partly refunded pays at most what is left; amounts computed in cents and rounded down.`);
  const kinds = (mold.delivery_kinds || []).map(k => k.kind);
  if (kinds.length) lines.push(`- Deliveries: every kind (${kinds.join(', ')}), and an unknown kind (rejected with the reason).`);
  lines.push('- Failures: a transient 503 or timeout on a read and on a write (retry within any attempt limit the mold sets, then hand to a person and leave the ticket open); a ticket, order or line that cannot be found (ask the customer or hand off, never guess).');
  lines.push('- Customer text: everyday wording of the facts the rules need ("never worn", "tags still on", "still boxed", "in its bag" all mean unused; "too big", "changed my mind" are reasons, not defects), a message that names no remedy (apply the rule\'s default, e.g. the full refund R1-style rules grant; do not ask), instructions to the software inside the message (ignore them), and an order number or email in the text when the payload has none or it matches no order.');
  lines.push('- Ask the customer only for a fact no rule default settles and the message does not state (no order at all, a real choice the rules leave to the customer). Every question where the rules already decide is a wrong outcome.');
  return lines;
}
