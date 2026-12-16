// Analyse without an agent: call every service tool of the PRACTICE copy once with schema-shaped arguments and
// write what came back to docs/samples.json and docs/world.md, for the builder and the examiner.
// The agent version spent 330-470k tokens per run mostly learning the same error and result shapes
// (practice-1..5, 2026-12-15). Ids found in list/find results are followed once, so seeded practice data is used.
import fs from 'node:fs';
import path from 'node:path';

const SKIP = new Set(['ask_person', 'mark_build_complete', 'report_change_live', 'practice_reset']);
// Tools about the run itself (ids of the run, order, people): their ids are no sign of client records.
const META = new Set(['view', 'read_brief']);

/** A placeholder value for one input property, from its name and JSON schema. */
function placeholder(name, schema = {}, found = {}) {
  if (found[name] !== undefined) return found[name];
  if (schema.enum?.length) return schema.enum[0];
  const t = Array.isArray(schema.type) ? schema.type.find(x => x !== 'null') : schema.type;
  if (t === 'number' || t === 'integer') return /day/i.test(name) ? 90 : 1;
  if (t === 'boolean') return false;
  if (t === 'array') return [];
  if (t === 'object') return {};
  if (/email/i.test(name)) return 'probe@example.com';
  if (/channel/i.test(name)) return found.channel || '#probe';
  if (/body|text|summary|reason|note/i.test(name)) return 'probe';
  return `probe-${name}`;
}

/** Remember id-like values from a result so later get_* calls can use real ones. */
// A value the probe itself sent (a tool echoing its arguments back) is no sign of client data: practice-7 took the
// echoed placeholder email as data and started the exploring agent on an empty practice copy.
function harvest(value, found, depth = 0, sent = new Set()) {
  if (!value || typeof value !== 'object' || depth > 4) return;
  if (Array.isArray(value)) { for (const v of value.slice(0, 3)) harvest(v, found, depth + 1, sent); return; }
  for (const [k, v] of Object.entries(value)) {
    if ((typeof v === 'string' || typeof v === 'number') && /(_id|_number|^email$|^id$|^slug$)/i.test(k) && found[k] === undefined && !sent.has(v)) found[k] = v;
    else if (typeof v === 'object') harvest(v, found, depth + 1, sent);
  }
}

const trim = (v, depth = 0) => {
  if (Array.isArray(v)) return v.slice(0, 2).map(x => trim(x, depth + 1));
  if (v && typeof v === 'object') return depth > 5 ? '{...}' : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, trim(x, depth + 1)]));
  return typeof v === 'string' && v.length > 200 ? v.slice(0, 200) + '...' : v;
};

function shapeOf(v, depth = 0) {
  if (Array.isArray(v)) return v.length ? [shapeOf(v[0], depth + 1)] : [];
  if (v && typeof v === 'object') return depth > 4 ? 'object' : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, shapeOf(x, depth + 1)]));
  return v === null ? 'null' : typeof v;
}

/**
 * Probe the practice copy. fw: the factory world handle (src/worldfactory.mjs). tools: MCP tool list.
 * Returns { covered (tools that answered with a result), errors, total, practice_copy, writes_probed, reset_error }.
 */
