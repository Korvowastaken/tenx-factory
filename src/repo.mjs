// A home per product: a git repository with issues, created and written by the harness.
// VPS: a public GitHub repo under the harness's account, created with `gh` (known gap: a personal account, not a GitHub App).
// Sandbox: SIMHOURS_GIT_REMOTE; issues are then kept as files in the repo (issues/NNN.md) because a plain git remote has none.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs';
import path from 'node:path';
import { config } from './config.mjs';
import { log } from './log.mjs';

const exec = promisify(execFile);
const gitEnv = () => ({
  ...process.env,
  GIT_AUTHOR_NAME: config.gitAuthor.name, GIT_AUTHOR_EMAIL: config.gitAuthor.email,
  GIT_COMMITTER_NAME: config.gitAuthor.name, GIT_COMMITTER_EMAIL: config.gitAuthor.email,
});

export async function git(dir, ...args) {
  const { stdout } = await exec('git', args, { cwd: dir, env: gitEnv(), maxBuffer: 20 * 1024 * 1024 });
  return stdout.trim();
}
async function gh(...args) {
  const { stdout } = await exec('gh', args, { maxBuffer: 20 * 1024 * 1024 });
  return stdout.trim();
}

const useGitHub = () => !config.gitRemote;

function remoteFor(slug) {
  const r = config.gitRemote;
  if (r.includes('{repo}')) return r.replace('{repo}', slug);
  if (/\.git$/.test(r)) return r; // one remote for all products: each product pushes its own branch
  return `${r.replace(/\/$/, '')}/${slug}.git`;
}
export const branchFor = slug => (config.gitRemote && /\.git$/.test(config.gitRemote) && !config.gitRemote.includes('{repo}') ? slug : 'main');

/** Create (or reuse) the product repo and a local working clone at `dir`. Returns { repoUrl, remote }. */
export async function createProductRepo({ slug, description, dir }) {
  fs.mkdirSync(dir, { recursive: true });
  let repoUrl, remote;
  if (useGitHub()) {
    const full = `${config.ghOwner}/${slug}`;
    try { await gh('repo', 'view', full, '--json', 'name'); log('repo.exists', { full }); }
    catch { await gh('repo', 'create', full, '--public', '--description', description.slice(0, 300)); log('repo.created', { full }); }
    repoUrl = `https://github.com/${full}`;
    remote = `https://github.com/${full}.git`;
  } else {
    remote = remoteFor(slug);
    repoUrl = remote;
    // A local path remote (tests): create the bare repository if it is missing.
    if (remote.startsWith('/') && !fs.existsSync(remote)) { fs.mkdirSync(remote, { recursive: true }); await git(remote, 'init', '-q', '--bare', '-b', branchFor(slug)); }
  }
  if (!fs.existsSync(path.join(dir, '.git'))) {
    await git(dir, 'init', '-q', '-b', branchFor(slug));
    await git(dir, 'remote', 'add', 'origin', remote);
  }
  return { repoUrl, remote };
}

/** Open an issue. Returns { number, url }. */
export async function openIssue({ slug, dir, title, body }) {
  if (useGitHub()) {
    const url = await gh('issue', 'create', '-R', `${config.ghOwner}/${slug}`, '--title', title, '--body', body);
    return { number: Number(url.split('/').pop()), url };
  }
  const idir = path.join(dir, 'issues');
  fs.mkdirSync(idir, { recursive: true });
  const n = fs.readdirSync(idir).filter(f => /^\d+\.md$/.test(f)).length + 1;
  fs.writeFileSync(path.join(idir, `${String(n).padStart(3, '0')}.md`), `# ${title}\n\n${body}\n`);
  return { number: n, url: `issues/${String(n).padStart(3, '0')}.md` };
}

export async function closeIssue({ slug, number, comment }) {
  if (!useGitHub()) return;
  try { await gh('issue', 'close', String(number), '-R', `${config.ghOwner}/${slug}`, ...(comment ? ['--comment', comment] : [])); }
  catch (e) { log('repo.close_issue_failed', { number, error: String(e).slice(0, 200) }); }
}

/** Commit everything in `dir` (if anything changed) and push. Returns the commit sha. */
export async function commitAndPush({ dir, slug, message }) {
  await git(dir, 'add', '-A');
  const status = await git(dir, 'status', '--porcelain');
  if (status) await git(dir, 'commit', '-q', '-m', message);
  const sha = await git(dir, 'rev-parse', 'HEAD');
  await pushWithRetry(dir, slug);
  return sha;
}

async function pushWithRetry(dir, slug) {
  for (let i = 0; i < 4; i++) {
    try { await git(dir, 'push', '-q', 'origin', `HEAD:${branchFor(slug)}`); return; }
    catch (e) { log('repo.push_retry', { i, error: String(e).slice(0, 200) }); await new Promise(r => setTimeout(r, 2000 * (i + 1))); }
  }
  throw new Error('git push failed');
}

/** Confirm a commit is on the remote (used before recording a release). */
export async function commitOnRemote({ dir, slug, sha }) {
  try {
    const out = await git(dir, 'ls-remote', 'origin', branchFor(slug));
    if (out.startsWith(sha)) return true;
    await git(dir, 'fetch', '-q', 'origin', branchFor(slug));
    await git(dir, 'merge-base', '--is-ancestor', sha, `origin/${branchFor(slug)}`);
    return true;
  } catch { return false; }
}
