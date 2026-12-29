// The auto mode: what it takes, what it merges by itself, and the rollback on a real git.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { bot, run, world, press, message, buttons, scripts } from './helpers.mjs';

const parallel = { concurrency: 4 };
const NOON = '2026-12-30T11:00:00Z';
const review = (effort, feasible = 'yes') => `## QA review\nFeasible: **${feasible}** · effort: **${effort}** (S)\n`;
const tick = (change, { at = NOON, on = true, state = {} } = {}) => run(`await m.tick(new Date('${at}'));`, { module: 'factory-auto.mjs',
  db: world((d) => { d.state({ auto: { on, ...state } }); change?.(d); }) });
const idle = (d) => { d.prs = []; };
const idea = (d, number, effort, labels = [], feasible) => d.issues.push({ number, labels: ['feature-proposal', ...labels], title: `T${number}`, body: review(effort, feasible) });
const dispatched = (r, file) => r.gh.filter((c) => c.startsWith(`workflow run ${file}`));

describe('the task of the day', parallel, () => {
  it('is one small feasible proposal, the owner’s first', async () => {
    const r = await tick((d) => { idle(d); idea(d, 70, 'M'); idea(d, 71, 'S'); idea(d, 72, 'L'); idea(d, 73, 'S', [], 'partly'); idea(d, 74, 'M', ['from-owner']); });
    assert.deepEqual(r.state.tasks, [74]);
    assert.deepEqual(r.issue(74).labels, ['feature-proposal', 'from-owner', 'accepted', 'auto']);
    assert.equal(r.state.auto.day, '2026-12-30');
    assert.match(r.tg[0].text, /Улучшение дня/);
    const small = await tick((d) => { idle(d); idea(d, 70, 'M'); idea(d, 71, 'S'); });
    assert.deepEqual(small.state.tasks, [71]);
  });
  for (const [name, change, options] of [
    ['the mode is off', idle, { on: false }],
    ['it is before 10:00', idle, { at: '2026-12-30T08:30:00Z' }],
    ['today’s is already chosen', idle, { state: { day: '2026-12-30' } }],
    ['a PR waits for the owner', () => {}],
    ['another task is in the queue', (d) => { idle(d); d.state({ auto: { on: true }, tasks: [1] }); }],
  ]) {
    it(`is not taken when ${name}`, async () => {
      const r = await tick((d) => { change(d); idea(d, 71, 'S'); }, options);
      assert.deepEqual([r.gh, r.tg], [[], []]);
    });
  }
  it('asks the PM once when nothing fits, then says so', async () => {
    const r = await tick(idle);
    assert.equal(dispatched(r, 'pm-daily.yml').length, 1);
    const later = await tick(idle, { state: { pm: '2026-12-30', pmAt: '2026-12-29T10:00:00Z' } });
    assert.equal(dispatched(later, 'pm-daily.yml').length, 0);
    assert.match(later.tg[0].text, /Сегодня без улучшения/);
    assert.equal(later.state.auto.day, '2026-12-30');
  });
});

