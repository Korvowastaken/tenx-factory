import test from 'node:test';
import assert from 'node:assert/strict';

test('Claude accounts are used in order and a limited one rests', async () => {
  process.env.CLAUDE_CODE_OAUTH_TOKEN = 'tok-a'; process.env.CLAUDE_CODE_OAUTH_TOKEN_3 = 'tok-c';
  const m = await import('../src/claudeaccounts.mjs');
  assert.deepEqual(m.usableAccounts().map(a => a.name), ['second', 'third']);
  assert.ok(m.isUsageLimit(new Error("claude exited 1: success: You've hit your 5-hour limit · resets 5:20pm")));
  assert.ok(!m.isUsageLimit(new Error('claude exited 1: syntax error')));
  m.rest('second', new Error('limit'));
  assert.deepEqual(m.usableAccounts().map(a => a.token), ['tok-c']);
  assert.deepEqual(m.usableAccounts(Date.now() + 2 * 3600000).map(a => a.name), ['second', 'third']);
});
