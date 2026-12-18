// The gate: a version is released only when every holdout check passes (money checks 3 times each) and every
// mold rule has at least one check. Records go to gates/<product>.jsonl (public summary; full failures stay in
// the holdout store). Mutation testing plants bugs in a released version and records which checks catch them.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { runChecks, stageForGate, uncovered, holdoutFile } from './examiner.mjs';
import { appendJsonl, safeName } from './records.mjs';
import { log } from './log.mjs';
import { isMoneyTool } from './checkquality.mjs';

export async function gate({ product, version, appDir, mold, checksDoc, moldVersion, order }) {
  const appCopy = await stageForGate(product.product_id, version, appDir);
  const checksFile = holdoutFile(product.product_id, moldVersion);
  const t0 = Date.now();
  const res = await runChecks({ productId: product.product_id, version, appCopy, checksFile });
  const missing = uncovered(mold, checksDoc.checks.filter(c => !c.retracted));
  // A check the review never judged (c.unreviewed) does not block on its own: its failure is waived when the app moved
  // no money in any trial. Money moved in a failed check always blocks. A check the gate could not judge (reader model
  // down, r.not_judged) blocks the release but is not shown to the builder as a fault.
  const byId = id => checksDoc.checks.find(x => x.id === id) || {};
  for (const r of res.results) {
    if (r.pass || !byId(r.id).unreviewed || r.not_judged) continue;
    const moved = [...(r.tools_all || []), ...((r.first_failure?.observed || []).map(o => o.tool))].some(t => isMoneyTool(t, mold));
    if (!moved) r.waived = true;
  }
  const waived = res.results.filter(r => r.waived).map(r => r.id);
  const notJudged = res.results.filter(r => r.not_judged).map(r => r.id);
  const failed = res.failed - waived.length;
  const pass = failed === 0 && res.total > 0 && missing.length === 0;
  const record = {
    ts: new Date().toISOString(), run_id: order.run_id, order_id: order.order_id, product_id: product.product_id, version, mold_version: moldVersion,
    checks_sha256: checksDoc.sha256, total: res.total, passed: res.passed, failed, uncovered_rules: missing,
    waived_unreviewed: waived, not_judged: notJudged, reader_failures: res.reader_failures || 0,
    money_checks: res.results.filter(r => r.money).length, money_trials_each: 3, duration_ms: Date.now() - t0,
    verdict: pass ? 'release' : 'block',
    // A failed check also keeps what the builder is told (required behaviour, what the app did), never the expectation,
    // so a blocked run can be diagnosed from the record.
    results: res.results.map(r => ({ id: r.id, rules: r.rules, money: r.money, trials: r.trials, passes: r.passes, pass: r.pass,
      ...(r.waived ? { waived: true } : {}), ...(r.not_judged ? { not_judged: true } : {}), ...(r.tools_all ? { tools_all: r.tools_all } : {}),
      ...(r.pass ? {} : { required_behaviour: (checksDoc.checks.find(x => x.id === r.id) || {}).builder_hint, what_the_app_did: r.first_failure?.observed,
        statuses: r.first_failure?.statuses, problems: r.first_failure?.problems }) })),
  };
  appendJsonl(`gates/${safeName(product.product_id)}.jsonl`, record);
  log('gate.verdict', { product: product.product_id, version, verdict: record.verdict, passed: res.passed, total: res.total, missing, waived, not_judged: notJudged, reader_failures: record.reader_failures });
  // What the builder may see: which behaviours failed, in rule terms, and what its own app did. No expected values, no fixtures.
  // D6: the builder also gets the failed checks' INPUTS (deliveries and read fixtures), never their expectations.
  // Each disclosed check is logged and must be backed by fresh, undisclosed checks before release.
  const feedback = res.results.filter(r => !r.pass && !r.waived && !r.not_judged).map(r => {
    const c = checksDoc.checks.find(x => x.id === r.id) || {};
    const fixtures = Object.fromEntries(Object.entries(c.world || {}).map(([tool, fxs]) => [tool, (fxs || []).map(f => ({ when: f.when, ...(f.result ? { result: f.result } : {}), ...(f.error ? { error: f.error, fail_times: f.fail_times } : {}) }))]));
    return { check: r.id, rules: r.rules, required_behaviour: c.builder_hint || c.title,
      inputs: { deliveries: (c.steps || []).map(s => s.delivery), world_data: fixtures },
      what_the_app_did: r.first_failure?.observed, statuses: r.first_failure?.statuses };
  });
  const disclosed = feedback.map(f => f.check);
  for (const c of checksDoc.checks) if (disclosed.includes(c.id)) c.disclosed = true;
  if (disclosed.length) appendJsonl(`gates/${safeName(product.product_id)}.disclosed.jsonl`, { ts: new Date().toISOString(), run_id: order.run_id, version, disclosed });
  return { pass, record, feedback, raw: res, appCopy, checksFile };
}