describe('merging by itself', parallel, () => {
  const APP = 'outputs/mail-dashboard/app.js';
  const clean = { head: 'head1', checks: true, verdict: 'pass', testsChanged: false };
  const ready = (qa = {}, files = [{ filename: APP, patch: '+const wide = 1;' }], { auto = true } = {}) => (d) => {
    if (auto) d.issue(1).labels.push('auto');
    d.prs = [{ number: 57, headRefName: 'factory/issue-1', files, comments: [`## Browser QA: pass\n\n<!-- factory-qa ${JSON.stringify({ ...clean, ...qa })} -->`] }];
  };
  it('a clean PR goes to master once', async () => {
    const r = await tick(ready());
    assert.match(dispatched(r, 'factory-merge.yml')[0], /pr=57 -f action=merge -f auto=true/);
    assert.deepEqual(r.pr(57).labels, ['auto']);
    const again = await tick(ready(), { state: { tried: 'head1' } });
    assert.deepEqual(again.gh, []);
  });
  const file = (filename, patch = '+x') => [{ filename, patch }];
  for (const [name, qa, files, options] of [
    ['QA found problems', { verdict: 'issues' }],
    ['the browser check got stuck', { verdict: 'blocked' }],
    ['the tests failed', { checks: false }],
    ['old tests were changed', { testsChanged: true }],
    ['the branch changed after QA', { head: 'old' }],
    ['it is the owner’s own task', {}, undefined, { auto: false }],
    ['it changes the mail client', {}, file('outputs/mail-dashboard/gmail-api.js')],
    ['it renames the mail client', {}, [{ filename: APP, previous_filename: 'outputs/mail-dashboard/smtp-client.js', patch: '+x' }]],
    ['it changes the privacy policy', {}, file('outputs/mail-dashboard/PRIVACY.md')],
    ['it changes the factory', {}, file('.github/workflows/x.yml')],
    ['it adds a request to the network', {}, file(APP, "+fetch('https://example.com/x')")],
    ['it changes deleting', {}, file(APP, "-  post('/trash')")],
    ['it changes who deletes', {}, file(APP, '+  await trashMail(mail);')],
    ['it reads the sign-in', {}, file('outputs/mail-dashboard/server.js', '+  if (!token.refresh_token) return;')],
    ['GitHub shows no patch', {}, [{ filename: APP }]],
  ]) {
    it(`does not happen when ${name}`, async () => { assert.deepEqual((await tick(ready(qa, files, options))).gh, []); });
  }
  it('does not happen in the manual mode or while a run works on the PR', async () => {
    assert.deepEqual((await tick(ready(), { on: false })).gh, []);
    assert.deepEqual((await tick((d) => { ready()(d); d.runs = ['Rework PR #57']; })).gh, []);
  });
  it('the words of a page or a translation do not stop it', async () => {
    const r = await tick(ready({}, [...file('outputs/mail-dashboard/i18n/de.json', '+"Passwort": "password"'), ...file('outputs/mail-dashboard/ROADMAP.md', '+https://x.y'), ...file(APP, "+// trashMail() is not called\n+const all = trashedMessages.length;")]));
    assert.equal(dispatched(r, 'factory-merge.yml').length, 1);
  });
  const report = (auto, files) => run(path.join(scripts, 'factory-publish.mjs'), { args: ['implemented'], db: world((d) => { ready({}, files, { auto })(d); d.state({ auto: { on: true } }); }),
    env: { ISSUE: '1', PR_URL: 'https://github.com/x/y/pull/57', CHANGED: 'true', CHECKS_OK: 'true', HEAD_SHA: 'head1', DEV_JSON: '{}', QA_JSON: '{"verdict":"pass"}', ROUNDS: '0', RUN_URL: 'https://x' } });
  it('the QA report says what happens next and leaves the mark the poll reads', async () => {
    const r = await report(true);
    assert.match(r.tg.at(-1).text, /Волью сам/);
    assert.equal(r.tg.at(-1).disable_notification, true);
    assert.ok(r.pr(57).comments.at(-1).endsWith(`<!-- factory-qa ${JSON.stringify(clean)} -->`));
    const held = (await report(true, file('outputs/mail-dashboard/gmail-api.js'))).tg.at(-1);
    assert.match(held.text, /Сам не вливаю: изменён gmail-api\.js/);
    assert.equal(held.disable_notification, false);
    assert.doesNotMatch((await report(false)).tg.at(-1).text, /🤖/);
  });
  it('the merge report has the rollback button', async () => {
    const r = await run(path.join(scripts, 'factory-publish.mjs'), { args: ['merge-result'], env: { STATUS: 'merged', AUTO: 'true', PR_URL: 'https://github.com/x/y/pull/57', RUN_URL: 'https://x' } });
    assert.match(r.tg[0].text, /Улучшение дня влито/);
    assert.deepEqual(buttons(r.tg[0]), [['undo:57:57']]);
  });
});

