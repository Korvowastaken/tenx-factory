// The ledger: one line per stage run, in ledger/<product_id>.jsonl (and ledger/harness.jsonl for runs with no product).
// Fields: ts, run_id, order_id, product_id, stage, harness, model, effort, tokens {input, cached, output, reasoning},
// cost_usd (what was billed: OpenRouter's reported cost, $0 for subscription CLIs, null if the gateway does not say),
// duration_ms, outcome, commit, issue, note.
import { appendJsonl, safeName } from './records.mjs';
import { addSpend } from './guards.mjs';

export function ledger(entry) {
  const e = {
    ts: new Date().toISOString(),
    run_id: entry.run_id ?? null, order_id: entry.order_id ?? null, product_id: entry.product_id ?? null,
    stage: entry.stage, harness: entry.harness, model: entry.model ?? null, effort: entry.effort ?? null,
    tokens: entry.tokens ?? { input: 0, cached: 0, output: 0 },
    cost_usd: entry.cost_usd ?? null, duration_ms: entry.duration_ms ?? null,
    outcome: entry.outcome, commit: entry.commit ?? null, issue: entry.issue ?? null, note: entry.note ?? null,
  };
  appendJsonl(`ledger/${safeName(e.product_id || 'harness')}.jsonl`, e);
  if (e.run_id && typeof e.cost_usd === 'number') addSpend(e.run_id, e.cost_usd);
  return e;
}

/** Run fn() as a ledgered stage. fn returns { outcome?, usage?, cost_usd?, model?, commit?, issue?, note?, ...result }. */
export async function stage(meta, fn) {
  const t0 = Date.now();
  try {
    const r = (await fn()) || {};
    ledger({ ...meta, model: r.model ?? meta.model, tokens: r.usage, cost_usd: r.cost_usd ?? meta.cost_usd, duration_ms: Date.now() - t0,
      outcome: r.outcome || 'ok', commit: r.commit, issue: r.issue ?? meta.issue, note: r.note ?? meta.note });
    return r;
  } catch (e) {
    ledger({ ...meta, duration_ms: Date.now() - t0, outcome: 'error', note: String(e?.message || e).slice(0, 300) });
    throw e;
  }
}
