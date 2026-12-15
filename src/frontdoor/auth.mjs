// Factory contract v1 request authentication.
// Sim Hours sends: X-SimHours-Signature: t=<unix seconds>,v1=<hex HMAC-SHA256 of "<t>.<raw body>"> keyed with the secret (RFC 2104).
//                  The brief also names Authorization: Bearer <secret>; it is checked when present but not required.
import crypto from 'node:crypto';

export function sign(secret, t, rawBody) {
  return crypto.createHmac('sha256', secret).update(`${t}.`).update(rawBody).digest('hex');
}

export function parseSignature(header) {
  if (!header) return null;
  const out = { v1: [] };
  for (const part of String(header).split(',')) {
    const [k, ...rest] = part.trim().split('=');
    const v = rest.join('=');
    if (k === 't') out.t = v;
    else if (k === 'v1') out.v1.push(v);
  }
  return out.t && out.v1.length ? out : null;
}

function safeEqualHex(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length || !/^[0-9a-f]+$/i.test(a)) return false;
  return crypto.timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
}

function safeEqualStr(a, b) {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

/** Standard Webhooks key: a whsec_ secret is base64 after the prefix; anything else is used as UTF-8 bytes. */
function webhookKey(secret) {
  return secret.startsWith('whsec_') ? Buffer.from(secret.slice(6), 'base64') : Buffer.from(secret, 'utf8');
}

export function signStandardWebhook(secret, id, t, rawBody) {
  return crypto.createHmac('sha256', webhookKey(secret)).update(`${id}.${t}.`).update(rawBody).digest('base64');
}

/**
 * Standard Webhooks (standardwebhooks.com): signed content is "<webhook-id>.<webhook-timestamp>.<body>",
 * HMAC-SHA256, base64; webhook-signature is a space-separated list of "v1,<base64>".
 */
function verifyStandardWebhook({ headers, rawBody, secrets, candidates, nowSec, toleranceSec }) {
  const id = headers['webhook-id'], t = headers['webhook-timestamp'];
  if (!id || !t) return { ok: false, reason: 'missing webhook-id or webhook-timestamp' };
  const ts = Number(t);
  if (!Number.isFinite(ts) || Math.abs(nowSec - ts) > toleranceSec) return { ok: false, reason: 'signature timestamp outside tolerance' };
  const given = String(headers['webhook-signature']).split(' ').map(p => p.split(',')).filter(([v]) => v === 'v1').map(([, s]) => s);
  const idx = candidates.find(i => {
    const expected = Buffer.from(signStandardWebhook(secrets[i], id, t, rawBody));
    return given.some(g => { const b = Buffer.from(g || ''); return b.length === expected.length && crypto.timingSafeEqual(b, expected); });
  });
  if (idx === undefined) return { ok: false, reason: 'signature mismatch' };
  return { ok: true, secretIndex: idx };
}

/** Check a webhook the WORLD sends to the app (approval.decided, ...), signed with world.webhook_secret. */
// `secret` may be one secret or a list (every order of a product carries a world; a change order's may differ).
export function verifyWorldWebhook({ headers, rawBody, secret, nowSec = Math.floor(Date.now() / 1000), toleranceSec = 300 }) {
  const secrets = [...new Set([].concat(secret || []).filter(Boolean))];
  if (!secrets.length) return { ok: false, reason: 'no webhook secret for this product' };
  if (!headers['webhook-signature']) return { ok: false, reason: 'missing webhook-signature' };
  return verifyStandardWebhook({ headers, rawBody, secrets, candidates: secrets.map((_, i) => i), nowSec, toleranceSec });
}

/**
 * Check a request. Returns { ok, reason, secretIndex }.
 * - secrets: list of currently accepted registration secrets.
 * - nowSec: current unix time; toleranceSec: allowed clock skew / replay window.
 */
export function verifyRequest({ headers, rawBody, secrets, nowSec = Math.floor(Date.now() / 1000), toleranceSec = 300 }) {
  if (!secrets.length) return { ok: false, reason: 'no registration secret configured' };
  // The signature is what proves a call came from Sim Hours. The real Sim Hours sends no bearer token
  // (contract check, 2026-12-15), so a bearer is optional, but one that is sent must match.
  const auth = headers['authorization'] || '';
  const m = auth.match(/^Bearer\s+(.+)$/i);
  let candidates = secrets.map((s, i) => i);
  if (m) {
    candidates = candidates.filter(i => safeEqualStr(secrets[i], m[1].trim()));
    if (!candidates.length) return { ok: false, reason: 'bearer token does not match the registration secret' };
  }
  // The real Sim Hours signs with Standard Webhooks headers (webhook-id, webhook-timestamp, webhook-signature).
  if (headers['webhook-signature']) return verifyStandardWebhook({ headers, rawBody, secrets, candidates, nowSec, toleranceSec });
  const sig = parseSignature(headers['x-simhours-signature']);
  if (!sig) return { ok: false, reason: 'missing or malformed X-SimHours-Signature' };
  const t = Number(sig.t);
  if (!Number.isFinite(t) || Math.abs(nowSec - t) > toleranceSec) return { ok: false, reason: 'signature timestamp outside tolerance' };
  const idx = candidates.find(i => { const expected = sign(secrets[i], sig.t, rawBody); return sig.v1.some(v => safeEqualHex(v.toLowerCase(), expected)); });
  if (idx === undefined) return { ok: false, reason: 'signature mismatch' };
  return { ok: true, secretIndex: idx };
}
