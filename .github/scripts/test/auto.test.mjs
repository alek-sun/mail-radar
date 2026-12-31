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
    ['the auto mode still works on a PR', (d) => { d.prs.length = 1; d.issue(1).labels.push('auto'); d.runs = ['Rework PR #57']; }],
    ['another task is in the queue', (d) => { idle(d); d.state({ auto: { on: true }, tasks: [1] }); }],
  ]) {
    it(`is not taken when ${name}`, async () => {
      const r = await tick((d) => { change(d); idea(d, 71, 'S'); }, options);
      assert.deepEqual([r.gh, r.tg], [[], []]);
    });
  }
  it('is taken while PRs wait for the owner, and starts', async () => {
    const r = await tick((d) => idea(d, 71, 'S'));
    assert.deepEqual([r.state.tasks, r.state.auto.waits], [[71], [57, 58]]);
    const queue = (on) => run(path.join(scripts, 'factory-queue.mjs'), { db: world((d) => { d.issue(55).labels.push('accepted'); d.state({ tasks: [55], auto: { on, waits: [57, 58] } }); }) });
    assert.equal(dispatched(await queue(true), 'factory-implement.yml').length, 1);
    assert.equal(dispatched(await queue(false), 'factory-implement.yml').length, 0);
  });
  const asked = (asks, change = () => {}) => tick((d) => { idle(d); change(d); }, { state: { pm: '2026-12-30', asks, pmAt: '2026-12-29T10:00:00Z' } });
  it('asks the PM until something fits, five times a day', async () => {
    const r = await tick(idle, { state: { pm: '2026-12-29', asks: 5 } });
    assert.equal(dispatched(r, 'pm-daily.yml').length, 1);
    assert.deepEqual([r.state.auto.pm, r.state.auto.asks, r.state.auto.day], ['2026-12-30', 1, undefined]);
    const again = await asked(4, (d) => { for (let n = 70; n < 80; n++) idea(d, n, 'L'); });
    assert.equal(dispatched(again, 'pm-daily.yml').length, 1);
    assert.equal(again.state.auto.asks, 5);
    const enough = await asked(5);
    assert.equal(dispatched(enough, 'pm-daily.yml').length, 0);
    assert.match(enough.tg[0].text, /Сегодня без улучшения/);
    assert.equal(enough.tg[0].disable_notification, false);
    assert.equal(enough.state.auto.day, '2026-12-30');
  });
  it('waits for the PM that is working or has just failed', async () => {
    for (const run of [{ display_title: 'PM proposals' }, { display_title: 'PM proposals', status: 'completed', conclusion: 'failure', updated_at: new Date().toISOString() }]) {
      assert.deepEqual((await asked(1, (d) => { d.runs = [run]; })).gh, []);
    }
  });
  it('is a partly feasible one when two requests brought nothing better, never a deferred one', async () => {
    const partly = (d) => { idea(d, 73, 'S', [], 'partly'); idea(d, 72, 'S', ['deferred']); };
    assert.equal((await asked(1, partly)).state.tasks, undefined);
    assert.deepEqual((await asked(2, partly)).state.tasks, [73]);
    assert.equal((await asked(2, (d) => idea(d, 74, 'S', [], 'no'))).state.tasks, undefined);
  });
  it('big proposals are not shown, the rest keep their reviews', async () => {
    const p = (title) => ({ title, title_ru: title, summary_ru: 's', problem: 'p', proposal: 'p', value: 'v', scope: 's', files: [], privacy: 'n' });
    const publish = (efforts) => run(path.join(scripts, 'factory-publish.mjs'), { args: ['proposals'], env: { PM_JSON: JSON.stringify({ proposals: efforts.map((e, i) => p(`N${i}`)) }),
      QA_JSON: JSON.stringify({ reviews: efforts.map((effort, i) => ({ index: i + 1, feasible: 'yes', effort, risks: 'r', tests: 't' })) }) } });
    const made = (await publish(['L', 'S', 'M'])).db.issues.filter((i) => /^N/.test(i.title));
    assert.deepEqual(made.map((i) => [i.title, i.body.match(/effort: \*\*(\w)/)[1]]), [['N1', 'S'], ['N2', 'M']]);
    const none = await publish(['L']);
    assert.equal(none.db.issues.filter((i) => /^N/.test(i.title)).length, 0);
    assert.match(none.tg[0].text, /Небольших улучшений в этот раз нет/);
  });
});

