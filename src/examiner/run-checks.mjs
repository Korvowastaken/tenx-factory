#!/usr/bin/env node
// Runs holdout checks against one app version. Runs as the examiner (its own Unix user on the VPS), reading the
// checks from the holdout store and the app from a read-only copy. Prints a JSON verdict on stdout.
//   node run-checks.mjs <appDir> <checksFile> [--repeat-money 3] [--only id,id]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createFakeWorld, looseMatch, channelsIn } from './fakeworld.mjs';

const [appDir, checksFile, ...rest] = process.argv.slice(2);
const opt = k => { const i = rest.indexOf(k); return i >= 0 ? rest[i + 1] : null; };
const repeatMoney = Number(opt('--repeat-money') || 3);
const only = opt('--only')?.split(',');

const { createRuntime } = await import(pathToFileURL(path.join(appDir, 'kit', 'runtime.mjs')).href);
// The same module instance the runtime uses: counts readings that failed (older kits have no readerStats).
const { readerStats = null } = await import(pathToFileURL(path.join(appDir, 'kit', 'reader.mjs')).href).catch(() => ({}));
const readerFails = () => readerStats?.failures || 0;
const policy = JSON.parse(fs.readFileSync(path.join(appDir, 'app', 'policy.json'), 'utf8'));
const checksDoc = JSON.parse(fs.readFileSync(checksFile, 'utf8'));
const checks = (checksDoc.checks || []).filter(c => !c.retracted && (!only || only.includes(c.id)));

function subst(v, vars) {
  if (typeof v === 'string') return v.replace(/\$\{(\w+)\}/g, (_, k) => (vars[k] ?? `\${${k}}`));
  if (Array.isArray(v)) return v.map(x => subst(x, vars));
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, subst(x, vars)]));
  return v;
}

// The world's own tool schemas, so the fake refuses arguments the live tools refuse (Halden run 2, 2026-12-16: every
// live helpdesk_get_ticket failed on an idempotency_key the fake world had accepted).
let channels = [];
try { channels = channelsIn(fs.readdirSync(path.join(appDir, 'mold')).filter(f => f.endsWith('.yaml')).map(f => fs.readFileSync(path.join(appDir, 'mold', f), 'utf8')).join('\n')); } catch {}
let toolSchemas = null;
try { toolSchemas = Object.fromEntries(JSON.parse(fs.readFileSync(path.join(appDir, 'docs', 'world-tools.json'), 'utf8')).map(t => [t.name, t.input || t.inputSchema])); } catch {}

async function runOnce(check, trial) {
  const fails0 = readerFails();
  const stateDir = fs.mkdtempSync(path.join(os.tmpdir(), `chk-${check.id}-`));
  const world = createFakeWorld(check.world || {}, { mutatingTools: checksDoc.mutating_tools || [], samples: checksDoc.samples || null, toolSchemas, channels });
  const logic = await import(pathToFileURL(path.join(appDir, 'app', 'logic.mjs')).href + `?t=${check.id}-${trial}`);
  const rt = createRuntime({ productId: 'check', version: 'candidate', policy, logic, world, stateDir, killFile: null });
  const vars = {};
  const statuses = [];
  const problems = [];
  let i = 0;
  for (const step of check.steps || []) {
    i++;
    // Capture values from effective calls so far (e.g. the approval id the app got).
    for (const [name, spec] of Object.entries(check.capture || { approval_id: { tool_pattern: 'approval', field: 'approval_id' } })) {
      const hit = world.effective.find(c => (spec.tool ? c.tool === spec.tool : new RegExp(spec.tool_pattern || 'approval', 'i').test(c.tool)));
      if (hit && hit.result?.[spec.field] !== undefined) vars[name] = hit.result[spec.field];
    }
    const d = subst(step.delivery, vars);
    const delivery = { request_id: d.request_id || `${check.id}-r${i}`, product_id: 'check', ...d };
    let out;
    try { out = await rt.deliver(delivery); } catch (e) { out = { status: 'error', summary: String(e) }; }
    statuses.push(out.status);
    // handled and deferred both mean "accepted" (the contract: deferred = accepted, finished later, e.g. after an
    // approval). The examiner kept requiring handled where the app correctly answered deferred (practice-4,
    // 2026-12-15), so only accepted vs rejected is checked; the side effects carry the rest.
    const accepted = s => (s === 'handled' || s === 'deferred' ? 'accepted' : s);
    if (step.expect_status && ![].concat(step.expect_status).map(accepted).includes(accepted(out.status))) problems.push(`step ${i}: status ${out.status}, expected ${[].concat(step.expect_status).join('|')}`);
  }
  const ex = check.expect || {};
  for (const c of ex.calls || []) {
    // The kit sets idempotency keys itself; an expectation about their value is not the app's behaviour.
    const want = c.args ? Object.fromEntries(Object.entries(c.args).filter(([k]) => k !== 'idempotency_key')) : c.args;
    const matching = world.effective.filter(e => e.tool === c.tool && looseMatch(want, e.args));
    const n = c.count ?? 1;
    const ok = c.count === undefined && c.at_least ? matching.length >= c.at_least : matching.length === n;
    if (!ok) problems.push(`expected ${n} effective ${c.tool} call(s) matching ${JSON.stringify(c.args || {})}, saw ${matching.length}`);
  }
  for (const t of ex.no_calls || []) {
    const hits = world.effective.filter(e => e.tool === t);
    if (hits.length) problems.push(`expected no ${t} call, saw ${hits.length}`);
  }
  if (ex.max_effective_calls != null && world.effective.length > ex.max_effective_calls) problems.push(`expected at most ${ex.max_effective_calls} side effects, saw ${world.effective.length}`);
  fs.rmSync(stateDir, { recursive: true, force: true });
  return {
    pass: problems.length === 0, problems, statuses, reader_down: readerFails() > fails0, tools: [...new Set(world.effective.map(e => e.tool))],
    observed: world.effective.map(e => ({ tool: e.tool, args: Object.fromEntries(Object.entries(e.args).filter(([k]) => k !== 'idempotency_key').map(([k, v]) => [k, typeof v === 'string' ? v.slice(0, 160) : v])) })),
  };
}

async function runCheck(check) {
  const trials = check.money ? repeatMoney : 1;
  const runs = [];
  for (let t = 0; t < trials; t++) {
    try { runs.push(await runOnce(check, t)); }
    catch (e) { runs.push({ pass: false, problems: [`check crashed: ${String(e?.message || e).slice(0, 200)}`], statuses: [], observed: [], tools: [] }); }
  }
  const failing = runs.filter(r => !r.pass);
  return { id: check.id, rules: check.rules, title: check.title, money: !!check.money, trials, pass: !failing.length, passes: runs.length - failing.length,
    first_failure: failing[0] || null, reader_down: failing.some(r => r.reader_down),
    // Every side-effect tool any failing trial called, so a wrong payment in a later trial is not missed.
    tools_all: [...new Set(failing.flatMap(r => r.tools || []))] };
}

const results = [];
for (const check of checks) results.push(await runCheck(check));
// Checks that failed while the reader model was down run once more at the end; if the reader is still down they are
// not judged (they block a release but tell the builder nothing).
for (let i = 0; i < results.length; i++) {
  if (results[i].pass || !results[i].reader_down) continue;
  const again = await runCheck(checks.find(c => c.id === results[i].id));
  results[i] = again.pass || !again.reader_down ? again : { ...again, not_judged: true };
}
const passed = results.filter(r => r.pass).length;
process.stdout.write(JSON.stringify({ total: results.length, passed, failed: results.length - passed, reader_failures: readerFails(), results }) + '\n');
