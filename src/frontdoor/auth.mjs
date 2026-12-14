// Factory contract v1 request authentication.
// Sim Hours sends: Authorization: Bearer <registration secret>
//                  X-SimHours-Signature: t=<unix seconds>,v1=<hex HMAC-SHA256 of "<t>.<raw body>"> keyed with the secret (RFC 2104).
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

/**
 * Check a request. Returns { ok, reason, secretIndex }.
 * - secrets: list of currently accepted registration secrets.
 * - nowSec: current unix time; toleranceSec: allowed clock skew / replay window.
 */
export function verifyRequest({ headers, rawBody, secrets, nowSec = Math.floor(Date.now() / 1000), toleranceSec = 300 }) {
  if (!secrets.length) return { ok: false, reason: 'no registration secret configured' };
  const auth = headers['authorization'] || '';
  const m = auth.match(/^Bearer\s+(.+)$/i);
  if (!m) return { ok: false, reason: 'missing bearer token' };
  const idx = secrets.findIndex(s => safeEqualStr(s, m[1].trim()));
  if (idx < 0) return { ok: false, reason: 'bearer token does not match the registration secret' };
  const sig = parseSignature(headers['x-simhours-signature']);
  if (!sig) return { ok: false, reason: 'missing or malformed X-SimHours-Signature' };
  const t = Number(sig.t);
  if (!Number.isFinite(t) || Math.abs(nowSec - t) > toleranceSec) return { ok: false, reason: 'signature timestamp outside tolerance' };
  const expected = sign(secrets[idx], sig.t, rawBody);
  if (!sig.v1.some(v => safeEqualHex(v.toLowerCase(), expected))) return { ok: false, reason: 'signature mismatch' };
  return { ok: true, secretIndex: idx };
}
