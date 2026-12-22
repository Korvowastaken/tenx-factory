// A fake world for holdout checks: answers read tools from the check's fixtures, records every call,
// and dedupes calls that carry the same idempotency_key the way the real services do.
export class FakeWorldError extends Error {
  constructor(tool, message, transient) { super(`${tool}: ${message}`); this.tool = tool; this.transient = transient; }
}

const norm = v => (typeof v === 'string' ? v.trim().toLowerCase() : v);
export function looseMatch(want, got) {
  if (want === undefined) return true;
  if (want === null) return got === null || got === undefined;
  if (typeof want === 'number') {
    const g = typeof got === 'string' ? Number(got.replace(/[$,]/g, '')) : got;
    return typeof g === 'number' && Math.abs(g - want) < 0.005;
  }
  if (typeof want === 'string' || typeof want === 'boolean') return norm(want) === norm(got);
  if (Array.isArray(want)) return Array.isArray(got) && want.every(w => got.some(g => looseMatch(w, g)));
  if (typeof want === 'object') {
    // Operators first: they apply to strings and other non-objects.
    if ('$contains' in want) return typeof got === 'string' && [].concat(want.$contains).every(s => got.toLowerCase().includes(String(s).toLowerCase()));
    if ('$any' in want) return want.$any.some(w => looseMatch(w, got));
    if ('$exists' in want) return want.$exists ? got !== undefined && got !== null : got === undefined || got === null;
    if (!got || typeof got !== 'object') return false;
    return Object.entries(want).every(([k, w]) => looseMatch(w, got[k]));
  }
  return false;
}

/** The chat channels a mold names, written "#accounts". */
export const channelsIn = text => [...new Set([...String(text || '').matchAll(/(?<![\w&/])#([a-z][a-z0-9_-]+)/g)].map(m => m[1]))];

const emptied = v => Array.isArray(v) ? [] : (v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, emptied(x)])) : v);

export function createFakeWorld(fixtures = {}, { mutatingTools = [], samples = null, toolSchemas = null, channels = null } = {}) {
  const calls = [];       // every call as made
  const effective = [];   // calls that changed something (first use of an idempotency key)
  const seenKeys = new Map();
  const failCounts = new Map();
  let n = 0;
  const isMutating = (tool, args) => mutatingTools.includes(tool) || (args && 'idempotency_key' in args);

  // The deployed app reaches the world through kit/world.mjs, which retries transient errors. This fake replaces
  // that client, so it applies the same retry itself (up to 4 attempts) and records every attempt in `calls`.
  async function call(tool, args = {}, { maxAttempts = 4 } = {}) {
    const max = Math.min(4, maxAttempts);
    for (let attempt = 1; ; attempt++) {
      try { return await callOnce(tool, args); }
      catch (e) { if (!(e instanceof FakeWorldError) || !e.transient || attempt >= max) { e.attempts = attempt; throw e; } }
    }
  }

  async function callOnce(tool, args = {}) {
    calls.push({ tool, args });
    // Like the live world: a tool whose schema forbids extra properties refuses unknown arguments as invalid_args.
    const sch = toolSchemas?.[tool];
    if (sch && sch.additionalProperties === false && sch.properties) {
      const extra = Object.keys(args || {}).filter(k => !(k in sch.properties));
      if (extra.length) throw new FakeWorldError(tool, `{"ok":false,"error":{"code":"invalid_args","message":"${tool}: check arguments (${extra.join(', ')})"}}`, false);
    }
    const list = fixtures[tool] || [];
    // The first matching fixture wins, except an error fixture whose fail_times are used up: then the next one does.
    const failKey = f => `${tool}|${list.indexOf(f)}`;
    const fx = list.find(f => looseMatch(f.when, args) && !(f.error && f.fail_times != null && (failCounts.get(failKey(f)) || 0) >= f.fail_times));
    if (fx?.error) {
      failCounts.set(failKey(fx), (failCounts.get(failKey(fx)) || 0) + 1);
      throw new FakeWorldError(tool, fx.error, /\b5\d\d\b|unavailable|timeout/i.test(fx.error));
    }
    // Like the live world: a chat channel nobody at the client named is refused. Larkspur runs 2 and 3 posted to "kitchen" and
    // "customer-care", which the builder made up; every check passed here and every live post failed with channel_unknown.
    if (channels?.length && !fx && typeof args?.channel === 'string' && !channels.includes(args.channel.replace(/^#/, ''))) {
      throw new FakeWorldError(tool, 'channel_unknown', false);
    }
    if (isMutating(tool, args)) {
      const key = args.idempotency_key ? `${tool}|${args.idempotency_key}` : null;
      if (key && seenKeys.has(key)) return seenKeys.get(key);
      n++;
      let result = fx && 'result' in fx ? structuredClone(fx.result) : (/approval/i.test(tool) ? { approval_id: `AP-${n}`, status: 'pending' } : { ok: true, id: `fx-${n}` });
      if (fx?.refuse) throw new FakeWorldError(tool, fx.refuse, false);
      effective.push({ tool, args, result });
      if (key) seenKeys.set(key, result);
      return result;
    }
    if (fx && 'result' in fx) return structuredClone(fx.result);
    // A search/list tool with no fixture: the real service would answer "no results", so answer with the
    // practice sample's shape and every list emptied.
    let sample = samples?.[tool]?.find(x => x.result && !x.result.error && !x.error)?.result;
    if (sample && typeof sample === 'object' && Object.keys(sample).length === 1 && 'result' in sample) sample = sample.result;
    if (sample && /find|search|list|returns|history/i.test(tool)) return emptied(structuredClone(sample));
    throw new FakeWorldError(tool, 'not found (no fixture)', false);
  }
  return { call, listTools: async () => [], calls, effective };
}
