// Pull requests from other people: the bot's side against the fake GitHub, the copying and the merge commit on a real git.
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { bot, run, world, message, press, buttons, scripts } from './helpers.mjs';
import { clean, refused } from '../factory-outside.mjs';

const HEAD = 'abcdef1234567890abcdef1234567890abcdef12';
const kim = { is_bot: false, login: 'kim' };
const outside = (more = {}) => ({ number: 80, title: 'Add <b>dark</b> owl', author: kim, headRefName: 'patch', headRefOid: HEAD, additions: 5, deletions: 1, changedFiles: 2, ...more });
const withPr = (more, change = () => {}) => world((d) => { d.prs.push(outside(more)); change(d); });
const reviewed = { display_title: `Review outside PR #80 @ ${HEAD.slice(0, 12)}`, status: 'completed', conclusion: 'success' };
const parallel = { concurrency: 4 };
const script = path.join(scripts, 'factory-outside.mjs');

describe('a new outside PR', parallel, () => {
  const notice = (db) => run(script, { args: ['notice'], db });
  it('is told once, with its text escaped', async () => {
    const first = await notice(withPr());
    assert.equal(first.tg.length, 1);
    assert.match(first.tg[0].text, /Add &lt;b&gt;dark/);
    assert.deepEqual(buttons(first.tg[0]), [['ext:80'], ['extskip:80', 'extclose:80']]);
    assert.deepEqual(first.state.outside, { 80: {} });
    assert.equal((await notice(first.db)).tg.length, 0);
  });
  it('is not a bot\'s PR, a draft or a PR to another branch', async () => {
    for (const more of [{ author: { is_bot: true, login: 'app/dependabot' } }, { isDraft: true }, { baseRefName: 'other' }]) {
      const r = await notice(withPr(more));
      assert.deepEqual([r.tg.length, r.state], [0, {}]);
    }
  });
  it('comes at most three at a time, and a closed one is forgotten', async () => {
    const r = await notice(world((d) => { for (let n = 80; n < 85; n += 1) d.prs.push(outside({ number: n })); d.state({ outside: { 70: {} }, tasks: [5] }); }));
    assert.equal(r.tg.length, 3);
    assert.deepEqual(r.state, { outside: { 80: {}, 81: {}, 82: {} }, tasks: [5] });
  });
});

