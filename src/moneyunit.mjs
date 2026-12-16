// The world's money unit, read from its tool docs. One function for the builder's policy and the examiner's
// fixtures: two copies drifted apart once (2026-12-16, "Minor units." read as cents by one and dollars by the other).
export function moneyUnitFromText(text) {
  if (process.env.TENX_MONEY_UNIT) return process.env.TENX_MONEY_UNIT;
  return /\b(in|us|integer)\s+cents\b|amounts?\s+(are\s+)?(in\s+)?cents|\bcents\b|minor[\s_-]+units?/i.test(String(text || '')) ? 'cents' : 'dollars';
}