// Mutation operators applied to the released logic and policy. Each mutant is one small planted bug.
function mutants(appDir) {
  const out = [];
  const policyPath = path.join(appDir, 'app', 'policy.json');
  const policy = JSON.parse(fs.readFileSync(policyPath, 'utf8'));
  for (const [k, v] of Object.entries(policy.parameters || {})) {
    if (typeof v === 'number' && v !== 0) out.push({ id: `param:${k}+`, file: 'app/policy.json', apply: p => { p.parameters[k] = v + (Number.isInteger(v) ? 1 : 0.1 * v); return p; } });
  }
  if (policy.guard?.approval_limit != null) out.push({ id: 'guard:limit-off', file: 'app/policy.json', apply: p => { p.guard.approval_limit = null; p.parameters = Object.fromEntries(Object.entries(p.parameters).map(([k, v]) => [k, /approv/i.test(k) && typeof v === 'number' ? 1e9 : v])); return p; } });
  const logic = fs.readFileSync(path.join(appDir, 'app', 'logic.mjs'), 'utf8');
  const ops = [[/ > /g, ' >= ', 'gt->ge'], [/ >= /g, ' > ', 'ge->gt'], [/ < /g, ' <= ', 'lt->le'], [/ <= /g, ' < ', 'le->lt'], [/ - /g, ' + ', 'minus->plus'], [/ === true/g, ' === false', 'true->false']];
  for (const [re, rep, name] of ops) {
    const hits = [...logic.matchAll(re)].slice(0, 3);
    hits.forEach((m, i) => out.push({ id: `code:${name}#${i + 1}`, file: 'app/logic.mjs', text: logic.slice(0, m.index) + rep + logic.slice(m.index + m[0].length) }));
  }
  return out.slice(0, 24);
}

export async function mutationRun({ product, version, appDir, moldVersion, order }) {
  const ms = mutants(appDir);
  const results = [];
  for (const m of ms) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mut-'));
    fs.cpSync(appDir, dir, { recursive: true, filter: s => !s.includes(`${path.sep}.git`) && !s.endsWith('node_modules') });
    if (m.apply) {
      const p = path.join(dir, 'app', 'policy.json');
      fs.writeFileSync(p, JSON.stringify(m.apply(JSON.parse(fs.readFileSync(p, 'utf8'))), null, 2));
    } else fs.writeFileSync(path.join(dir, m.file), m.text);
    try {
      const copy = await stageForGate(product.product_id, `${version}-mut-${results.length}`, dir);
      const res = await runChecks({ productId: product.product_id, version, appCopy: copy, checksFile: holdoutFile(product.product_id, moldVersion) });
      results.push({ mutant: m.id, file: m.file, killed: res.failed > 0, caught_by: res.results.filter(r => !r.pass).map(r => r.id) });
      fs.rmSync(copy, { recursive: true, force: true });
    } catch (e) { results.push({ mutant: m.id, file: m.file, killed: null, error: String(e).slice(0, 200) }); }
    fs.rmSync(dir, { recursive: true, force: true });
  }
  const rec = { ts: new Date().toISOString(), run_id: order?.run_id, product_id: product.product_id, version, mold_version: moldVersion,
    mutants: results.length, killed: results.filter(r => r.killed).length, survived: results.filter(r => r.killed === false).map(r => r.mutant), results };
  appendJsonl(`mutations/${safeName(product.product_id)}.jsonl`, rec);
  return rec;
}