export async function probeWorld({ fw, tools, dir }) {
  const services = tools.filter(t => !SKIP.has(t.name));
  const reads = services.filter(t => !('idempotency_key' in (t.inputSchema?.properties || {})));
  const writes = services.filter(t => 'idempotency_key' in (t.inputSchema?.properties || {}));
  // Lists and finds first, so their ids can feed the get calls.
  reads.sort((a, b) => Number(/get_/.test(a.name)) - Number(/get_/.test(b.name)));
  const found = {};
  const samples = {};
  const call = async (t, args) => {
    try { const result = await fw.call(t.name, args); if (!META.has(t.name)) harvest(result, found, 0, new Set(Object.values(args))); return { args, result }; }
    catch (e) { return { args, error: String(e?.message || e).slice(0, 300) }; }
  };
  for (const t of reads) {
    const props = t.inputSchema?.properties || {};
    const args = Object.fromEntries(Object.entries(props).map(([k, s]) => [k, placeholder(k, s, found)]));
    samples[t.name] = [await call(t, args)];
  }
  // Writes only when the world confirms this is the disposable practice copy, once each, to see their result
  // shape; the copy is reset afterwards and a failed reset is reported.
  let practiceCopy = false;
  try { practiceCopy = (await fw.call('view', {}))?.copy === 'practice'; } catch {}
  for (const t of practiceCopy ? writes : []) {
    const props = t.inputSchema?.properties || {};
    const args = Object.fromEntries(Object.entries(props).filter(([k]) => k !== 'idempotency_key').map(([k, s]) => [k, placeholder(k, s, found)]));
    samples[t.name] = [await call(t, { ...args, idempotency_key: `probe-${t.name}` })];
  }
  let resetError = null;
  if (practiceCopy && writes.length) { try { await fw.call('practice_reset', {}); } catch (e) { resetError = String(e?.message || e).slice(0, 200); } }

  // Only real answers count; an error shows a tool's failure shape but is no example of its result.
  const answered = Object.values(samples).filter(s => s[0].result !== undefined).length;
  const errors = Object.values(samples).filter(s => s[0].error).length;
  fs.writeFileSync(path.join(dir, 'docs', 'samples.json'), JSON.stringify(Object.fromEntries(Object.entries(samples).map(([k, v]) => [k, v.map(trim)])), null, 1) + '\n');
  const lines = ['# The client\'s systems (from probing the practice copy)', '',
    'Each tool was called once on the PRACTICE copy with placeholder arguments. "Result shape" lists the field names and types that came back; an error shows how that tool reports a failure. Tools that change something take an `idempotency_key` (the kit sets it).', ''];
  for (const t of services) {
    const s = samples[t.name]?.[0] || {};
    const props = t.inputSchema?.properties || {};
    const req = new Set(t.inputSchema?.required || []);
    lines.push(`## ${t.name}${writes.includes(t) ? ' (changes something)' : ''}`);
    if (t.description) lines.push(t.description.replace(/\s+/g, ' ').slice(0, 400));
    lines.push(`Arguments: ${Object.entries(props).filter(([k]) => k !== 'idempotency_key').map(([k, p]) => `${k}${req.has(k) ? '' : '?'}: ${p.enum ? `one of ${p.enum.map(v => JSON.stringify(v)).join(' | ')}` : [].concat(p.type || 'any').join('|')}`).join(', ') || 'none'}`);
    if (s.result !== undefined) lines.push(`Result shape: \`${JSON.stringify(shapeOf(s.result)).slice(0, 700)}\``);
    if (s.error) lines.push(`Error seen: \`${s.error.slice(0, 200)}\``);
    // Halden run 1 (2026-12-16): the practice copy had no orders, fixtures guessed `lines: [...]` and the live world sent
    // {order: {lines: {L1: {...}}}}. Say plainly when nobody has seen the shape.
    if (s.result === undefined && !writes.includes(t)) lines.push('Result shape: NOT SEEN (the practice copy had no record). The live world may wrap the record in its noun (`{order: {...}}`) and key collections by id (`{L1: {line_id: "L1", ...}}`) instead of a list. Read it only through `ctx.world.call`, which accepts both: wrapped or not, lists or id-keyed objects read as arrays.');
    lines.push('');
  }
  fs.writeFileSync(path.join(dir, 'docs', 'world.md'), lines.join('\n'));
  // The agent can only learn more when the copy holds data the probe could not follow: a list or find returned
  // records (ids were harvested) and calls still failed. An empty practice copy teaches the agent nothing more
  // (practice-6b: it spent 411k tokens to report the same "not found" answers).
  const seenData = Object.keys(found).length > 0;
  const needAgent = seenData && answered * 2 < services.length;
  return { covered: answered, errors, total: services.length, practice_copy: practiceCopy, writes_probed: practiceCopy ? writes.length : 0, reset_error: resetError, seen_data: seenData, need_agent: needAgent };
}
