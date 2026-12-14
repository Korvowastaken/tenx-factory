// Guiderails held by the harness: per-run kill switch and budget.
import fs from 'node:fs';
import path from 'node:path';
import { config } from './config.mjs';
import { kvGet, kvSet } from './store.mjs';

const killDir = path.join(config.home, 'kill');
fs.mkdirSync(killDir, { recursive: true });

// The kill switch is a file, so a person can pull it with `touch var/kill/<run_id>` (or var/kill/ALL) without the harness.
export function isKilled(product) {
  return fs.existsSync(path.join(killDir, 'ALL')) || (product?.run_id && fs.existsSync(path.join(killDir, product.run_id)))
    || (product?.product_id && fs.existsSync(path.join(killDir, product.product_id)));
}
export function killFileFor(product) { return path.join(killDir, product.product_id); }

export function spent(runId) { return kvGet(`spend:${runId}`, 0); }
export function addSpend(runId, usd) { const v = spent(runId) + (usd || 0); kvSet(`spend:${runId}`, v); return v; }
export function budgetLeft(runId) { return config.budgetUsd - spent(runId); }
export class BudgetExceeded extends Error {}
export function assertBudget(runId, needUsd = 0) {
  if (fs.existsSync(path.join(killDir, 'ALL')) || fs.existsSync(path.join(killDir, runId))) throw new BudgetExceeded(`kill switch on for run ${runId}`);
  if (spent(runId) + needUsd > config.budgetUsd) throw new BudgetExceeded(`run ${runId} budget $${config.budgetUsd} reached (spent $${spent(runId).toFixed(4)})`);
}

// OpenRouter daily cap (owner's instruction: at most $3 a day).
const OR_CAP = Number(process.env.TENX_OPENROUTER_DAILY_USD || 3);
export function openrouterSpendToday() { return kvGet(`openrouter:${new Date().toISOString().slice(0, 10)}`, 0); }
export function addOpenrouterSpend(usd) { const k = `openrouter:${new Date().toISOString().slice(0, 10)}`; kvSet(k, kvGet(k, 0) + (usd || 0)); }
export function openrouterAllowed(estUsd = 0.01) { return openrouterSpendToday() + estUsd <= OR_CAP; }
