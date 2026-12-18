// Check quality: plain-code tests of the hidden checks themselves, for any client.
// Ideas taken from a peer harness's write-up (2026-12-18): a review that never ran is not agreement, a check that pays a
// whole amount while the mold has rules that reduce amounts gets a second look, and money tools come from the mold
// before any name pattern.

/** Fallback only: tool names that usually move money. The mold's services (money_field) come first. */
export const MONEY_TOOL = /refund|credit|pay|charge|transfer|exchange|replacement|label|void|capture/i;
const APPROVAL_TOOL = /approv/i;

/** Money and approval tools the mold declares. */
export function moneyToolsOf(mold = {}) {
  const approval = new Set([mold?.approval?.request_tool].filter(Boolean));
  const money = new Set();
  for (const s of mold?.services || []) {
    if (!s?.tool) continue;
    if (APPROVAL_TOOL.test(s.tool) || approval.has(s.tool)) approval.add(s.tool);
    else if (s.money_field) money.add(s.tool);
  }
  return { money, approval };
}

/** Does a call to this tool move money? Declared by the mold first, the name pattern for tools the mold missed. */
export function isMoneyTool(tool, mold = null) {
  if (!tool) return false;
  const { money, approval } = moneyToolsOf(mold || {});
  if (money.has(tool)) return true;
  if (approval.has(tool) || APPROVAL_TOOL.test(tool)) return false;
  return MONEY_TOOL.test(tool);
}
export const isApprovalTool = (tool, mold = null) => !!tool && (moneyToolsOf(mold || {}).approval.has(tool) || APPROVAL_TOOL.test(tool));

// Words that mark a rule as one that can make a payment smaller (or different) than the whole amount paid.
const AMOUNT_WORDS = /\b(fees?|deduct\w*|restock\w*|withh[eo]ld\w*|pro-?rat\w*|surcharges?|penalt\w*|percent\w*|discount\w*|handling charges?|shipping costs?|capped)\b|%/i;

/** Mold rules that can change an amount: by their own words or by a parameter whose name, unit or meaning says so. */
export function amountRules(mold = {}) {
  const params = new Map((mold?.parameters || []).map(p => [p.name, p]));
  const out = [];
  for (const r of mold?.rules || []) {
    const own = `${r.title || ''} ${r.text || ''}`;
    const viaParam = (r.parameters || []).some(n => {
      const p = params.get(n);
      return p && (AMOUNT_WORDS.test(`${p.name.replace(/_/g, ' ')} ${p.meaning || ''}`) || /%|percent/i.test(p.unit || ''));
    });
    if (AMOUNT_WORDS.test(own) || viaParam) out.push({ id: r.id, text: String(r.text || r.title || '').slice(0, 300) });
  }
  return out;
}

const WHOLE_KEY = /^(paid|amount_paid|paid_amount|remaining|price|unit_price|list_price|total|subtotal|order_total|grand_total|charged|amount_charged)$/;
const keyOf = k => String(k).toLowerCase().replace(/_(cents|usd|amount_cents)$/, '');
const isRec = v => v && typeof v === 'object' && !Array.isArray(v);

/** Whole amounts in a check's fixtures: totals and prices as written, and the sum of an order's lines. */
export function wholeAmounts(check) {
  const found = new Map(); // value -> field
  const lineSum = list => {
    let sum = 0, n = 0;
    for (const l of list) {
      if (!isRec(l)) continue;
      const price = Object.entries(l).find(([k, v]) => typeof v === 'number' && /^(price|unit_price|amount|paid|total)$/.test(keyOf(k)));
      if (!price) continue;
      const qty = Object.entries(l).find(([k, v]) => typeof v === 'number' && /^(qty|quantity|count)$/.test(keyOf(k)));
      sum += price[1] * (qty ? qty[1] : 1); n++;
    }
    return n ? sum : null;
  };
  const walk = (v, depth = 0) => {
    if (depth > 6 || !v || typeof v !== 'object') return;
    if (Array.isArray(v)) { v.forEach(x => walk(x, depth + 1)); return; }
    for (const [k, x] of Object.entries(v)) {
      if (typeof x === 'number' && x > 0 && WHOLE_KEY.test(keyOf(k)) && !found.has(x)) found.set(x, k);
      if (/^(lines|items|line_items|order_lines)$/i.test(k)) {
        const list = Array.isArray(x) ? x : isRec(x) ? Object.values(x) : [];
        const s = lineSum(list);
        if (s && !found.has(s)) found.set(s, `sum of ${k}`);
      }
      if (typeof x === 'object') walk(x, depth + 1);
    }
  };
  for (const fxs of Object.values(check?.world || {})) for (const fx of fxs || []) walk(fx?.result);
  return found;
}

const AMOUNT_ARG = /amount|cents|total|value|sum/i;

/**
 * Expected money or approval amounts that equal a whole fixture amount while the mold has rules that can reduce
 * amounts. Empty (and no fixture is read) when the mold has no such rules. Each suspect is a reason to look again, not
 * a verdict: a whole refund is often right (the business was at fault, no fee applies).
 */
export function amountSuspects(check, mold, rules = amountRules(mold)) {
  if (!rules.length) return [];
  const calls = (check?.expect?.calls || []).filter(c => (c.count ?? 1) > 0 && (isMoneyTool(c.tool, mold) || isApprovalTool(c.tool, mold)));
  if (!calls.length) return [];
  const whole = wholeAmounts(check);
  const out = [];
  for (const c of calls) for (const [k, v] of Object.entries(c.args || {})) {
    if (typeof v === 'number' && AMOUNT_ARG.test(k) && whole.has(v)) out.push({ tool: c.tool, arg: k, value: v, field: whole.get(v) });
  }
  return out;
}

/** One line for the reviewer about a suspect check. */
export function amountFlag(suspects, rules) {
  if (!suspects.length) return null;
  const s = suspects.map(x => `${x.tool}.${x.arg} = ${x.value}, exactly the whole ${x.field}`).join('; ');
  return `${s}. Rules that can change an amount: ${rules.map(r => `${r.id} (${r.text.slice(0, 160)})`).join('; ')}. Decide for each whether it applies to this case; retract the check if the expected amount is wrong.`;
}

/**
 * Review checks in batches with one retry, then one at a time; a check nobody reviewed is returned as unreviewed.
 * ask(batch) resolves to a list of {id, keep, reason}; anything else counts as no verdict for that check.
 */
export async function reviewWithRetry(checks, ask, { batch = 6 } = {}) {
  const verdicts = new Map();
  const take = (ids, got) => {
    for (const v of Array.isArray(got) ? got : []) {
      if (v && ids.includes(v.id) && typeof v.keep === 'boolean' && !verdicts.has(v.id)) verdicts.set(v.id, v);
    }
  };
  const safeAsk = async b => { try { return await ask(b); } catch { return null; } };
  const unreviewed = [];
  for (let i = 0; i < checks.length; i += batch) {
    const b = checks.slice(i, i + batch);
    const ids = b.map(c => c.id);
    take(ids, await safeAsk(b));
    let left = b.filter(c => !verdicts.has(c.id));
    if (left.length) { take(left.map(c => c.id), await safeAsk(left)); left = left.filter(c => !verdicts.has(c.id)); }
    if (left.length > 1) for (const c of left) take([c.id], await safeAsk([c]));
    for (const c of b) if (!verdicts.has(c.id)) unreviewed.push({ id: c.id, reason: 'no review verdict after a retry and a single-check review' });
  }
  return { verdicts: [...verdicts.values()], unreviewed };
}