describe('merging by itself', parallel, () => {
  const APP = 'app/app.js';
  const clean = { head: 'head1', checks: true, verdict: 'pass', testsChanged: false };
  const ready = (qa = {}, files = [{ filename: APP, patch: '+const wide = 1;' }], { auto = true } = {}) => (d) => {
    if (auto) d.issue(1).labels.push('auto');
    d.prs = [{ number: 57, headRefName: 'factory/issue-1', files, comments: [`## Browser QA: pass\n\n<!-- factory-qa ${JSON.stringify({ ...clean, ...qa })} -->`] }];
  };
  it('a clean PR goes to master once', async () => {
    const r = await tick(ready());
    assert.match(dispatched(r, 'factory-merge.yml')[0], /pr=57 -f action=merge -f auto=true/);
    assert.deepEqual(r.pr(57).labels, ['auto']);
    assert.deepEqual(dispatched(await tick(ready(), { state: { work: { 1: { did: 'merge', head: 'head1', at: new Date().toISOString() } } } }), 'factory-merge.yml'), []);
  });
  const file = (filename, patch = '+x') => [{ filename, patch }];
  for (const [name, qa, files, options] of [
    ['old tests were changed', { testsChanged: true }],
    ['it is the owner’s own task', {}, undefined, { auto: false }],
    ['it changes the mail client', {}, file('app/gmail-api.js')],
    ['it renames the mail client', {}, [{ filename: APP, previous_filename: 'app/smtp-client.js', patch: '+x' }]],
    ['it changes the privacy policy', {}, file('app/PRIVACY.md')],
    ['it changes the factory', {}, file('.github/workflows/x.yml')],
    ['it adds a request to the network', {}, file(APP, "+fetch('https://example.com/x')")],
    ['it changes deleting', {}, file(APP, "-  post('/trash')")],
    ['it changes who deletes', {}, file(APP, '+  await trashMail(mail);')],
    ['it reads the sign-in', {}, file('app/server.js', '+  if (!token.refresh_token) return;')],
    ['GitHub shows no patch', {}, [{ filename: APP }]],
  ]) {
    it(`does not happen when ${name}`, async () => {
      const r = await tick(ready(qa, files, options));
      assert.deepEqual([dispatched(r, 'factory'), r.state.auto.waits], [[], [57]]);
    });
  }
  it('a PR without a review is merged all the same', async () => {
    for (const review of ['none', 'clean', 'skipped']) assert.equal(dispatched(await tick(ready({ review })), 'factory-merge.yml').length, 1);
  });
  it('does not happen in the manual mode or while a run works on the PR', async () => {
    assert.deepEqual((await tick(ready(), { on: false })).gh, []);
    assert.deepEqual((await tick((d) => { ready()(d); d.runs = ['Rework PR #57']; })).gh, []);
  });
  it('the words of a page or a translation do not stop it', async () => {
    const r = await tick(ready({}, [...file('app/i18n/de.json', '+"Passwort": "password"'), ...file('app/ROADMAP.md', '+https://x.y'), ...file(APP, "+// trashMail() is not called\n+const all = trashedMessages.length;")]));
    assert.equal(dispatched(r, 'factory-merge.yml').length, 1);
  });
  const OLD = '2026-12-01T00:00:00Z';
  const work = (more) => ({ state: { work: { 1: { repeats: 0, head: 'head1', at: OLD, ...more } } } });
  for (const [name, qa, options, file, repeats] of [
    ['QA problems are reworked', { verdict: 'issues' }, {}, 'factory-rework.yml', 0],
    ['errors found by the review are reworked', { review: 'problems', rounds: 1 }, {}, 'factory-rework.yml', 0],
    ['errors found by the review are reworked before a stuck browser check is repeated', { review: 'problems', verdict: 'blocked' }, {}, 'factory-rework.yml', 0],
    ['failed tests are reworked, the fifth time too', { checks: false, rounds: 4 }, {}, 'factory-rework.yml', 0],
    ['a rework that changed nothing is repeated', { verdict: 'issues' }, work({ did: 'rework' }), 'factory-rework.yml', 1],
    ['a stuck browser check is repeated', { verdict: 'blocked' }, work({ repeats: 4 }), 'factory-qa.yml', 5],
    ['a version QA has not seen is checked', { head: 'old' }, {}, 'factory-qa.yml', 1],
    ['a merge that did not go through is repeated', {}, work({ did: 'merge', repeats: 2 }), 'factory-merge.yml', 3],
  ]) {
    it(name, async () => {
      const r = await tick(ready(qa), options);
      assert.equal(dispatched(r, 'factory').length, 1);
      assert.equal(dispatched(r, file).length, 1);
      assert.equal(r.state.auto.work[1].repeats, repeats);
      assert.deepEqual(r.state.auto.waits || [], []);
    });
  }
  for (const [name, qa, options] of [
    ['five reworks did not help', { verdict: 'issues', rounds: 5 }, {}],
    ['the review still finds errors after two reworks', { review: 'problems', rounds: 2 }, {}],
    ['five repeats did not help', { verdict: 'blocked' }, work({ repeats: 5 })],
    ['the merge failed five times more', {}, work({ did: 'merge', repeats: 5 })],
    ['the owner stopped the run', { verdict: 'issues' }, work({ stopped: 'head1' })],
  ]) {
    it(`the owner decides when ${name}`, async () => {
      const r = await tick(ready(qa), options);
      assert.deepEqual([dispatched(r, 'factory'), r.state.auto.waits], [[], [57]]);
    });
  }
  it('a run that has just failed is left to the next poll', async () => {
    const r = await tick((d) => { ready({ verdict: 'issues' })(d); d.runs = [{ display_title: 'Rework PR #57', status: 'completed', conclusion: 'failure', updated_at: new Date().toISOString() }]; });
    assert.deepEqual([r.gh, r.state.auto.waits], [[], undefined]);
  });
  it('a failed implementation goes back to the queue, five times', async () => {
    const lost = (d) => { d.prs = []; d.issue(1).labels.push('auto'); d.runs = [{ display_title: 'Implement proposal #1', status: 'completed', conclusion: 'failure', updated_at: OLD }]; };
    const r = await tick(lost);
    assert.deepEqual([r.state.tasks, r.state.auto.work[1].repeats], [[1], 1]);
    assert.equal((await tick(lost, work({ repeats: 5 }))).state.tasks, undefined);
    assert.equal((await tick((d) => { lost(d); d.runs[0].conclusion = 'cancelled'; })).state.tasks, undefined);
  });
  it('stopping a run is remembered', async () => {
    const r = await bot(press('stop:9'), { db: world((d) => { d.state({ auto: { on: true } }); d.run = { path: '.github/workflows/factory-rework.yml', status: 'in_progress', display_title: 'Rework PR #57 (owner)' }; }) });
    assert.equal(r.state.auto.work[1].stopped, 'head1');
  });
  it('the reports of failures promise the repeat only while it will happen', async () => {
    const failed = (mode, env, state) => run(path.join(scripts, 'factory-publish.mjs'), { args: [mode], db: world((d) => { d.issue(1).labels.push('auto'); d.state({ auto: { on: true, ...state } }); }),
      env: { ISSUE: '1', PR: '57', PR_URL: 'https://github.com/x/y/pull/57', RUN_URL: 'https://x', GITHUB_RUN_ID: '9', ...env } });
    for (const [mode, env] of [['failed', {}], ['rework-result', { STATUS: 'unchanged', ROUND: '1' }], ['merge-result', { STATUS: 'merge-failed', AUTO: 'true' }], ['merge-result', { STATUS: 'resolved', AUTO: 'true' }]]) {
      const [soon] = (await failed(mode, env)).tg;
      assert.match(soon.text, /повтор 1 из 5/);
      assert.equal(soon.disable_notification, true);
      const [enough] = (await failed(mode, env, work({ repeats: 5 }).state)).tg;
      assert.doesNotMatch(enough.text, /повтор \d/);
      assert.equal(enough.disable_notification, false);
    }
  });
  const report = (auto, files, { verdict = 'pass', rounds = '0' } = {}) => run(path.join(scripts, 'factory-publish.mjs'), { args: ['implemented'], db: world((d) => { ready({}, files, { auto })(d); d.state({ auto: { on: true } }); }),
    env: { ISSUE: '1', PR_URL: 'https://github.com/x/y/pull/57', CHANGED: 'true', CHECKS_OK: 'true', HEAD_SHA: 'head1', DEV_JSON: '{}', QA_JSON: JSON.stringify({ verdict }), ROUNDS: rounds, RUN_URL: 'https://x' } });
  it('the QA report says what happens next and leaves the mark the poll reads', async () => {
    const r = await report(true);
    assert.match(r.tg.at(-1).text, /Волью сам/);
    assert.equal(r.tg.at(-1).disable_notification, true);
    assert.ok(r.pr(57).comments.at(-1).endsWith(`<!-- factory-qa ${JSON.stringify({ ...clean, rounds: 0, review: 'none' })} -->`));
    const again = await report(true, undefined, { verdict: 'issues', rounds: '3' });
    assert.match(again.tg.at(-1).text, /круг 4 из 5/);
    // The poll starts it, not the report.
    assert.deepEqual(dispatched(again, 'factory'), []);
    assert.match((await report(true, undefined, { verdict: 'issues', rounds: '5' })).tg.at(-1).text, /доработок уже 5/);
    assert.equal(dispatched(await report(false, undefined, { verdict: 'issues' }), 'factory-rework.yml').length, 1);
    const held = (await report(true, file('app/gmail-api.js'))).tg.at(-1);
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
