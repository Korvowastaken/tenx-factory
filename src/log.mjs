// One JSON line per event to stdout (journald under systemd) and to var/logs/harness.jsonl.
// Never pass secrets or tokens in fields: redact() strips the known secret-looking keys as a backstop.
import fs from 'node:fs';
import path from 'node:path';
import { config } from './config.mjs';

const dir = path.join(config.home, 'logs');
fs.mkdirSync(dir, { recursive: true });
const stream = fs.createWriteStream(path.join(dir, 'harness.jsonl'), { flags: 'a' });
const SECRET_KEYS = /token|secret|api_key|apikey|authorization|password|key$/i;

export function redact(v, depth = 0) {
  if (depth > 6 || v == null) return v;
  if (Array.isArray(v)) return v.map(x => redact(x, depth + 1));
  if (typeof v === 'object') {
    const o = {};
    for (const [k, x] of Object.entries(v)) o[k] = SECRET_KEYS.test(k) && typeof x === 'string' ? '[redacted]' : redact(x, depth + 1);
    return o;
  }
  return v;
}

export function log(event, fields = {}) {
  const line = JSON.stringify({ ts: new Date().toISOString(), event, ...redact(fields) });
  stream.write(line + '\n');
  if (process.env.TENX_QUIET !== '1') console.log(line);
}
