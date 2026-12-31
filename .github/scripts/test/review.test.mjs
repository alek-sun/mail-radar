// The code review in the report of a PR, and the knowledge base: its form and its material.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { run, world, buttons, scripts, root } from './helpers.mjs';

const parallel = { concurrency: 4 };
const HEAD = 'a'.repeat(40);
const error = { where: 'app/app.js:5', title_en: 'Loses a letter', scenario_en: 'Archive twice', fix_en: 'Check the id', title_ru: 'Письмо теряется' };

describe('the code review', parallel, () => {
  const report = (review, { qa = { verdict: 'pass' }, rounds = '0', auto = false } = {}) => run(path.join(scripts, 'factory-publish.mjs'), { args: ['implemented'],
    db: world((d) => { d.state({ auto: { on: auto } }); if (auto) d.issue(1).labels.push('auto'); }),
    env: { ISSUE: '1', PR_URL: 'https://github.com/x/y/pull/57', CHANGED: 'true', CHECKS_OK: 'true', HEAD_SHA: HEAD, DEV_JSON: '{}', QA_JSON: JSON.stringify(qa), ROUNDS: rounds,
      RUN_URL: 'https://x', REVIEW_JSON: review ? JSON.stringify(review) : '' } });
  const reworks = (r) => r.gh.filter((c) => c.startsWith('workflow run factory-rework.yml')).length;
  const comments = (r) => r.pr(57).comments.filter((c) => c.startsWith('## Code review:'));

  it('with errors starts one rework and names them', async () => {
    const r = await report({ summary_en: 'One error.', blocking: [error], advice_en: ['Rename it'] });
    assert.equal(reworks(r), 1);
    assert.match(r.tg.at(-1).text, /Ревьюер нашёл ошибки[\s\S]*Код: Письмо теряется/);
    assert.match(comments(r)[0], /^## Code review: problems[\s\S]*Loses a letter[\s\S]*app\/app\.js:5[\s\S]*Advice, not required[\s\S]*Rename it/);
    assert.ok(comments(r)[0].endsWith(`<!-- factory-review ${HEAD} -->`));
    const later = await report({ blocking: [error] }, { rounds: '1' });
    assert.equal(reworks(later), 0);
    assert.deepEqual(buttons(later.tg.at(-1))[0], ['merge:57', 'rework:57', 'close:57']);
  });
  it('shares one round with the browser check', async () => {
    const r = await report({ blocking: [error] }, { qa: { verdict: 'issues', problems_ru: ['Кнопка уехала'] } });
    assert.equal(reworks(r), 1);
    assert.match(r.tg.at(-1).text, /QA и ревьюер нашли проблемы[\s\S]*Кнопка уехала[\s\S]*Письмо теряется/);
  });
  it('with advice only holds nothing', async () => {
    const r = await report({ summary_en: 'Fine.', blocking: [], advice_en: ['Rename it'] });
    assert.equal(reworks(r), 0);
    assert.match(comments(r)[0], /^## Code review: clean/);
    assert.doesNotMatch(r.tg.at(-1).text, /ревью|Rename/);
  });
  it('that did not take place holds nothing, and the report says so', async () => {
    const r = await report(null, { auto: true });
    assert.deepEqual([reworks(r), comments(r)], [0, []]);
    assert.match(r.tg.at(-1).text, /без ревью кода[\s\S]*Волью сам/);
    const documents = await report({ skipped: true, blocking: [], advice_en: [] });
    assert.deepEqual(comments(documents), []);
    assert.doesNotMatch(documents.tg.at(-1).text, /ревью/);
  });
  it('leaves the owner to decide after two reworks of the auto mode', async () => {
    assert.match((await report({ blocking: [error] }, { rounds: '1', auto: true })).tg.at(-1).text, /круг 2 из 5/);
    const r = await report({ blocking: [error] }, { rounds: '2', auto: true });
    assert.match(r.tg.at(-1).text, /Сам не вливаю: ревьюер нашёл ошибки, доработок уже 2/);
    assert.equal(r.tg.at(-1).disable_notification, false);
  });
});

describe('the knowledge base', parallel, () => {
  const check = (dir) => spawnSync(process.execPath, [path.join(scripts, 'knowledge-check.mjs'), dir], { encoding: 'utf8' });
  it('of the project is in form', () => {
    const { status, stderr } = check(path.join(root, 'docs/knowledge'));
    assert.equal(status, 0, stderr);
  });
  for (const [name, topic, problem, index = '[a](a.md)'] of [
    ['an entry without a source', '- **Do this.** Because.', /no source/],
    ['an entry without a rule', '- Do this. (#1)', /no rule/],
    ['a long entry', `- **Do this.** ${'x'.repeat(400)} (#1)`, /at most 400/],
    ['an address', '- **Write to a@b.example.** (#1)', /email/],
    ['the same rule twice', '- **Do this.** (#1)\n- **Do this.** (#2)', /twice/],
    ['too many entries', Array.from({ length: 41 }, (_, i) => `- **Rule ${i}.** (#1)`).join('\n'), /41 entries/],
    ['a topic outside the index', '- **Do this.** (#1)', /not in the index/, 'none'],
  ]) {
    it(`does not take ${name}`, () => {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'knowledge-'));
      try {
        fs.writeFileSync(path.join(dir, 'README.md'), index);
        fs.writeFileSync(path.join(dir, 'a.md'), topic);
        const { status, stderr } = check(dir);
        assert.equal(status, 1);
        assert.match(stderr, problem);
      } finally { fs.rmSync(dir, { recursive: true, force: true }); }
    });
  }
  it('gets its material only from the bot, about what is new', async () => {
    const DAY = '2026-12-30T00:00:00Z';
    const merged = (number, mergedAt, comments) => ({ number, title: `T${number}`, headRefName: `factory/issue-${number}`, state: 'MERGED', mergedAt, comments });
    const { out } = await run(path.join(scripts, 'factory-lessons.mjs'), { args: [DAY], db: world((d) => {
      d.prs = [merged(70, '2026-12-31T00:00:00Z', ['## Browser QA: pass', '## Code review: problems\n\nLost letters <!-- factory-review x -->', "## Owner's request\n\nсиняя"]),
        merged(71, '2026-12-29T00:00:00Z', ['## Browser QA: issues\n\nOld']), merged(72, '2026-12-31T00:00:00Z', ['## Browser QA: pass'])];
    }) });
    assert.match(out, /^# PR #70: T70\n\n### Code review: problems\n\nLost letters\n\n### Owner's request\n\nсиняя\n$/);
  });
});

it('the review job cannot hold up or fail the QA run', () => {
  const workflow = fs.readFileSync(path.join(root, '.github/workflows/factory-qa.yml'), 'utf8');
  const job = workflow.match(/\n  review:\n[\s\S]*?(?=\n  report:)/)?.[0] || '';
  assert.match(job, /^    continue-on-error: true$/m);
  assert.match(job, /^        timeout-minutes: 12$/m);
  assert.doesNotMatch(job, /: write$/m);
});
