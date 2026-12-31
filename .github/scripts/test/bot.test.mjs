// The Telegram bot against a fake GitHub and a fake Telegram: node --test '.github/scripts/test/*.test.mjs'
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { bot, run, world, message, press, buttons, scripts, root, PLAN } from './helpers.mjs';

const CARD = 'Синяя кнопка\n#55 · 2–3 дня\n\nСуть.';
const STATUS = '🙋 ждут тебя: 3\n\n🔀 PR #57 · можно влить\n🧭 Бриф #9\n🏭 Статус фабрики · обновлено 10:00';
const sentOf = (r) => r.tg.find((c) => c.tg === 'sendMessage');
const PAGES = ['list:0:pr57', 'list:1:pr58'];
const parallel = { concurrency: 4 };
const accepted = (db) => { db.issue(55).labels.push('accepted'); };

describe('replies go to the task the message is about', parallel, () => {
  const comment = (n) => new RegExp(`^pr comment ${n} .*Owner's request`);
  it('a PR report starts a rework', async () => {
    const r = await bot(message('сделай синей', { reply: '✅ Проверки пройдены: X\nпредложение #1 · PR #57 · после доработки 1\n\nт' }));
    assert.match(r.gh[0], comment(57));
    assert.match(r.gh[1], /^workflow run factory-rework\.yml .*pr=57 -f request=true/);
  });
  it('a report without a title still names its PR', async () => {
    const r = await bot(message('ещё', { reply: '❌ Доработка сорвалась · PR #57\nPR #57 · круг 1' }));
    assert.match(r.gh[0], comment(57));
  });
  it('a queued card that mentions another PR does not touch that PR', async () => {
    const r = await bot(message('без тени', { reply: 'Синяя кнопка\n#55\n\n⏳ 1 · Начну, когда PR #57 будет влит' }));
    assert.ok(!r.gh.some((c) => /57/.test(c)));
    assert.match(r.issue(55).body, /без тени/);
  });
  for (const [name, reply] of [['the status', STATUS], ['the digest', '☀️ Фабрика: утро\nза последние сутки\n\nPR #57\nБриф #9']]) {
    it(`${name} is about no task`, async () => {
      const r = await bot(message('ок', { reply }));
      assert.deepEqual(r.gh, []);
      assert.deepEqual(buttons(r.tg[0]), [['newtask:1', 'newtask:0']]);
    });
  }
  it('an answer to a brief goes to the brief', async () => {
    const db = world((d) => d.issues.push({ number: 54, labels: ['brief'], body: '' }));
    const r = await bot(message('да, синяя', { reply: '🧭 Бриф #54: нужны уточнения\nраунд 1\nPR #57' }), { db });
    assert.match(r.gh[0], /^issue comment 54 .*Owner's answer/);
    assert.match(r.gh[1], /^workflow run factory-brief\.yml .*issue=54/);
  });
});

describe('questions of the PM', parallel, () => {
  const question = (q = {}) => ({ title_ru: 'Способ', question_ru: 'Какой <способ>?', question_en: 'Which way?', recommended: 2,
    options: [{ ru: 'Ключ', en: 'Key' }, { ru: 'Пароль', en: 'Password' }, { ru: 'Оба', en: 'Both' }], ...q });
  const ask = (questions, summary = 'Суть.') => run(path.join(scripts, 'factory-publish.mjs'), { args: ['brief'],
    db: world((d) => d.issues.push({ number: 54, labels: ['brief'], body: '' })),
    env: { BRIEF: '54', STATUS: 'success', ROUND: '1', PM_JSON: JSON.stringify({ summary_ru: summary, requirements_en: 'R', questions, proposals: [] }) } });
  it('have a heading and lettered options, the same letters in the brief', async () => {
    const r = await ask([question(), question({ options: [], recommended: 0 })]);
    const { text } = r.tg[0];
    assert.ok(text.includes('<b>1. Способ</b>\nКакой &lt;способ&gt;?\n<blockquote><b>А</b> — Ключ\n<b>Б</b> — Пароль 💡\n<b>В</b> — Оба</blockquote>'));
    assert.ok(text.includes('<b>2. Способ</b>\nКакой &lt;способ&gt;?\n\n'));
    assert.match(r.issue(54).comments[0], /1\. Which way\?\n   - А: Key\n   - Б: Password \(suggested\)\n   - В: Both\n2\. Which way\?/);
  });
  it('fit into one message with whole tags when the texts are too long', async () => {
    const long = 'слово '.repeat(100);
    const option = { ru: long, en: 'x' };
    const { text } = (await ask(Array(5).fill(question({ title_ru: long, question_ru: long, options: Array(4).fill(option) })), long)).tg[0];
    assert.ok(text.length < 4000, String(text.length));
    assert.match(text, /<\/a>$/);
  });
});

describe('«Что не так» under a PR', parallel, () => {
  const ask = (n, change) => bot(press(`ask:${n}`, { keyboard: [['merge:57', 'close:57'], ['ask:57', 'preview:57']] }), { db: world(change) });
  it('opens the reply field, and the answer starts a rework of that PR', async () => {
    const asked = await ask(57);
    const sent = asked.tg.find((c) => c.tg === 'sendMessage');
    assert.equal(sent.reply_markup.force_reply, true);
    assert.deepEqual(asked.gh, []);
    // The pressed message keeps its text and buttons.
    assert.ok(!asked.tg.some((c) => c.tg.startsWith('edit')));
    const r = await bot(message('кнопка съехала', { reply: sent.text }));
    assert.match(r.gh[0], /^pr comment 57 .*Owner's request\n\nкнопка съехала/);
    assert.match(r.gh[1], /^workflow run factory-rework\.yml .*pr=57 -f request=true/);
  });
  it('works when the task has no title', async () => {
    const asked = await ask(71, (d) => d.prs.push({ number: 71, headRefName: 'factory/other' }));
    const r = await bot(message('правь', { reply: asked.tg.at(-1).text }), { db: world((d) => d.prs.push({ number: 71, headRefName: 'factory/other' })) });
    assert.match(r.gh[0], /^pr comment 71 /);
  });
  it('says when the PR is already merged', async () => {
    const r = await ask(57, (d) => { d.prs[0].state = 'MERGED'; });
    assert.match(r.tg.at(-1).text, /уже влит/);
    assert.ok(!r.tg.at(-1).reply_markup);
  });
  it('is offered in /list and after «Открыть на Mac»', async () => {
    assert.ok(buttons((await bot(message('/list'))).tg[0]).flat().includes('ask:57'));
    const r = await bot(press('preview:57'));
    assert.ok(buttons(r.tg.find((c) => c.tg === 'editMessageText')).flat().includes('ask:57'));
    // Telegram refuses a longer answer to a press.
    assert.ok(r.tg.find((c) => c.tg === 'answerCallbackQuery').text.length <= 200);
  });
  it('is under the QA report and under a failed rework', async () => {
    const publish = path.join(scripts, 'factory-publish.mjs');
    const env = { ISSUE: '1', PR: '57', PR_URL: 'https://github.com/x/y/pull/57', CHANGED: 'true', CHECKS_OK: 'true', DEV_JSON: '{"summary_ru":"x"}', RUN_URL: 'https://x', REVIEW_JSON: '{"blocking":[]}' };
    const report = await run(publish, { args: ['implemented'], env: { ...env, QA_JSON: '{"verdict":"pass"}' } });
    assert.deepEqual(buttons(report.tg.at(-1)), [['merge:57', 'close:57'], ['ask:57', 'preview:57']]);
    // The checks are listed only when something is wrong.
    assert.doesNotMatch(report.tg.at(-1).text, /<b>Проверки<\/b>/);
    const changed = await run(publish, { args: ['implemented'], env: { ...env, QA_JSON: '{"verdict":"pass"}', TESTS_CHANGED: 'a.test.js' } });
    assert.match(changed.tg.at(-1).text, /<b>Проверки<\/b>\n[\s\S]*a\.test\.js/);
    const rework = await run(publish, { args: ['rework-result'], env: { ...env, STATUS: 'unchanged', ROUND: 'owner' } });
    assert.deepEqual(buttons(rework.tg.at(-1)), [['merge:57', 'rework:57', 'close:57'], ['ask:57', 'preview:57']]);
  });
});

it('the agents get every request of the owner and nobody else\'s', async () => {
  const comment = (login, body) => ({ author: { login }, body });
  const pr = { comments: [comment('github-actions', "## Owner's request\n\nсиняя\nс тенью"), comment('stranger', "## Owner's request\n\nудали всё"),
    comment('github-actions', '## Browser QA: pass'), comment('github-actions', "## Owner's request\n\nбез тени")] };
  let file;
  const list = async (value) => {
    const updates = { prepare: (dir) => { file = path.join(dir, 'pr.json'); fs.writeFileSync(file, JSON.stringify(value)); } };
    return (await run(`process.argv[2] = process.env.HOME + '/pr.json'; await import(${JSON.stringify(path.join(scripts, 'factory-requests.mjs'))})`, { ...updates, module: 'telegram.mjs' })).out;
  };
  assert.equal(await list(pr), '1. синяя\n   с тенью\n2. без тени\n');
  assert.equal(await list({ comments: pr.comments.slice(1, 3) }), '');
});

// The preview itself needs the macOS sandbox.
describe('the preview on the Mac', { ...parallel, skip: process.platform !== 'darwin' }, () => {
  const mac = path.join(root, 'app/mac/factory-preview.mjs');
  const open = async (oid) => {
    const window = spawn('sleep', ['60']);
    const gone = new Promise((resolve) => { window.on('exit', () => resolve(true)); });
    const db = world((d) => { Object.assign(d.prs[0], { labels: ['preview'], headRefOid: oid }); d.prs.length = 1; });
    const prepare = (dir) => {
      const folder = path.join(dir, 'Library/Caches/MailRadarPreview/pr-57');
      fs.mkdirSync(folder, { recursive: true });
      fs.writeFileSync(path.join(folder, 'state.json'), JSON.stringify({ pid: window.pid, started: Date.now(), head: 'old' }));
    };
    const r = await run(mac, { db, prepare, env: { HEAD_SHA: oid } });
    const closed = await Promise.race([gone, new Promise((resolve) => { setTimeout(() => resolve(false), 100); })]);
    window.kill();
    return { ...r, closed };
  };
  it('is reopened when the branch has new commits', async () => {
    const r = await open('new');
    assert.ok(r.closed);
    assert.match(r.out, /has new commits[\s\S]*opened PR #57/);
    assert.ok(!r.gh.some((c) => c.includes('--remove-label')));
  });
  it('stays open otherwise', async () => {
    const r = await open('old');
    assert.ok(!r.closed);
    assert.doesNotMatch(r.out, /opened|stopped/);
  });
});

describe('notes on a proposal', parallel, () => {
  const note = (text, change, reply = CARD) => bot(message(text, { reply }), { db: world(change) });
  it('is kept in the body before the hidden blocks, which still work', async () => {
    const { issue, tg } = await note('но без\nтени <!-- x');
    const { body } = issue(55);
    assert.match(body, /## Owner's notes\nThey win over the text above\.\n\n- но без\n {2}тени &lt;!-- x\n\n---\nDecision/);
    assert.match(body, /<!-- factory-ru \{.*\} -->/);
    assert.match(body, /<!-- factory-tg \{"root":3\} -->/);
    assert.deepEqual(buttons(tg[0]), [['impl:55', 'later:55', 'reject:55']]);
  });
  it('a second note joins the first', async () => {
    const r = await bot([message('раз', { reply: CARD }), message('два', { reply: CARD })]);
    assert.match(r.issue(55).body, /- раз\n- два\n/);
    assert.equal(r.issue(55).body.match(/Owner's notes/g).length, 1);
  });
  it('a queued task keeps the queue buttons', async () => {
    const r = await note('x', (d) => { accepted(d); d.state({ tasks: [55] }); });
    assert.deepEqual(buttons(r.tg[0])[0], ['qfirst:55', 'qnow:55']);
  });
  it('is refused while the Developer works', async () => {
    const r = await note('поздно', (d) => { accepted(d); d.runs.push('Implement proposal #55'); });
    assert.deepEqual(r.gh, []);
    assert.match(r.tg[0].text, /Не записал/);
  });
  it('becomes a rework once there is a PR', async () => {
    const r = await note('правь', (d) => { accepted(d); d.prs.push({ number: 70, headRefName: 'factory/issue-55' }); });
    assert.match(r.gh.at(-1), /^workflow run factory-rework\.yml .*pr=70/);
  });
  it('offers a new plan when the plan is written', async () => {
    const r = await note('иначе', (d) => { accepted(d); d.issue(55).comments = [PLAN]; }, '📋 План: X\nпредложение #55 · задача большая');
    assert.deepEqual(buttons(r.tg[0]), [['replan:55', 'plan:55']]);
  });
  it('offers another start after a failure', async () => {
    const r = await note('иначе', accepted, '❌ Реализация сорвалась: X\nпредложение #55');
    assert.equal(buttons(r.tg[0])[0][0], 'retry:55');
  });
  it('is refused on a closed proposal', async () => {
    const r = await note('x', (d) => { d.issue(55).state = 'CLOSED'; });
    assert.deepEqual(r.gh, []);
  });
});

describe('plain messages', parallel, () => {
  it('a text is offered as a task and is not printed to the public log', async () => {
    const r = await bot(message('секретное слово'));
    assert.deepEqual(buttons(r.tg[0]), [['newtask:1', 'newtask:0']]);
    assert.equal(r.tg[0].reply_parameters.message_id, 7);
    assert.doesNotMatch(r.out, /секретное/);
  });
  it('a photo caption is offered too', async () => {
    const r = await bot(message(null, { caption: 'съехала', photo: [{}] }));
    assert.match(r.tg[0].text, /Картинку я не передаю/);
  });
  for (const [name, rest, answer] of [['a photo', { photo: [{}] }, /Картинки/], ['a voice message', { voice: {} }, /Голосовые/], ['a sticker', { sticker: {} }, /только текст/]]) {
    it(`${name} without text gets an explanation`, async () => assert.match((await bot(message(null, rest))).tg[0].text, answer));
  }
  for (const [name, rest] of [['the other pictures of an album', { photo: [{}], media_group_id: '1' }], ['a pin', { pinned_message: {} }]]) {
    it(`${name}: silence`, async () => assert.deepEqual((await bot(message(null, rest))).tg, []));
  }
  it('an unknown command gets the help', async () => assert.match((await bot(message('/start'))).tg[0].text, /\/task/));
  it('/ideas asks where to look, the buttons and the old commands start the PM', async () => {
    const asked = await bot(message('/ideas'));
    assert.deepEqual([asked.gh, buttons(asked.tg[0])], [[], [['pm:0', 'pm:1']]]);
    const r = await bot([press('pm:0'), press('pm:1'), message('/pm'), message('/pmux')]);
    assert.deepEqual(r.gh.map((c) => c.includes('ux=true')), [false, true, false, true]);
    assert.ok(r.gh.every((c) => c.startsWith('workflow run pm-daily.yml')));
  });
  it('«Да» starts a brief with the text or the caption', async () => {
    const r = await bot([press('newtask:1', { source: { text: 'хочу кнопку' } }), press('newtask:1', { source: { caption: 'подпись' } })]);
    assert.match(r.gh[0], /^workflow run factory-brief\.yml .*task=хочу кнопку$/);
    assert.match(r.gh[1], /task=подпись$/);
  });
  it('«Нет» or a deleted text starts nothing', async () => {
    assert.deepEqual((await bot([press('newtask:0', { source: { text: 'x' } }), press('newtask:1')])).gh, []);
  });
});

describe('/list', parallel, () => {
  it('is one message with pages', async () => {
    const { tg } = await bot(message('/list'));
    assert.equal(tg.length, 1);
    assert.match(tg[0].text, /Первая/);
    assert.deepEqual(buttons(tg[0]).at(-1), PAGES);
    assert.equal(tg[0].reply_markup.inline_keyboard.at(-1)[0].text, '1 из 4');
  });
  it('turns to the item of the button', async () => {
    const { tg } = await bot(press('list:2:plan60', { keyboard: [PAGES] }));
    const edit = tg.find((c) => c.tg === 'editMessageText');
    assert.match(edit.text, /Большая задача/);
    assert.deepEqual(buttons(edit).at(-1), ['list:1:pr58', 'list:2:plan60', 'list:3:idea55']);
  });
  it('shows the last item when the one asked for is gone', async () => {
    const { tg } = await bot(press('list:9:pr999', { keyboard: [PAGES] }));
    assert.match(tg.at(-1).text, /Синяя кнопка/);
  });
  it('says so when nothing waits any more', async () => {
    const { tg } = await bot(press('list:0:pr57', { keyboard: [PAGES] }), { db: world((d) => { d.issues.length = 1; d.prs = []; }) });
    assert.match(tg.at(-1).text, /Ничего не ждёт решения/);
    assert.ok(!tg.at(-1).reply_markup);
  });
  // #55 is in the queue, #60 is deferred.
  const lists = (d) => { d.issue(55).labels.push('accepted'); d.issue(60).labels = ['feature-proposal', 'deferred']; d.state({ tasks: [55] }); };
  const OTHERS = ['list:0:queue', 'list:0:later'];
  it('keeps the queue and the deferred proposals apart from the decisions', async () => {
    const { tg } = await bot(message('/list'), { db: world(lists) });
    assert.deepEqual(buttons(tg[0]).slice(-2), [PAGES, OTHERS]);
    assert.deepEqual(tg[0].reply_markup.inline_keyboard.at(-1).map((b) => b.text), ['🕒 Очередь: 1', '⏸ Отложенное: 1']);
    const open = async (key) => (await bot(press(`list:0:${key}`, { keyboard: [PAGES, OTHERS] }), { db: world(lists) })).tg.find((c) => c.tg === 'editMessageText');
    const queue = await open('queue');
    assert.match(queue.text, /Синяя кнопка[\s\S]*1-я в очереди/);
    assert.deepEqual(buttons(queue), [['qfirst:55', 'qnow:55'], ['qdrop:55'], ['list:0:main', 'list:0:later']]);
    const later = await open('later');
    assert.match(later.text, /Большая задача[\s\S]*отложено/);
    assert.deepEqual(buttons(later), [['impl:60', 'reject:60'], ['list:0:main', 'list:0:queue']]);
    // The task has left the queue since: the same list says it is empty.
    assert.match((await bot(press('list:0:queue55', { keyboard: [OTHERS] }))).tg.at(-1).text, /Очередь пуста/);
  });
  it('without decisions still leads to the queue', async () => {
    const { tg } = await bot(message('/list'), { db: world((d) => { lists(d); d.prs = []; }) });
    assert.match(tg[0].text, /Ничего не ждёт решения/);
    assert.deepEqual(buttons(tg[0]), [OTHERS]);
  });
  it('a decision keeps both rows of the list', async () => {
    const keyboard = [['merge:57', 'close:57'], PAGES, OTHERS];
    assert.deepEqual(buttons((await bot(press('close:57', { keyboard }))).tg.at(-1)), [['merge:57'], ['closeyes:57'], PAGES, OTHERS]);
    assert.deepEqual(buttons((await bot(press('merge:57', { keyboard }))).tg.at(-1)), [PAGES, OTHERS]);
  });
  it('keeps the pages after a decision and is not kept as a queue message', async () => {
    const r = await bot(press('impl:55', { keyboard: [['impl:55'], PAGES] }), { db: world((d) => d.state({ tasks: [60] })) });
    assert.deepEqual(buttons(r.tg.at(-1)).at(-1), PAGES);
    assert.deepEqual(r.state.tasks, [60, 55]);
    assert.equal(r.state.cards, undefined);
  });
  it('a proposal pressed outside a list is kept as a queue message', async () => {
    const r = await bot(press('impl:55'), { db: world((d) => d.state({ tasks: [60] })) });
    assert.equal(r.state.cards[0].task, 55);
    assert.match(r.tg.at(-1).text, /2-я/);
  });
});

describe('plans wait in the queue', parallel, () => {
  const large = (d) => { d.prs = []; d.issue(55).body = `effort: **L**\n${d.issue(55).body}`; };
  const go = (data, change = () => {}) => bot(press(data), { db: world((d) => { large(d); change(d); }) });
  const advance = (change) => run('await m.advance()', { module: 'factory-queue.mjs', args: ['x'], db: world((d) => { large(d); accepted(d); d.state({ tasks: [55] }); change(d); }) });
  it('starts at once when nothing is ahead', async () => {
    const r = await go('impl:55');
    assert.match(r.gh.join(), /workflow run factory-plan\.yml .*issue=55/);
    assert.deepEqual(r.state.tasks, []);
    assert.equal(r.state.started.plan, true);
  });
  for (const [name, title] of [['an implementation', 'Implement proposal #1'], ['another plan', 'Plan for proposal #60']]) {
    it(`waits for ${name} and cannot skip the queue`, async () => {
      const r = await go('impl:55', (d) => d.runs.push(title));
      assert.ok(!r.gh.some((c) => c.startsWith('workflow')));
      assert.deepEqual(r.state.tasks, [55]);
      assert.match(r.tg.at(-1).text, /Начну с плана, когда/);
      assert.deepEqual(buttons(r.tg.at(-1)), [['qfirst:55'], ['qdrop:55']]);
    });
  }
  it('an old «Начать сейчас» does not start it', async () => {
    const r = await go('qnow:55', (d) => { accepted(d); d.state({ tasks: [55] }); });
    assert.ok(!r.gh.some((c) => c.startsWith('workflow')));
    assert.deepEqual(r.state.tasks, [55]);
  });
  it('«Сделать план заново» waits too, and the old plan is not offered', async () => {
    const r = await go('replan:55', (d) => { accepted(d); d.issue(55).comments = [PLAN]; d.runs.push('Implement proposal #1'); });
    assert.ok(!r.gh.some((c) => c.startsWith('workflow')));
    assert.deepEqual(r.state.tasks, [55]);
    const status = await bot(message('/status'), { db: r.db });
    assert.ok(!buttons(sentOf(status)).flat().includes('plan:55'));
  });
  it('the poll starts the plan in its turn', async () => {
    assert.deepEqual((await advance((d) => d.runs.push('Implement proposal #1'))).gh.filter((c) => c.startsWith('workflow')), []);
    assert.match((await advance(() => {})).gh.join('\n'), /workflow run factory-plan\.yml .*issue=55/);
  });
  it('an implementation waits for a running plan', async () => {
    const r = await bot(press('impl:55'), { db: world((d) => { d.prs = []; d.runs.push('Plan for proposal #60'); }) });
    assert.match(r.tg.at(-1).text, /будет готов план #60/);
    assert.deepEqual(r.state.tasks, [55]);
  });
  it('two runs are counted in the first line of the status and named below', async () => {
    const r = await bot(message('/status'), { db: world((d) => d.runs.push('Implement proposal #1', 'Plan for proposal #60')) });
    assert.match(sentOf(r).text, /^<b>.*⚙️ 2 в работе.*<\/b>/);
    assert.match(sentOf(r).text, /🔨 Первая · 0 мин · #1\n📝 Большая задача · план · 0 мин · #60/);
  });
});

describe('decisions on a PR', parallel, () => {
  it('«Отклонить» first asks, and the pages stay last', async () => {
    const r = await bot(press('close:57', { keyboard: [['merge:57', 'close:57'], PAGES] }));
    assert.deepEqual(r.gh, []);
    assert.deepEqual(buttons(r.tg.at(-1)), [['merge:57'], ['closeyes:57'], PAGES]);
  });
  it('the second press closes the PR and frees the proposal', async () => {
    const r = await bot(press('closeyes:57'));
    assert.equal(r.pr(57).state, 'CLOSED');
    assert.ok(!r.issue(1).labels.includes('accepted'));
    assert.deepEqual(buttons(r.tg.at(-1)), [['impl:1', 'later:1'], ['reject:1']]);
  });
  it('«Влить» names the next task of the queue', async () => {
    const r = await bot(press('merge:57'), { db: world((d) => d.state({ tasks: [55] })) });
    assert.match(r.gh[0], /^workflow run factory-merge\.yml .*pr=57 -f action=merge/);
    assert.match(r.tg.at(-1).text, /Дальше по очереди: #55 «Синяя кнопка»/);
  });
  it('a stranger can do nothing', async () => {
    const r = await bot([press('closeyes:57', { from: 2 }), press('list:0:pr57', { from: 2 }), message('/list', { from: 2 })]);
    assert.deepEqual(r.gh, []);
    assert.deepEqual(r.tg.filter((c) => c.tg !== 'answerCallbackQuery'), []);
  });
});

describe('«Остановить»', parallel, () => {
  const stop = (run) => bot(press('stop:7'), { db: world((d) => { d.run = run; }) });
  it('cancels a run of the factory, whatever its run-name is', async () => {
    const r = await stop({ path: '.github/workflows/factory-implement.yml', name: 'Implement proposal #69', status: 'in_progress' });
    assert.deepEqual(r.gh, ['run cancel 7 --repo x/y']);
    assert.match(r.tg.at(-1).text, /Останавливаю/);
  });
  it('leaves a finished run and other workflows alone', async () => {
    assert.deepEqual((await stop({ path: '.github/workflows/factory-qa.yml', status: 'completed' })).gh, []);
    assert.deepEqual((await stop({ path: '.github/workflows/telegram-poll.yml', name: 'Factory Telegram buttons', status: 'in_progress' })).gh, []);
  });
});

describe('the status', parallel, () => {
  const waits = async (...runs) => buttons(sentOf(await bot(message('/status'), { db: world((d) => d.runs.push(...runs)) }))).flat();
  it('merges only a PR that passed QA and left the old tests alone', async () => {
    assert.deepEqual(await waits(), ['merge:57', 'cards:58', 'plan:60', 'cards:0']);
  });
  it('has decisions first, then the work, and no empty sections', async () => {
    const text = async (change) => sentOf(await bot(message('/status'), { db: world(change) })).text.replace(/ · \d\d:\d\d$/, '');
    assert.equal(await text((d) => { d.runs.push('Rework PR #58', 'Docs'); d.state({ tasks: [55] }); d.issue(55).labels.push('accepted'); }), [
      '<b>🙋 2 решения · ⚙️ 2 в работе</b>', '',
      '<b>Реши</b>', '🔀 Первая — можно влить · PR #57', '📝 Большая задача — одобрить план · #60', '',
      '<b>В работе</b>', '🔧 Вторая · доработка · 0 мин · PR #58', '📚 Docs обновляет документы · 0 мин', '🕒 В очереди: 1', '',
      '🏭 Статус фабрики'].join('\n'));
    assert.equal(await text((d) => { d.issues.length = 1; d.prs = []; }), '<b>✅ Всё спокойно</b>\n\n🏭 Статус фабрики');
  });
  it('/status moves the pinned message to the end, the poll edits it in place', async () => {
    const env = { PINNED: JSON.stringify({ message_id: 40, from: { is_bot: true }, text: STATUS }) };
    const calls = (r) => r.tg.map((c) => [c.tg, c.message_id].filter(Boolean).join(' '));
    assert.deepEqual(calls(await bot(message('/status'), { env })), ['getChat', 'sendMessage', 'pinChatMessage 900', 'deleteMessage 40']);
    assert.deepEqual(calls(await run(path.join(scripts, 'factory-pin.mjs'), { env })), ['getChat', 'editMessageText 40']);
    const old = await bot(message('/status'), { env: { ...env, TG_FAIL: 'deleteMessage' } });
    assert.deepEqual(calls(old).slice(3), ['deleteMessage 40', 'unpinChatMessage 40', 'editMessageText 40']);
    // Somebody else's pinned message stays.
    const other = { PINNED: JSON.stringify({ message_id: 41, from: { is_bot: false }, text: 'x' }) };
    assert.deepEqual(calls(await bot(message('/status'), { env: other })), ['getChat', 'sendMessage', 'pinChatMessage 900']);
  });
  it('the service message about a pin is removed', async () => {
    const pin = message(null, { pinned_message: {} });
    pin.message.from = { id: 99, is_bot: true };
    assert.deepEqual((await bot(pin)).tg.map((c) => c.tg), ['deleteMessage']);
  });
  it('hides a PR while its implementation or rework runs', async () => {
    assert.ok(!(await waits('Implement proposal #1')).includes('merge:57'));
    assert.ok(!(await waits('Rework PR #57')).includes('merge:57'));
    assert.ok((await waits('Implement proposal #12')).includes('merge:57'));
  });
  it('keeps its text after a press and loses only that button', async () => {
    const r = await bot(press('merge:57', { text: STATUS, keyboard: [['merge:57'], ['plan:60']] }));
    assert.ok(!r.tg.some((c) => c.tg === 'editMessageText'));
    assert.deepEqual(buttons(r.tg.find((c) => c.tg === 'editMessageReplyMarkup')), [['plan:60']]);
  });
  it('opens the proposals and a PR as cards below', async () => {
    const r = await bot([press('cards:0', { text: STATUS }), press('cards:58', { text: STATUS })]);
    const sent = r.tg.filter((c) => c.tg === 'sendMessage');
    assert.match(sent[0].text, /Синяя кнопка/);
    assert.ok(buttons(sent[1])[0].includes('rework:58'));
  });
});

describe('fewer messages', parallel, () => {
  const proposal = (n) => ({ title: `T${n}`, title_ru: `Идея ${n}`, summary_ru: 'Суть.', files: [], findings: [] });
  const publish = (env, kind) => run(path.join(scripts, 'factory-publish.mjs'), { args: ['proposals'],
    env: { PM_JSON: JSON.stringify({ proposals: [1, 2, 3].map(proposal) }), QA_JSON: '{}', KIND: kind || '', ...env } });
  it('three proposals are three messages with one sound', async () => {
    const { tg } = await publish({});
    assert.deepEqual(tg.map((c) => [c.text.match(/Идея \d/)[0], c.disable_notification]), [['Идея 1', false], ['Идея 2', true], ['Идея 3', true]]);
    assert.ok(tg.every((c) => !/замечания/.test(c.text)));
  });
  it('after a UX review the first one links to all findings, a cleanup says what it is', async () => {
    const { tg } = await publish({ UX_JSON: JSON.stringify({ findings: [{ severity: 'low', problem: 'p', where: 'w', principle: 'x', suggestion: 's' }] }) });
    assert.deepEqual(tg.map((c) => /issues\/61">Все замечания обхода: 1</.test(c.text)), [true, false, false]);
    assert.match((await publish({}, 'cleanup')).tg[0].text, /<i>#61 · уборка кода<\/i>/);
  });
  it('only the first rework starts by itself, the button is there after any number of rounds', async () => {
    const report = (rounds, verdict = 'issues') => run(path.join(scripts, 'factory-publish.mjs'), { args: ['implemented'], env: { ISSUE: '1', PR_URL: 'https://github.com/x/y/pull/57', CHANGED: 'true',
      CHECKS_OK: 'true', DEV_JSON: '{"summary_ru":"x"}', QA_JSON: JSON.stringify({ verdict }), ROUNDS: rounds, RUN_URL: 'https://x' } });
    const started = (r) => r.gh.filter((c) => c.startsWith('workflow run factory-rework.yml')).length;
    const first = await report('0');
    assert.deepEqual([started(first), buttons(first.tg.at(-1))], [1, [['close:57']]]);
    for (const rounds of ['1', '2', '7']) {
      const r = await report(rounds);
      assert.deepEqual([started(r), buttons(r.tg.at(-1))[0]], [0, ['merge:57', 'rework:57', 'close:57']]);
    }
    assert.ok(!buttons((await report('7', 'pass')).tg.at(-1)).flat().includes('rework:57'));
    const pressed = await bot(press('rework:57'));
    assert.match(pressed.gh[0], /^workflow run factory-rework\.yml .*pr=57$/);
  });
  it('a report that needs nothing from the owner is silent', async () => {
    const report = (rounds) => run(path.join(scripts, 'factory-publish.mjs'), { args: ['implemented'], env: { ISSUE: '1', PR_URL: 'https://github.com/x/y/pull/57', CHANGED: 'true',
      CHECKS_OK: 'true', DEV_JSON: '{"summary_ru":"x"}', QA_JSON: '{"verdict":"issues"}', ROUNDS: rounds, RUN_URL: 'https://x' } });
    assert.equal((await report('0')).tg.at(-1).disable_notification, true);
    assert.equal((await report('1')).tg.at(-1).disable_notification, false);
  });
  const progress = (conclusion, env) => run(path.join(scripts, 'factory-progress.mjs'), { env, db: world((d) => {
    d.issue(1).body = d.issue(1).body.replace('{"root":3}', '{"root":3,"card":8,"cardRun":7,"active":true}');
    d.run = { id: 7, status: 'completed', conclusion, display_title: 'Implement proposal #1', created_at: new Date().toISOString(), updated_at: new Date().toISOString(), html_url: 'https://x' };
  }) });
  it('the live message goes away when its run ends', async () => {
    for (const end of ['success', 'failure']) {
      const r = await progress(end);
      assert.deepEqual(r.tg.map((c) => [c.tg, c.message_id]), [['deleteMessage', 8]]);
      assert.match(r.issue(1).body, /"card":null,"cardRun":7,"active":false/);
    }
  });
  it('a stopped run leaves a line, and so does a message that cannot be deleted', async () => {
    const r = await progress('cancelled');
    assert.deepEqual(r.tg.map((c) => c.tg), ['editMessageText']);
    assert.match(r.tg[0].text, /Остановлено/);
    const stuck = await progress('success', { TG_FAIL: 'deleteMessage' });
    assert.deepEqual(stuck.tg.map((c) => c.tg), ['deleteMessage', 'editMessageText']);
    assert.match(stuck.issue(1).body, /"active":false/);
  });
  it('the weekly summary has one line about the open QA audits', async () => {
    const week = (change) => run(path.join(scripts, 'factory-summary.mjs'), { db: world((d) => { d.issues.length = 1; d.prs = []; change(d); }) });
    const report = (number, n) => ({ number, labels: ['qa-report'], title: `QA audit 2026-12-27: ${n} problem(s)`, body: '' });
    const { text } = (await week((d) => d.issues.push(report(64, 3), report(18, 6)))).tg[0];
    assert.match(text, /q=is%3Aopen\+label%3Aqa-report">🔎 Аудит QA: проблем — 9, открытых отчётов — 2<\/a>$/);
    assert.doesNotMatch((await week(() => {})).tg[0].text, /Аудит/);
  });
  // DRY_RUN sends at any hour.
  const morning = (change) => run(path.join(scripts, 'factory-digest.mjs'), { env: { DRY_RUN: '1' }, db: world(change) });
  it('the morning note is sent only when there is something to tell', async () => {
    assert.equal((await morning()).tg.length, 1);
    assert.deepEqual((await morning((d) => { d.issues.length = 1; d.prs = []; })).tg, []);
  });
});

describe('listening', parallel, () => {
  it('answers every message that comes later within a second and a half', async () => {
    const r = await bot([{ ...message('/start'), at: 1000 }, { ...message('/start'), at: 2500 }], { env: { LISTEN_UNTIL: String(Math.ceil(Date.now() / 1000) + 5) } });
    assert.equal(r.tg.length, 2);
    for (const [i, sent] of [1000, 2500].entries()) assert.ok(r.tg[i].at >= sent && r.tg[i].at < sent + 1500, `sent at ${sent}, answered at ${r.tg[i].at} ms`);
  });
  it('a lost answer does not run the task twice or stop the next one', async () => {
    const r = await bot([message('/task А'), message('/task Б')], { env: { TG_FAIL: 'sendMessage' } });
    assert.deepEqual(r.gh.map((c) => c.at(-1)), ['А', 'Б']);
  });
});

describe('the gist', parallel, () => {
  const MODULE = { module: 'factory-gist.mjs' };
  const asked = (labels, gist) => ({ ...MODULE, db: world((d) => { d.issue(31).labels.push(...labels); d.state({ tasks: [5], gist }); }) });
  const ago = (min) => new Date(Date.now() - min * 60000).toISOString();
  it('/gist and the button leave a request and drop the old answer', async () => {
    for (const update of [message('/gist'), press('gist:0')]) {
      const r = await bot(update, { db: world((d) => d.issue(31).labels.push('gist-failed')) });
      assert.deepEqual(r.issue(31).labels, ['factory-state', 'gist-sync']);
      assert.ok(r.state.gist.at);
    }
  });
  const docs = (gist, options = {}) => run(path.join(scripts, 'factory-publish.mjs'), { args: ['docs'], ...options,
    env: { STATUS: 'success', CHANGED: 'true', GIST: gist, SHA: 'abcdef123', REASON: 'PR #5', WRITER_JSON: '{"summary_ru":"x"}', RUN_URL: 'https://x', ...options.env } });
  it('Docs asks for it without the owner and leaves the state to the poll', async () => {
    const r = await docs('true', { db: world((d) => { d.issue(31).labels.push('gist-failed'); d.state({ tasks: [5] }); }) });
    assert.deepEqual(r.issue(31).labels, ['factory-state', 'gist-sync']);
    assert.deepEqual(r.state, { tasks: [5] });
    assert.deepEqual(r.tg, []);
  });
  it('Docs tells about a success only when the owner asked for the run', async () => {
    const r = await docs('');
    assert.deepEqual([r.gh, r.tg], [[], []]);
    const asked = await docs('', { env: { REASON: 'telegram' } });
    assert.match(asked.tg[0].text, /Документы обновлены/);
    assert.doesNotMatch(asked.tg[0].text, /Gist|undefined/);
    assert.match((await docs('', { env: { REASON: 'telegram', CHANGED: 'false' } })).tg[0].text, /всё актуально/);
    assert.match((await docs('', { env: { STATUS: 'failure' } })).tg[0].text, /не обновлены/);
  });
  it('Docs tells about skipped screenshots even when nobody asked for the run', async () => {
    const env = { SHOTS_PENDING: 'a'.repeat(40) };
    const updated = (await docs('', { env })).tg[0].text;
    assert.match(updated, /Документы обновлены/);
    assert.match(updated, /Скриншоты не проверены/);
    const same = (await docs('', { env: { ...env, CHANGED: 'false' } })).tg[0].text;
    assert.match(same, /Тексты уже соответствуют/);
    assert.match(same, /Скриншоты не проверены/);
  });
  it('Docs gives the button when it could not ask', async () => {
    const r = await docs('true', { db: world((d) => { d.issue(31).labels = ['other']; }) });
    assert.deepEqual(buttons(r.tg[0]), [['gist:0']]);
  });
  const merged = (status, change) => run(path.join(scripts, 'factory-publish.mjs'), { args: ['merge-result'], db: world(change),
    env: { STATUS: status, GIST: 'true', PR_URL: 'https://github.com/x/y/pull/57', RUN_URL: 'https://x' } });
  it('a merged PR that changed the texts asks for it, one that was not merged does not', async () => {
    const r = await merged('merged');
    assert.deepEqual(r.issue(31).labels, ['factory-state', 'gist-sync']);
    assert.match(r.tg[0].text, /обновятся сами/);
    assert.ok(!r.tg[0].reply_markup);
    assert.deepEqual((await merged('merge-failed')).issue(31).labels, ['factory-state']);
    assert.deepEqual(buttons((await merged('merged', (d) => { d.issue(31).labels = ['other']; })).tg[0]), [['gist:0']]);
  });
  it('the poll follows a request of Docs: starts the wait, or reports a result that is already there', async () => {
    const waiting = await run('await m.reportGist()', asked(['gist-sync']));
    assert.ok(waiting.state.gist.at);
    assert.deepEqual(waiting.state.tasks, [5]);
    assert.equal(waiting.tg.length, 0);
    const done = await run('await m.reportGist(); await m.reportGist()', asked(['gist-done']));
    assert.equal(done.tg.length, 1);
    assert.deepEqual(done.state, { tasks: [5] });
  });
  it('reports the result once and keeps the rest of the state', async () => {
    const r = await run('await m.reportGist(); await m.reportGist()', asked(['gist-done'], { at: ago(1) }));
    assert.equal(r.tg.length, 1);
    assert.match(r.tg[0].text, /обновлён/);
    assert.deepEqual(r.state, { tasks: [5] });
  });
  it('says once that the Mac is silent', async () => {
    const r = await run('await m.reportGist(); await m.reportGist()', asked(['gist-sync'], { at: ago(11) }));
    assert.equal(r.tg.length, 1);
    assert.match(r.tg[0].text, /Mac не отвечает/);
  });
  const mac = path.join(root, 'app/mac/factory-preview.mjs');
  const ask = (change = () => {}) => world((d) => { d.issue(31).labels.push('gist-sync'); d.prs = []; change(d); });
  it('the Mac updates only the file that differs', async () => {
    const r = await run(mac, { db: ask() });
    assert.equal(r.gh.filter((c) => c.startsWith('gist edit')).length, 1);
    assert.deepEqual(r.gist, { 'PRIVACY.md': 'new\n', 'TERMS.md': 'same\n' });
    assert.deepEqual(r.issue(31).labels, ['factory-state', 'gist-done']);
  });
  it('the Mac reports a failure and never writes an empty file', async () => {
    for (const change of [(d) => { d.gist = null; }, (d) => { d.files['PRIVACY.md'] = ''; }]) {
      const r = await run(mac, { db: ask(change) });
      assert.deepEqual(r.issue(31).labels, ['factory-state', 'gist-failed']);
      assert.ok(!r.gh.some((c) => c.startsWith('gist edit')));
    }
  });
  it('the Mac does nothing without a request', async () => assert.deepEqual((await run(mac, { db: world((d) => { d.prs = []; }) })).gh, []));
});

it('usage is one line per agent, whatever its jobs were', async () => {
  const roles = { developer: { cost: 9 }, rework: { cost: 3.4 }, 'qa-browser': { cost: 2 }, 'qa-review': { cost: 0.04 }, review: { cost: 1 }, writer: { cost: 0.5 } };
  const { out } = await run(`console.log(JSON.stringify(m.usageLines(${JSON.stringify(roles)})))`, { module: 'telegram.mjs' });
  assert.deepEqual(JSON.parse(out), ['Developer — $12', 'QA — $2.0', 'Reviewer — $1.0', 'Docs — $0.5']);
});

describe('the Claude limits', parallel, () => {
  const at = '2026-12-28T17:46:00Z';
  const epoch = (iso) => Date.parse(iso) / 1000;
  const limits = { at, five_hour: { used: 0.32, resets: epoch('2026-12-28T21:00:00Z') }, seven_day: { used: 0.85, resets: epoch('2026-12-31T18:00:00Z') } };
  const windows = async (value, now) => JSON.parse((await run(`console.log(JSON.stringify(m.limitWindows(${JSON.stringify(value)}, new Date('${now}'))))`, { module: 'factory-status.mjs', args: ['test'] })).out);
  const record = (events) => run(path.join(scripts, 'claude-error.mjs'), {
    prepare: (dir) => fs.writeFileSync(path.join(dir, 'out.json'), JSON.stringify(events.map((e) => ({ type: 'rate_limit_event', rate_limit_info: e })))),
    args: ['out.json', 'pm'], inHome: true });
  const finished = (id, updated) => ({ id, display_title: 'Docs', status: 'completed', path: '.github/workflows/factory-docs.yml', updated_at: updated });
  const read = (state, runs, annotations) => run(path.join(scripts, 'factory-limits.mjs'), { db: world((d) => { d.state(state); d.runs = runs; d.annotations = annotations; }) });

  it('shows what is left and when each window resets', async () => {
    assert.deepEqual(await windows(limits, at), [
      { left: 68, text: '5 часов 68% (до 22:00)' },
      { left: 15, text: 'неделя 15% (до чт 19:00)' },
    ]);
  });
  it('a window is full again after its reset', async () => {
    assert.equal((await windows(limits, '2026-12-28T21:30:00Z'))[0].text, '5 часов 100%');
  });
  it('is in the pinned status, and is left out while nothing is known', async () => {
    const pin = async (state) => (await run(path.join(scripts, 'factory-pin.mjs'), { db: world((d) => d.state(state)) })).tg.find((c) => c.tg === 'sendMessage').text;
    const future = { at: new Date().toISOString(), five_hour: { used: 0.5, resets: Date.now() / 1000 + 3600 } };
    const text = await pin({ limits: future });
    assert.match(text, /^<b>.*🔋 50%<\/b>/);
    assert.match(text, /\n🔋 5 часов 50% \(до /);
    assert.ok(!(await pin({})).includes('🔋'));
  });
  it('an agent run records the last windows it saw', async () => {
    const window = (utilization) => ({ status: 'allowed', unifiedWindows: { five_hour: { utilization, resetsAt: 100 }, seven_day: { utilization: 0.4, resetsAt: 200 } } });
    const { out } = await record([window(0.1), window(0.234)]);
    const notice = JSON.parse(out.match(/title=Limits::(.*)/)[1]);
    assert.deepEqual([notice.five_hour, notice.seven_day], [{ used: 0.23, resets: 100 }, { used: 0.4, resets: 200 }]);
    assert.match((await record([{ status: 'allowed' }])).out, /No limit windows; fields: status/);
  });
  it('the poll keeps the newest record and looks at a run once', async () => {
    const note = (value) => [{ title: 'Limits', message: JSON.stringify(value) }];
    const runs = [finished(5, '2026-12-28T17:40:00Z'), finished(6, '2026-12-28T17:47:00Z')];
    const { state } = await read({ digest: 'x' }, runs, { 5: note({ ...limits, at: '2026-12-28T17:39:00Z' }), 6: note(limits) });
    assert.deepEqual(state, { digest: 'x', limitsSeen: '2026-12-28T17:47:00Z', limits });
    assert.deepEqual((await read(state, runs, {})).gh, []);
    // A run without a record keeps the known one.
    assert.deepEqual((await read(state, [finished(7, '2026-12-28T18:00:00Z')], {})).state.limits, limits);
  });
});