describe('the owner decides on an outside PR', parallel, () => {
  it('«Проверить» reviews the commit it has now', async () => {
    const r = await bot(press('ext:80'), { db: withPr() });
    assert.deepEqual(r.gh, [`workflow run factory-external.yml --repo x/y -f action=review -f pr=80 -f sha=${HEAD.slice(0, 12)}`]);
  });
  it('«Взять в фабрику» names the review', async () => {
    assert.match((await bot(press('take:80:123'), { db: withPr() })).gh[0], /action=take -f pr=80 -f run=123$/);
    assert.deepEqual((await bot(press('take:80'), { db: withPr() })).gh, []);
  });
  it('nothing is done with the factory\'s own, a closed or a stranger\'s press', async () => {
    for (const [data, more] of [['ext:57', {}], ['take:57:1', {}], ['extcloseyes:57', {}], ['ext:80', { state: 'CLOSED' }]]) {
      assert.deepEqual((await bot(press(data), { db: withPr(more) })).gh, [], data);
    }
    assert.deepEqual((await bot(press('take:80:1', { from: 2 }), { db: withPr() })).gh, []);
    // Merging, rework and the Mac preview stay closed for it.
    for (const data of ['merge:80', 'rework:80', 'preview:80']) assert.deepEqual((await bot(press(data), { db: withPr({ headRefName: 'factory/issue-1' }) })).gh, [], data);
  });
  it('«Отклонить» asks first, then closes it with a comment', async () => {
    const asked = await bot(press('extclose:80', { keyboard: [['ext:80'], ['extskip:80', 'extclose:80']] }), { db: withPr() });
    assert.deepEqual(asked.gh, []);
    assert.deepEqual(buttons(asked.tg.at(-1)), [['ext:80'], ['extskip:80'], ['extcloseyes:80']]);
    assert.match((await bot(press('extcloseyes:80'), { db: withPr() })).gh[0], /^pr close 80 .*Thank you/);
  });
  it('«Пропустить» hides it, «/pr 80» brings it back', async () => {
    const skipped = await bot(press('extskip:80'), { db: withPr() });
    assert.deepEqual(skipped.gh.filter((c) => !c.startsWith('issue edit 31')), []);
    const status = await bot(message('/status'), { db: skipped.db });
    assert.doesNotMatch(status.tg.find((c) => c.tg === 'sendMessage').text, /чужой PR/i);
    const back = await bot(message('/pr #80'), { db: skipped.db });
    assert.deepEqual(buttons(back.tg[0])[0], ['ext:80']);
    assert.deepEqual(back.state.outside, { 80: {} });
  });
  describe('adds changes of their own', parallel, () => {
    const CARD = '✅ Чужой PR проверен: X\nчужой PR #80 · kim · файлов: 2, +5 −1\n\nPR #57';
    it('by a reply to the report, before it is taken', async () => {
      const r = await bot([message('кнопку <!-- синей -->', { reply: CARD }), message('без тени', { reply: CARD })], { db: withPr({}, (d) => d.runs.push(reviewed)) });
      assert.deepEqual(r.state.outside[80].notes, ['кнопку <!-- синей -->', 'без тени']);
      assert.ok(r.gh.every((c) => c.startsWith('issue edit 31')));
      assert.deepEqual(buttons(r.tg.at(-1)), [['take:80:1', 'ext:80'], ['extask:80'], ['extskip:80', 'extclose:80']]);
      // The words are not printed to the public log, and skipping or /pr keeps them.
      assert.doesNotMatch(r.out, /синей/);
      const kept = await bot([press('extskip:80'), message('/pr 80')], { db: r.db });
      assert.equal(kept.state.outside[80].notes.length, 2);
      assert.match(kept.tg.at(-1).text, /Твои доработки[\s\S]*без тени/);
    });
    it('by the button, whose question is answered the same way', async () => {
      const asked = (await bot(press('extask:80'), { db: withPr() })).tg.find((c) => c.tg === 'sendMessage');
      assert.equal(asked.reply_markup.force_reply, true);
      assert.deepEqual((await bot(message('шире', { reply: asked.text }), { db: withPr() })).state.outside[80].notes, ['шире']);
    });
    it('as a rework once it is in the factory', async () => {
      const taken = () => withPr({}, (d) => { Object.assign(d.issue(1), { labels: ['outside'], body: '<!-- factory-outside {"pr":80,"head":"x"} -->' }); });
      const r = await bot(message('шире', { reply: CARD }), { db: taken() });
      assert.match(r.gh[0], /^pr comment 57 .*Owner's request\n\nшире/);
      assert.match(r.gh[1], /^workflow run factory-rework\.yml .*pr=57 -f request=true/);
      assert.match((await bot(press('extask:80'), { db: taken() })).tg.at(-1).text, /PR #57/);
    });
    it('not to a closed PR', async () => {
      assert.deepEqual((await bot(message('шире', { reply: CARD }), { db: withPr({ state: 'CLOSED' }) })).gh, []);
    });
  });
  it('/list and the status offer to take it only once its current commit is reviewed', async () => {
    const list = async (more, runs) => buttons((await bot(message('/pr'), { db: withPr(more, (d) => d.runs.push(...runs)) })).tg[0])[0];
    assert.deepEqual(await list({}, []), ['ext:80']);
    assert.deepEqual(await list({}, [reviewed]), ['take:80:1', 'ext:80']);
    assert.deepEqual(await list({ headRefOid: 'f'.repeat(40) }, [reviewed]), ['ext:80']);
    const status = (await bot(message('/status'), { db: withPr() })).tg.find((c) => c.tg === 'sendMessage');
    assert.match(status.text, /🛂 .* — проверить · чужой PR #80/);
    const opened = await bot(press('cards:80', { text: '🏭 Статус фабрики' }), { db: withPr() });
    assert.match(opened.tg.find((c) => c.tg === 'sendMessage').text, /чужой PR #80 · kim/);
  });
  it('is not shown while it is reviewed or once it is in the factory', async () => {
    const text = async (change) => (await bot(message('/pr'), { db: withPr({}, change) })).tg[0].text;
    assert.match(await text((d) => d.runs.push('Review outside PR #80 @ abc')), /нет/);
    assert.match(await text((d) => { d.issue(1).body += '\n<!-- factory-outside {"pr":80,"head":"x"} -->'; }), /нет/);
  });
  it('a branch named like the factory\'s does not hold the queue', async () => {
    const r = await run('console.log("blocker", m.blocker())', { module: 'factory-queue.mjs', args: ['x'], db: world((d) => { d.prs = [outside({ headRefName: 'factory/issue-9' })]; }) });
    assert.match(r.out, /blocker null/);
  });
  it('rejecting the factory\'s copy leaves the original to a decision of its own', async () => {
    const r = await bot(press('closeyes:57'), { db: withPr({}, (d) => { Object.assign(d.issue(1), { labels: ['outside'], body: '<!-- factory-outside {"pr":80,"head":"x"} -->' }); }) });
    assert.equal(r.issue(1).state, 'CLOSED');
    assert.equal(r.pr(80).state, undefined);
    assert.deepEqual(buttons(r.tg.at(-1)), [['ext:80'], ['extskip:80', 'extclose:80']]);
  });
});

const REVIEW = { verdict: 'ok', title_en: 'Mail Radar: a dark owl, closes #5', title_ru: 'Тёмная сова', summary_en: 'S', summary_ru: 'С', security_en: 'fine', security_ru: 'чисто', findings_en: 'F', verify_en: 'V', todo_en: ['tests'], todo_ru: ['тесты'] };

describe('the report of a review', parallel, () => {
  const facts = { pr: 80, head: HEAD, author: 'kim', title: 'T', additions: 1, deletions: 0, changedFiles: 1, refused: [], conflict: '' };
  const report = (review, env = {}) => {
    let file;
    return run('process.argv[2] = "report"; process.env.REVIEW_FILE = process.env.HOME + "/r.json"; const { spawnSync } = await import("node:child_process"); const r = spawnSync(process.execPath, [...process.execArgv.slice(0, 2), process.env.SCRIPT, "report"], { encoding: "utf8" }); if (r.status) throw new Error(r.stderr); console.log(r.stdout)',
      { module: 'telegram.mjs', db: withPr(), prepare: (dir) => { file = path.join(dir, 'r.json'); fs.writeFileSync(file, JSON.stringify(review)); },
        env: { SCRIPT: script, OK: 'true', ACTION: 'review', PR: '80', RUN_ID: '5', RUN_URL: 'https://x', ...env } });
  };
  it('offers to take a good one and not a dangerous one', async () => {
    const good = (await report({ ...facts, review: REVIEW, checks: { tests: 'true', i18n: 'false' } })).tg[0];
    assert.deepEqual(buttons(good), [['take:80:5', 'ext:80'], ['extask:80'], ['extskip:80', 'extclose:80']]);
    assert.match(good.text, /Тесты ✅ · переводы ❌/);
    assert.doesNotMatch(good.text, /undefined/);
    const bad = (await report({ ...facts, review: { ...REVIEW, verdict: 'unsafe' }, checks: {} })).tg[0];
    assert.ok(!buttons(bad).flat().some((b) => b.startsWith('take')));
  });
  it('names the files that the factory does not take', async () => {
    const { tg } = await report({ ...facts, refused: ['.github/workflows/x.yml'], review: {} });
    assert.match(tg[0].text, /x\.yml/);
    assert.ok(!buttons(tg[0]).flat().some((b) => b.startsWith('take')));
  });
  it('asks for a new review when the PR has moved on', async () => {
    assert.deepEqual(buttons((await report({ ...facts, stop: 'Автор добавил новые коммиты.' })).tg[0]), [['ext:80']]);
  });
});

it('a long unbroken string never gets out of a review', () => {
  assert.deepEqual(clean({ a: [`x ${'k'.repeat(60)} y`], b: 'outputs/mail-dashboard/tools/demo-mail.mjs' }), { a: ['x … y'], b: 'outputs/mail-dashboard/tools/demo-mail.mjs' });
});

it('the factory\'s files, links and odd paths are refused', () => {
  const no = ['.github/workflows/a.yml', 'x/.claude/settings.json', 'Claude.md', 'outputs/AGENTS.md', 'docs/factory/RULES.md', '.gitattributes', 'a/../b', 'outputs/mail-dashboard/mac/factory-preview.sb'];
  const yes = ['outputs/mail-dashboard/app.js', 'docs/notes.md', 'outputs/mail-dashboard/mac/build-app.sh'];
  assert.deepEqual(refused([...no, ...yes].map((p) => ({ mode: '100644', path: p }))), no);
  assert.deepEqual(refused([{ mode: '120000', path: 'link' }, { mode: '160000', path: 'sub' }]), ['link', 'sub']);
});

describe('taking and merging on a real git', () => {
  const real = execFileSync('/usr/bin/env', ['sh', '-c', 'command -v git'], { encoding: 'utf8' }).trim();
  let dir;
  let work;
  const git = (...args) => execFileSync(real, args, { cwd: work, encoding: 'utf8' }).trim();
  const write = (files) => { for (const [f, text] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(work, f)), { recursive: true }); fs.writeFileSync(path.join(work, f), text); } };
  const commit = (text, files) => { write(files); git('add', '-A'); git('commit', '-qm', text); return git('rev-parse', 'HEAD'); };
  before(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'outside-'));
    work = path.join(dir, 'work');
    execFileSync(real, ['init', '-q', '--bare', path.join(dir, 'hub.git')]);
    execFileSync(real, ['init', '-q', '-b', 'master', work]);
    for (const [k, v] of [['user.name', 'T'], ['user.email', 't@t'], ['commit.gpgsign', 'false'], [`url.${dir}/hub.git.insteadOf`, 'https://x-access-token:tok@github.com/x/y.git']]) git('config', k, v);
    git('remote', 'add', 'origin', `${dir}/hub.git`);
    const base = commit('base', { 'a.txt': '1\n', 'b.txt': '1\n' });
    git('switch', '-qc', 'good'); commit('one', { 'a.txt': '2\n' }); git('push', '-q', 'origin', 'HEAD:refs/pull/80/head');
    git('switch', '-qc', 'clash', base); commit('two', { 'b.txt': '3\n' });
    git('switch', '-qc', 'evil', base); commit('three', { '.github/x.yml': 'x\n' });
    git('switch', '-q', 'master'); commit('newer', { 'b.txt': '2\n' });
    git('push', '-q', 'origin', 'master'); git('fetch', '-q', 'origin');
  });
  after(() => fs.rmSync(dir, { recursive: true, force: true }));

  // `branch` becomes the head of PR #80.
  const take = (branch, { review = {}, pr = {}, change } = {}) => {
    // Every fake GitHub gives the new issue the same number.
    for (const ref of git('ls-remote', 'origin', 'refs/heads/factory/*').split('\n').filter(Boolean)) git('push', '-q', 'origin', `:${ref.split('\t')[1]}`);
    git('push', '-qf', 'origin', `${branch}:refs/pull/80/head`);
    const head = git('rev-parse', branch);
    const commits = [{ authors: [{ login: 'kim', name: 'Kim', email: 'k@k' }] }, { authors: [{ login: 'lee', name: 'Lee', email: 'lee@l' }, { login: '', name: 'No', email: 'n@n' }] }];
    const db = withPr({ headRefOid: head, commits, ...pr }, (d) => { d.review = { pr: 80, head, refused: [], review: REVIEW, ...review }; change?.(d); });
    return run(script, { args: ['take'], db, cwd: work, env: { REAL_GIT: real, PR: '80', REVIEW_RUN: '5', GH_TOKEN: 'tok' } });
  };
  it('puts the PR on top of master as one commit by its author and starts the Developer', async () => {
    const r = await take('good');
    const [issue] = r.db.issues.filter((i) => i.labels.includes('outside'));
    const pr = r.db.prs.at(-1);
    assert.equal(pr.headRefName, `factory/issue-${issue.number}`);
    assert.match(issue.body, /<!-- factory-outside \{"pr":80,"head":"\w{40}"\} -->/);
    assert.match(issue.body, /factory-tg \{"root":900\}/);
    git('fetch', '-q', 'origin', `${pr.headRefName}:taken`);
    assert.equal(git('rev-parse', 'taken^'), git('rev-parse', 'master'));
    assert.equal(git('show', 'taken:a.txt'), '2');
    assert.equal(git('show', 'taken:b.txt'), '2');
    assert.equal(git('log', '-1', '--format=%an <%ae>|%cn|%s', 'taken'), 'Kim x <15+kim@users.noreply.github.com>|github-actions[bot]|Mail Radar: a dark owl, closes 5');
    assert.match(pr.comments[0], /^## Outside PR review[\s\S]*### To finish\n- tests/);
    assert.match(r.gh.at(-2) + r.gh.at(-1), new RegExp(`workflow run factory-rework\\.yml .*pr=${pr.number} -f request=outside`));

    // The Developer finished it: the merge still names the contributor.
    git('switch', '-q', 'taken'); commit('Mail Radar: tests\n\nFactory-outside: finished', { 'c.txt': '1\n' });
    const squash = () => execFileSync(path.join(scripts, 'factory-squash.sh'), [git('rev-parse', 'HEAD'), git('rev-parse', 'master'), 'Mail Radar: X (#9)'], { cwd: work, encoding: 'utf8' }).trim();
    const check = (sha) => {
      assert.equal(git('log', '-1', '--format=%an|%s', sha), 'Kim x|Mail Radar: X (#9)');
      assert.equal(git('log', '-1', '--format=%(trailers:key=Factory-outside-pr,valueonly)', sha), '80');
      assert.equal(git('log', '-1', '--format=%(trailers:key=Co-authored-by,valueonly)', sha), 'Lee <lee@l>\ngithub-actions[bot] <41898282+github-actions[bot]@users.noreply.github.com>');
    };
    const once = squash();
    check(once);
    // GitHub refused the merge and the owner presses again: the branch is the squashed commit now.
    git('reset', '-q', '--hard', once);
    check(squash());
    // An ordinary factory branch keeps the owner as the author, whatever an agent wrote in a later commit.
    git('switch', '-qC', 'own', 'master'); commit('Mail Radar: y', { 'd.txt': '1\n' }); commit('Mail Radar: z\n\nFactory-outside-pr: 80', { 'd.txt': '2\n' });
    assert.equal(git('log', '-1', '--format=%an|%(trailers:key=Factory-outside-pr,valueonly)', squash()), 'Irina Fediaeva|');
    git('switch', '-q', 'master');
  });
  it('leaves the conflict to the Developer and hands over the owner\'s changes', async () => {
    const r = await take('clash', { change: (d) => d.state({ outside: { 80: { notes: ['шире', 'без тени'] } } }) });
    const pr = r.db.prs.at(-1);
    assert.deepEqual(pr.comments.slice(1), ["## Owner's request\n\nшире", "## Owner's request\n\nбез тени"]);
    assert.match(r.gh.filter((c) => c.startsWith('pr comment') || c.startsWith('workflow')).at(-1), /^workflow run factory-rework/);
    assert.match(r.tg[0].text, /доработки переданы[\s\S]*шире/);
    git('fetch', '-q', 'origin', `${pr.headRefName}:clashed`);
    assert.match(git('show', 'clashed:b.txt'), /<<<<<<<[\s\S]*>>>>>>>/);
    assert.match(pr.comments[0], /### Conflict with master[\s\S]*CONFLICT.*b\.txt/);
  });
  for (const [name, branch, options, answer] of [
    ['new commits after the review', 'good', { review: { head: 'x' } }, /новые коммиты/],
    ['a dangerous PR', 'good', { review: { review: { ...REVIEW, verdict: 'unsafe' } } }, /не пропустила/],
    ['no review', 'good', { change: (d) => { d.review = null; } }, /отчёта проверки нет/],
    ['a PR that is already here', 'good', { change: (d) => { Object.assign(d.issue(1), { labels: ['outside'], body: '<!-- factory-outside {"pr":80,"head":"x"} -->' }); } }, /уже в фабрике/],
  ]) {
    it(`takes nothing: ${name}`, async () => {
      const r = await take(branch, options);
      assert.deepEqual(r.gh.filter((c) => !c.startsWith('run download')), []);
      assert.match(r.tg[0].text, answer);
    });
  }
  it('a file of the factory stops it even when the review missed it, and another workflow\'s run is no review', async () => {
    await assert.rejects(take('evil'), /Files of the factory changed: \.github\/x\.yml/);
    await assert.rejects(take('good', { change: (d) => { d.run = { path: '.github/workflows/other.yml' }; } }), /Not a review run/);
  });
  it('the facts and the text for the reviewer come from git', async () => {
    const step = (mode, env, branch) => {
      git('push', '-qf', 'origin', `${branch}:refs/pull/80/head`);
      const out = path.join(fs.mkdtempSync(path.join(dir, 'out-')), 'output');
      return run(script, { args: [mode], cwd: work, db: withPr({ headRefOid: git('rev-parse', branch), body: 'hello' }), env: { REAL_GIT: real, PR: '80', GITHUB_OUTPUT: out, ...env } })
        .then(() => (mode === 'facts' ? JSON.parse(fs.readFileSync(out, 'utf8').replace(/^facts=/, '')) : null));
    };
    assert.match((await step('facts', {}, 'clash')).conflict, /b\.txt/);
    assert.deepEqual((await step('facts', {}, 'evil')).refused, ['.github/x.yml']);
    assert.match((await step('facts', { HEAD: 'other' }, 'good')).stop, /новые коммиты/);
    const good = await step('facts', { HEAD: git('rev-parse', 'good').slice(0, 12) }, 'good');
    assert.deepEqual([good.refused, good.conflict], [[], '']);
    await step('files', { FACTS: JSON.stringify(good) }, 'good');
    assert.equal(fs.readFileSync(path.join(work, '.factory-outside/files/a.txt'), 'utf8'), '2\n');
    assert.match(fs.readFileSync(path.join(work, '.factory-outside/diff.patch'), 'utf8'), /\+2/);
    fs.rmSync(path.join(work, '.factory-outside'), { recursive: true });
  });
});