describe('switching and the rollback buttons', parallel, () => {
  const merged = (d) => {
    d.state({ auto: { on: true } });
    for (const [number, day, labels] of [[90, 1, ['auto']], [91, 2, ['auto']], [92, 3, ['auto', 'rolled-back']], [93, 4, ['auto']], [94, 5, []]]) {
      d.prs.push({ number, state: 'MERGED', labels, headRefName: 'factory/issue-1', title: `P${number}`, mergedAt: `2026-12-0${day}T10:00:00Z` });
    }
  };
  const edited = (r) => r.tg.find((c) => c.tg === 'editMessageText');
  it('/auto shows the mode and its switch', async () => {
    assert.deepEqual(buttons((await bot(message('/auto'))).tg[0]), [['auto:1'], ['auto:2']]);
    assert.deepEqual(buttons((await bot(message('/auto'), { db: world(merged) })).tg[0]), [['auto:0'], ['auto:2']]);
    assert.equal((await bot(press('auto:1'))).state.auto.on, true);
  });
  it('back to manual offers the last changes, the newest first', async () => {
    const r = await bot(press('auto:0'), { db: world(merged) });
    assert.equal(r.state.auto.on, false);
    assert.deepEqual(buttons(edited(r)), [['undo:93:93'], ['undo:91:93'], ['undo:90:93'], ['undo:0']]);
  });
  it('back to manual returns a task that has not started', async () => {
    const r = await bot(press('auto:0'), { db: world((d) => { d.issue(55).labels.push('accepted', 'auto'); d.state({ auto: { on: true }, tasks: [55] }); }) });
    assert.deepEqual([r.state.tasks, r.issue(55).labels], [[], ['feature-proposal']]);
  });
  it('a rollback asks once more, then starts', async () => {
    const asked = await bot(press('undo:91:93'), { db: world(merged) });
    assert.deepEqual([asked.gh, buttons(edited(asked))], [[], [['undoyes:91:93', 'undo:0']]]);
    const r = await bot(press('undoyes:91:93'), { db: world(merged) });
    assert.match(r.gh[0], /^workflow run factory-rollback\.yml .*prs=93 91$/);
    assert.deepEqual((await bot(press('undoyes:92:92'), { db: world(merged) })).gh, []);
    assert.deepEqual((await bot(press('undoyes:91:93', { from: 2 }), { db: world(merged) })).gh, []);
  });
  it('the report tells what was undone and asks why', async () => {
    const report = (env) => run(path.join(scripts, 'factory-publish.mjs'), { args: ['rollback'], env: { PRS: '57', RUN_URL: 'https://x', ...env } });
    const one = await report({ STATUS: 'done', DONE: '57' });
    assert.match(one.tg[0].text, /Откат сделан[\s\S]*Первая · PR #57/);
    assert.equal(buttons(one.tg[0])[0][0], 'why:1:not-needed');
    assert.match((await report({ STATUS: 'nothing', SKIPPED: '57' })).tg[0].text, /не получилось[\s\S]*PR #57/);
    assert.deepEqual(buttons((await report({ STATUS: 'moved', DONE: '57' })).tg[0]), [['undoyes:57:57']]);
  });
});

describe('commits on a real git', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'auto-git-'));
  const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };
  const git = (...args) => execFileSync('git', args, { cwd: dir, env, encoding: 'utf8' }).trim();
  const sh = (script, args, more = {}) => execFileSync(path.join(scripts, script), args, { cwd: dir, env: { ...env, ...more }, encoding: 'utf8' }).trim();
  const read = (file) => fs.readFileSync(path.join(dir, file), 'utf8');
  const commit = (files, text) => {
    for (const [file, content] of Object.entries(files)) {
      if (content === null) { fs.rmSync(path.join(dir, file)); continue; }
      fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
      fs.writeFileSync(path.join(dir, file), content);
    }
    git('add', '-A'); git('commit', '-q', '-m', text);
  };
  // A factory branch with the change, squashed into master like factory-merge.yml does.
  const merge = (pr, files, more) => {
    git('switch', '-q', '-c', `b${pr}`); commit(files, `Mail Radar: change ${pr}\n\nCloses #${pr}`);
    const head = git('rev-parse', 'HEAD');
    const last = sh('factory-squash.sh', [head, 'master', `Mail Radar: change ${pr} (#${pr})`], more);
    assert.equal(git('rev-parse', `${last}^{tree}`), git('rev-parse', `${head}^{tree}`));
    git('switch', '-q', 'master'); git('reset', '-q', '--hard', last);
  };
  it('a change becomes a few commits and is undone whole', () => {
    git('init', '-q', '-b', 'master');
    commit({ 'a.js': '1\n', 'old.js': 'x\n', 'b.js': '1\n', 'app/i18n/de.json': '{}\n', 'R.md': 'one\n' }, 'start');
    const start = git('rev-parse', 'HEAD^{tree}');
    merge(1, { 'a.js': '2\n', 'old.js': null, 'имя файла.js': 'n\n', 'a.test.js': 't\n', 'app/i18n/de.json': '{"a":1}\n', 'R.md': 'two\n' }, { SPLIT: 'true' });
    assert.deepEqual(git('log', '--format=%s', '-4').split('\n'), ['Mail Radar: change 1, docs (#1)', 'Mail Radar: change 1, translations (#1)', 'Mail Radar: change 1, tests (#1)', 'Mail Radar: change 1 (#1)']);
    assert.match(git('log', '-1', '--format=%an %b', 'HEAD~3'), /^Irina Fediaeva Closes #1/);
    assert.equal(sh('factory-revert.sh', ['1']), 'done 1');
    assert.equal(git('rev-parse', 'HEAD^{tree}'), start);
    assert.equal(git('log', '-1', '--format=%s'), 'fix Mail Radar: roll back PR #1');
    git('reset', '-q', '--hard', 'HEAD~1');
  });
  it('without SPLIT it stays one commit', () => {
    merge(2, { 'b.js': '2\n', 'b.test.js': 't\n' });
    assert.equal(git('log', '-1', '--format=%s'), 'Mail Radar: change 2 (#2)');
    assert.equal(git('diff', '--name-only', 'HEAD~1').split('\n').length, 2);
  });
  it('later docs stay, later code stops the rollback of that PR only', () => {
    commit({ 'R.md': 'three\n' }, 'docs');
    merge(3, { 'c.js': '1\n' }, { SPLIT: 'true' });
    commit({ 'b.js': '3\n' }, 'the owner');
    assert.equal(sh('factory-revert.sh', ['3', '2', '1', '12']), 'done 3\nskipped 2\ndone 1\nskipped 12');
    assert.deepEqual([read('a.js'), read('b.js'), read('R.md'), read('app/i18n/de.json')], ['1\n', '3\n', 'three\n', '{}\n']);
    assert.ok(!fs.existsSync(path.join(dir, 'c.js')));
    assert.equal(git('status', '--porcelain'), '');
    fs.rmSync(dir, { recursive: true, force: true });
  });
});
