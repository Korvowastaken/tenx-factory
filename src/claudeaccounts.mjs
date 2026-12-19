// Claude subscription accounts the builder may sign in with, in order. When one hits its usage limit it rests until its
// reset (or an hour) and the next one takes over; OpenRouter comes after all of them (Robel, 2026-12-16: second account,
// then the third, then OpenRouter). Tokens come from env only (CLAUDE_CODE_OAUTH_TOKEN, CLAUDE_CODE_OAUTH_TOKEN_3, ...).
const resting = new Map(); // token index -> ms until usable

export function claudeTokens() {
  const env = process.env;
  return [env.CLAUDE_CODE_OAUTH_TOKEN, env.CLAUDE_CODE_OAUTH_TOKEN_2, env.CLAUDE_CODE_OAUTH_TOKEN_3, env.CLAUDE_CODE_OAUTH_TOKEN_4]
    .map((t, i) => ({ token: t, name: ['second', 'account-2', 'third', 'account-4'][i] })).filter(x => x.token);
}

/** The accounts not resting now, in order; `first` (an account name) moves that account to the front. */
export function usableAccounts(now = Date.now(), first = null) {
  const only = (process.env.TENX_BUILDER_ACCOUNTS || '').split(',').map(x => x.trim()).filter(Boolean);
  const list = claudeTokens().filter(a => !(resting.get(a.name) > now) && (!only.length || only.includes(a.name)));
  const i = first ? list.findIndex(a => a.name === first) : -1;
  return i > 0 ? [list[i], ...list.slice(0, i), ...list.slice(i + 1)] : list;
}

export const isUsageLimit = e => /hit your .*limit|usage limit|rate.?limit|5-hour limit|weekly limit/i.test(String(e?.message || e));

/** Rest an account after a usage-limit error, until the reset it names or an hour. */
export function rest(name, err, now = Date.now()) {
  resting.set(name, now + 60 * 60000);
  return resting.get(name);
}
