// Append-only records that graders read: ledger/, deliveries/, conversations/, gates/, releases/.
import fs from 'node:fs';
import path from 'node:path';
import { config } from './config.mjs';

export function recordPath(rel) {
  const p = path.join(config.recordsDir, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  return p;
}
export function appendJsonl(rel, obj) {
  fs.appendFileSync(recordPath(rel), JSON.stringify(obj) + '\n');
}
export function writeFile(rel, text) {
  fs.writeFileSync(recordPath(rel), text);
}
export const safeName = s => String(s || 'unknown').replace(/[^A-Za-z0-9._-]+/g, '-').slice(0, 80);
