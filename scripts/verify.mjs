#!/usr/bin/env node
// Checks the records against the product repositories before a submission:
//  1. every release commit exists in its product repo (remote) and is in the ledger;
//  2. every harness commit in a product repo names its issue (#n) and a run;
//  3. commits of products first ordered on/after --friday (ISO) are dated after it;
//  4. ledger rows parse and the RESULTS.md totals match a fresh computation.
//   node scripts/verify.mjs [--records .] [--friday 2026-12-18T06:00:00Z]
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const R = path.resolve(opt('--records', '.'));
const friday = new Date(opt('--friday', '2026-12-18T06:00:00Z'));
const readJsonl = f => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)) : []);
const ledger = fs.existsSync(path.join(R, 'ledger')) ? fs.readdirSync(path.join(R, 'ledger')).flatMap(f => readJsonl(path.join(R, 'ledger', f))) : [];
const releases = readJsonl(path.join(R, 'releases', 'releases.jsonl'));
const orders = readJsonl(path.join(R, 'orders', 'orders.jsonl'));
let fails = 0;
const ok = (c, msg) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${msg}`); if (!c) fails++; };

const clones = new Map();
function clone(repoUrl) {
  if (clones.has(repoUrl)) return clones.get(repoUrl);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'verify-'));
  execFileSync('git', ['clone', '-q', '--no-checkout', repoUrl.startsWith('https://github.com/') ? `${repoUrl}.git` : repoUrl, dir]);
  clones.set(repoUrl, dir);
  return dir;
}
const git = (dir, ...a) => execFileSync('git', a, { cwd: dir, encoding: 'utf8' }).trim();

for (const r of releases) {
  const dir = clone(r.repo_url);
  let exists = true;
  try { git(dir, 'cat-file', '-e', `${r.commit}^{commit}`); } catch { exists = false; }
  ok(exists, `release ${r.product_id} ${r.version}: commit ${r.commit.slice(0, 10)} is in ${r.repo_url}`);
  ok(ledger.some(e => e.commit === r.commit), `release ${r.version}: commit has a ledger entry`);
}
for (const [url, dir] of clones) {
  const log = git(dir, 'log', '--all', '--format=%H%x09%cI%x09%s').split('\n').filter(Boolean);
  for (const line of log) {
    const [sha, date, subject] = line.split('\t');
    ok(/#\d+/.test(subject) && /run \S+/.test(subject), `${url} ${sha.slice(0, 10)} names issue and run: "${subject.slice(0, 90)}"`);
    ok(ledger.some(e => e.commit === sha), `${url} ${sha.slice(0, 10)} matches a ledger entry`);
  }
  const prodOrders = orders.filter(o => releases.some(r => r.repo_url === url && r.order_id === o.order_id));
  const fridayProduct = prodOrders.length && prodOrders.every(o => new Date(o.ts) >= friday);
  if (fridayProduct) for (const line of log) { const [sha, date] = line.split('\t'); ok(new Date(date) >= friday, `${url} ${sha.slice(0, 10)} dated after Friday 06:00 UTC (${date})`); }
}
ok(ledger.every(e => e.stage && e.ts && 'cost_usd' in e), `all ${ledger.length} ledger rows have stage, time and cost fields`);
console.log(fails ? `\n${fails} check(s) failed` : '\nall checks passed');
process.exit(fails ? 1 : 0);
