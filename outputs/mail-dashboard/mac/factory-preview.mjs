// Mac side of «Открыть на Mac»: launchd runs this every 30 seconds (install-factory-preview.sh). It looks for open
// factory PRs labelled `preview` (the Telegram bot sets the label), copies the PR's branch into a cache folder and opens
// it in the sandbox (factory-preview.sb + factory-preview-open.mjs) on made-up mail. When the window is closed, the PR
// is closed or merged, or two hours pass, it stops the preview, deletes the copy and removes the label. When the branch
// gets new commits (a rework), the open window is replaced with the new version.
// It also updates the owner's gist with PRIVACY.md and TERMS.md from master when the bot asks («Обновить Gist»).
// This file and the two next to it are copies made by install-factory-preview.sh from the local copy, never from a PR.
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = 'alek-sun/mail-radar';
const here = path.dirname(fileURLToPath(import.meta.url));
const cache = path.join(os.homedir(), 'Library/Caches/MailRadarPreview');
const pwDir = path.join(cache, 'pw');
const PORT = 8766;
const MAX_MS = 2 * 3600_000;
const gh = (...args) => execFileSync('gh', args, { encoding: 'utf8' }).trim();
const log = (...args) => console.log(new Date().toISOString(), ...args);
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
// Waits until the preview is gone: the next one needs its port.
const stop = async (pid) => {
  if (!pid || !alive(pid)) return;
  try { process.kill(pid, 'SIGTERM'); } catch {}
  for (let i = 0; i < 50 && alive(pid); i++) await new Promise((resolve) => { setTimeout(resolve, 200); });
};
const notify = (text) => { try { execFileSync('osascript', ['-e', `display notification ${JSON.stringify(text)} with title "Mail Radar"`]); } catch {} };

fs.mkdirSync(cache, { recursive: true });

// The request and the answer are labels of the "Factory state" issue (.github/scripts/factory-gist.mjs).
const GIST = 'e237fa720b9f6e7fb8a842c464856184';
function syncGist() {
  const [request] = JSON.parse(gh('issue', 'list', '--repo', repo, '--state', 'open', '--label', 'factory-state', '--label', 'gist-sync', '--json', 'number,author'))
    .filter((i) => i.author?.login === 'app/github-actions');
  if (!request) return;
  let result = 'gist-done';
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mail-radar-gist-'));
  try {
    const { files } = JSON.parse(gh('api', `gists/${GIST}`));
    for (const name of ['PRIVACY.md', 'TERMS.md']) {
      const text = execFileSync('gh', ['api', '-H', 'Accept: application/vnd.github.raw', `repos/${repo}/contents/outputs/mail-dashboard/${name}?ref=master`], { encoding: 'utf8' });
      if (!text.trim() || !files[name]) throw new Error(`${name} is empty in master or missing in the gist`);
      if (files[name].content === text) continue;
      fs.writeFileSync(path.join(tmp, name), text);
      gh('gist', 'edit', GIST, '--filename', name, path.join(tmp, name));
      log(`gist: ${name} updated`);
    }
  } catch (error) {
    log(`gist failed: ${String(error.stderr || error.message).split('\n')[0]}`);
    result = 'gist-failed';
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  gh('issue', 'edit', String(request.number), '--repo', repo, '--remove-label', 'gist-sync', '--add-label', result);
}
try { syncGist(); } catch (error) { log(`gist request: ${String(error.message).split('\n')[0]}`); }

const prs = JSON.parse(gh('pr', 'list', '--repo', repo, '--state', 'open', '--label', 'preview', '--json', 'number,headRefName,headRefOid,author'))
  .filter((p) => p.author?.login === 'app/github-actions' && /^factory\/issue-\d+$/.test(p.headRefName));
const wanted = new Map(prs.map((p) => [String(p.number), p]));

// Running previews: stop the ones that are no longer wanted, closed by the owner or too old.
const running = fs.readdirSync(cache).filter((d) => /^pr-\d+$/.test(d)).map((d) => {
  const dir = path.join(cache, d);
  let state = {};
  try { state = JSON.parse(fs.readFileSync(path.join(dir, 'state.json'), 'utf8')); } catch {}
  return { pr: d.slice(3), dir, ...state };
});
for (const p of running) {
  const expired = Date.now() - (p.started || 0) > MAX_MS;
  const closedByOwner = p.pid && !alive(p.pid);
  const outdated = p.head && wanted.has(p.pr) && wanted.get(p.pr).headRefOid !== p.head;
  if (wanted.has(p.pr) && !expired && !closedByOwner && !outdated) continue;
  await stop(p.pid);
  fs.rmSync(p.dir, { recursive: true, force: true });
  // The label stays, so the new version opens below.
  if (outdated && !expired && !closedByOwner) { p.pid = 0; log(`PR #${p.pr} has new commits`); continue; }
  // Without the label the preview does not come back; a new «Открыть на Mac» sets it again.
  if (wanted.has(p.pr)) { try { gh('pr', 'edit', p.pr, '--repo', repo, '--remove-label', 'preview'); } catch {} wanted.delete(p.pr); }
  log(`stopped PR #${p.pr}${expired ? ' (2 hours passed)' : closedByOwner ? ' (window closed)' : ''}`);
}

// One preview at a time: the newest request wins.
const live = running.filter((p) => p.pid && alive(p.pid) && wanted.has(p.pr));
const next = [...wanted.values()].sort((a, b) => b.number - a.number).find((p) => !live.some((l) => l.pr === String(p.number)));
if (next) {
  for (const p of live) { await stop(p.pid); fs.rmSync(p.dir, { recursive: true, force: true }); try { gh('pr', 'edit', p.pr, '--repo', repo, '--remove-label', 'preview'); } catch {} }
  const dir = path.join(cache, `pr-${next.number}`);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  execFileSync('git', ['clone', '-q', '--depth', '1', '--branch', next.headRefName, `https://github.com/${repo}.git`, path.join(dir, 'repo')]);
  const head = execFileSync('git', ['-C', path.join(dir, 'repo'), 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  // The sandbox cannot read the local copy in ~/Documents, so the launcher goes next to the branch.
  fs.copyFileSync(path.join(here, 'factory-preview-open.mjs'), path.join(dir, 'factory-preview-open.mjs'));
  const out = fs.openSync(path.join(dir, 'log.txt'), 'a');
  const child = spawn('/usr/bin/sandbox-exec', ['-f', path.join(here, 'factory-preview.sb'), '-D', `HOME=${os.homedir()}`, '-D', `PREVIEW=${dir}`,
    process.execPath, path.join(dir, 'factory-preview-open.mjs'), path.join(dir, 'repo'), String(PORT), pwDir],
  { detached: true, stdio: ['ignore', out, out] });
  child.unref();
  fs.writeFileSync(path.join(dir, 'state.json'), JSON.stringify({ pid: child.pid, started: Date.now(), branch: next.headRefName, head }));
  notify(`PR #${next.number} открыт для проверки (выдуманные письма). Закрой окно, когда закончишь.`);
  try { gh('pr', 'comment', String(next.number), '--repo', repo, '--body', '🖥 Opened for preview on the owner\'s Mac: demo mail, in a sandbox, without Gmail tokens.'); } catch {}
  log(`opened PR #${next.number} on http://127.0.0.1:${PORT}`);
}
