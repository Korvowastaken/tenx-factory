// describe: what this harness is and which coding harnesses and models it routes to (from routing.yaml).
import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';
import { config, ROOT } from './config.mjs';

export const freeModels = () => process.env.TENX_FREE_MODELS === '1';

export function loadRouting() {
  const r = YAML.parse(fs.readFileSync(path.join(ROOT, 'routing.yaml'), 'utf8'));
  // TENX_FREE_MODELS=1: every stage on OpenRouter's free models (routing.yaml free_profile).
  if (freeModels() && r.free_profile) for (const [k, v] of Object.entries(r.free_profile.stages || {})) r.stages[k] = { ...r.stages[k], ...v };
  return r;
}

export function describe() {
  const r = loadRouting();
  // Plain name lists: Sim Hours' health check refused harnesses as objects (code output_schema, 2026-12-15).
  const harnesses = Object.keys(r.harnesses);
  const models = [...new Set(Object.values(r.stages).flatMap(s => [s.model, ...(s.escalate ? [s.escalate.model] : [])]))].filter(m => m && m !== 'none');
  return {
    contract_version: '1',
    name: config.name,
    version: config.version,
    repo_url: config.repoUrl,
    harnesses,
    models,
  };
}
