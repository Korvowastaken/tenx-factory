// Live review: after a first build goes live, look at its first real deliveries, judge them against the mold, and
// hand the builder the real record shapes and the wrong decisions for one correction round (src/build.mjs runLiveFix).
// Why: the practice copy of a world can hold no records, so the builder and the gate's fake world both guess record
// shapes. The gate passed and the live app could not find meals or prices (Larkspur runs 1-2, 2026-12-19: outcome 4
// of 42 correct while every other axis scored 100). Pure helpers here; the model call and the rebuild live in build.mjs.
import fs from 'node:fs';

/** Read an audit.jsonl file into events; a missing or partly written file gives what it can. */
export function readAudit(file) {
  let text = '';
  try { text = fs.readFileSync(file, 'utf8'); } catch { return []; }
  const out = [];
  for (const line of text.split('\n')) { if (!line.trim()) continue; try { out.push(JSON.parse(line)); } catch {} }
  return out;
}

/** The first shape seen for each read tool: { tool: shape }. */
export function liveShapes(events) {
  const shapes = {};
  for (const e of events) if (e.ev === 'record.shape' && e.tool && !(e.tool in shapes)) shapes[e.tool] = e.shape;
  return shapes;
}

/**
 * The cases to review: answered deliveries of this product with what the app read and did for each.
 * deliveries: rows of the deliveries table (request_id may be "<product>/<id>"); events: audit events.
 */
export function liveCases(deliveries, events, { productId, max = 12 } = {}) {
  const bare = id => String(id).includes('/') ? String(id).slice(String(id).indexOf('/') + 1) : String(id);
  const byRid = new Map();
  for (const e of events) {
    if (!e.request_id) continue;
    const k = bare(e.request_id);
    if (!byRid.has(k)) byRid.set(k, []);
    byRid.get(k).push(e);
  }
  const cases = [];
  for (const d of deliveries) {
    if (productId && d.product_id !== productId) continue;
    if (!d.status || d.status === 'in_flight') continue;
    // A case lost to a platform outage (503, busy, timeout) says nothing about the app's decisions.
    if (/still processing|could not be read|service_unavailable|server is busy|timed out|502|503|504/i.test(String(d.summary || ''))
      || (byRid.get(bare(d.request_id)) || []).some(e => e.ev === 'handle.error' && /service_unavailable|server is busy|timed out|Bad Gateway|MCP error 0/i.test(String(e.error || '')))) continue;
    const rid = bare(d.request_id);
    const evs = byRid.get(rid) || [];
    let payload = {}; try { payload = JSON.parse(d.payload_json || '{}'); } catch {}
    cases.push({
      request_id: rid, kind: d.kind, virtual_now: d.virtual_now, payload: JSON.stringify(payload).slice(0, 800),
      answer: { status: d.status, summary: String(d.summary || '').slice(0, 300) },
      reads: evs.filter(e => e.ev === 'read').slice(0, 6).map(e => ({ tool: e.tool, args: e.args, result: String(e.result || '').slice(0, 1200) })),
      actions: evs.filter(e => e.ev === 'effect.done' || e.ev === 'effect.failed').slice(0, 8).map(e => ({ tool: e.tool, ok: e.ev === 'effect.done', args: e.args, error: e.error })),
      errors: evs.filter(e => e.ev === 'handle.error').slice(0, 2).map(e => String(e.error || '').slice(0, 300)),
    });
    if (cases.length >= max) break;
  }
  return cases;
}

/** Enough to review: at least `min` answered cases, or `minLate` once `waitedMs` passed `lateMs`. */
export function readyForReview(nCases, waitedMs, { min = 8, minLate = 3, lateMs = 15 * 60000 } = {}) {
  return nCases >= min || (waitedMs >= lateMs && nCases >= minLate);
}

/** Replace (or add) the live-shapes section of docs/world.md. */
export function withLiveShapes(worldMd, shapes) {
  const head = '## Live record shapes (seen in production)';
  const body = [head,
    'The practice copy did not show these. They are the field names and value types of the FIRST real record each read tool returned after go-live (values left out). Trust them over any shape guessed above, and keep accepting the older guessed shape too, since test fixtures still use it.',
    ...Object.entries(shapes).map(([tool, shape]) => `### ${tool}\n\`\`\`json\n${JSON.stringify(shape, null, 1).slice(0, 2500)}\n\`\`\``)].join('\n\n');
  const text = String(worldMd || '');
  const i = text.indexOf(head);
  if (i < 0) return `${text.trimEnd()}\n\n${body}\n`;
  const next = text.indexOf('\n## ', i + head.length);
  return `${text.slice(0, i)}${body}\n${next < 0 ? '' : text.slice(next)}`;
}

/** The builder's brief for the live fix. */
export function liveFixNote(wrong, shapes) {
  return [
    'LIVE FIX: the deployed version has handled real requests, and an independent review of its decisions found the cases below wrong under the mold.',
    'The real record shapes are now in docs/world.md under "Live record shapes" and here:',
    JSON.stringify(shapes).slice(0, 5000),
    'Wrong cases (what the app did, what the mold calls for):',
    ...wrong.slice(0, 10).map(w => `- ${w.request_id}: ${String(w.problem || '').slice(0, 300)} | should: ${String(w.should_have || '').slice(0, 300)}`),
    'Fix the reading of records and the decisions in general so these cases come out right, not only these ids. Keep accepting the older guessed shapes as well (the gate fixtures use them). Do not change behaviour the review did not flag.',
  ].join('\n');
}

export const REVIEW_SCHEMA = {
  type: 'object',
  properties: { cases: { type: 'array', items: { type: 'object', properties: {
    request_id: { type: 'string' }, correct: { type: 'boolean' }, problem: { type: 'string' }, should_have: { type: 'string' } } } } },
};

export const REVIEW_SYSTEM = 'You review the first live decisions of an app built from a mold (the client\'s rules). For each case you get the delivery, what the app read from the client\'s systems, the actions it took and its answer. Mark a case correct=false only when the mold clearly calls for a different final outcome: the app asked the customer for something the message or a record it read already gives; it handed off or declined because a field was "missing" or "not verifiable" while the record it read holds that fact under another name or shape; it failed with an error; it posted to a channel or used a value the world refused; or it took an action the rules forbid, or skipped one they require. Do not mark a case wrong for wording, or for a choice the mold leaves open. For a wrong case give the problem and what should have happened, each in at most 30 words. Answer with the JSON object only.';

/** Wrong cases worth a correction round: at least two, or a quarter of what was reviewed. */
export function worthFixing(verdicts, reviewed) {
  const wrong = (verdicts || []).filter(v => v && v.correct === false);
  return { wrong, fix: wrong.length >= 2 || (reviewed > 0 && wrong.length / reviewed >= 0.25 && wrong.length >= 1) };
}
