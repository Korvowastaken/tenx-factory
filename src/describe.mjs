// describe: what this harness is and which coding harnesses and models it routes to (from routing.yaml).
import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';
import { config, ROOT } from './config.mjs';

export function loadRouting() {
  return YAML.parse(fs.readFileSync(path.join(ROOT, 'routing.yaml'), 'utf8'));
}

export function describe() {
  const r = loadRouting();
  const harnesses = Object.entries(r.harnesses).map(([id, h]) => ({ id, kind: h.kind, description: h.description }));
  const models = [...new Set(Object.values(r.stages).flatMap(s => [s.model, ...(s.escalate ? [s.escalate.model] : [])]))];
  return {
    contract_version: '1',
    name: config.name,
    version: config.version,
    repo_url: config.repoUrl,
    harnesses,
    models,
  };
}
