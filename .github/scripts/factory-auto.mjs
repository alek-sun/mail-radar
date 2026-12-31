// The auto mode (/auto): once a day the best undecided proposal is taken into work without the owner, and its PR is merged
// by itself when every check is clean. Problems are reworked and failed runs repeated up to LIMIT times; what is left waits for
// the owner and does not hold the next task. The mode is kept in the factory state: `auto` { on, day — the day whose task is
// chosen, pm, asks and pmAt — the day, how many times and when the PM was asked, waits — PRs left for the owner, work — per task: repeats made, the last start
// (did, on which PR head, at), stopped — the head on which the owner stopped a run }. The task and its PR carry the label `auto`; the rollback finds them by it.
import { pathToFileURL } from 'node:url';
import { repo, gh, ghJson, send, card, taskOf, parseRu, readState, writeState } from './telegram.mjs';
import { pausedUntil } from './factory-pause.mjs';
import { tasks, enqueue, dequeue, blocker, missingBase } from './factory-queue.mjs';
import { collect } from './factory-status.mjs';

const LABEL = 'auto';
export const ROLLED_BACK = 'rolled-back';
export const autoOn = () => Boolean(readState().state.auto?.on);
const save = (patch) => { const { state } = readState(); writeState({ ...state, auto: { ...state.auto, ...patch } }); };
const makeLabel = () => gh('label', 'create', LABEL, '--repo', repo, '--color', '5319e7', '--description', 'Taken by the auto mode', '--force');
export const isAuto = (issue) => ghJson('issue', 'view', String(issue), '--repo', repo, '--json', 'labels').labels.some((l) => l.name === LABEL);

// The result of the last browser QA, from the bot's comment (written by factory-publish.mjs); null without one.
export const qaMark = (data) => `<!-- factory-qa ${JSON.stringify(data)} -->`;
export function lastQa(comments) {
  const body = (comments || []).filter((c) => c.author?.login === 'github-actions' && c.body.startsWith('## Browser QA:')).at(-1)?.body;
  const json = body?.match(/<!-- factory-qa (\{.*\}) -->\s*$/)?.[1];
  try { return json ? JSON.parse(json) : null; } catch { return null; }
}

// Code that reaches mail, sign-in, the network or the system: such a change is never merged without the owner.
const SENSITIVE_FILES = /^app\/((gmail-|imap-|smtp-).*|PRIVACY\.md|TERMS\.md|owl-prompt\.txt|package\.json|mac\/.*)$/;
const SENSITIVE_CODE = /googleapis|oauth|(access|refresh|id)_?token|\btoken\.|client_?secret|password|\/send\b|\bsend(Mail|Message|Reply)|\/trash\b|\btrash\w*\(|batchDelete|batchModify|\bimap|\bsmtp|child_process|\bexec(File)?(Sync)?\(|\bspawn\(|\beval\(|https?:\/\/(?!127\.0\.0\.1|localhost|www\.w3\.org)/i;
const isText = (file) => /\.md$|\.test\.js$|^docs\/|^app\/i18n\//.test(file);
// Why a PR that passed every check must still wait for the owner, in Russian; '' when it may be merged by itself.
function holdReason(pr, qa) {
  if (qa.testsChanged) return 'изменены существующие тесты';
  const files = ghJson('api', `repos/${repo}/pulls/${pr}/files?per_page=100`);
  if (files.length >= 100) return 'слишком много файлов';
  for (const { filename, previous_filename: from, patch } of files) {
    for (const name of [filename, from].filter(Boolean)) {
      if (SENSITIVE_FILES.test(name)) return `изменён ${name.split('/').pop()}`;
      if (!/^(app|docs)\/|^README\.md$/.test(name) || name.startsWith('docs/factory/')) return `изменён ${name}`;
    }
    if (isText(filename) || /\.(png|svg|jpe?g|woff2|m4a)$/.test(filename)) continue;
    // GitHub leaves the patch out when it is too large.
    if (!patch) return `не видно изменений в ${filename.split('/').pop()}`;
    if (patch.split('\n').some((line) => /^[+-](?!\s*\/\/)/.test(line) && SENSITIVE_CODE.test(line))) return `${filename.split('/').pop()}: код связан с письмами, входом или сетью`;
  }
  return '';
}

// How many rework rounds and, apart from them, repeats (a failed run, a stuck check, a merge that did not go through)
// one task gets without the owner.
export const LIMIT = 5;
// The code review starts no rework after this many rounds: a dispute between two agents goes to the owner.
export const REVIEW_LIMIT = 2;
const ago = (date) => Date.now() - new Date(date || 0);
const workOf = (issue) => readState().state.auto?.work?.[issue] || {};

// What the auto mode does next with a PR on which nothing runs: { action, repeat } or { wait: the reason, in Russian }.
export function nextStep(pr, qa, head, work = {}) {
  const repeat = (action, wait) => ((work.repeats || 0) < LIMIT ? { action, repeat: true } : { wait: `${wait}, ${LIMIT} повторов не помогли` });
  const again = work.head === head && work.did;
  if (work.stopped === head) return { wait: 'запуск остановлен тобой' };
  if (!qa || qa.head !== head) return repeat('qa', 'последняя версия не проверена QA');
  if (!qa.checks || qa.verdict === 'issues') {
    const why = qa.checks ? 'QA нашёл проблемы' : 'тесты не прошли';
    if ((qa.rounds || 0) >= LIMIT) return { wait: `${why}, доработок уже ${qa.rounds}` };
    return again === 'rework' ? repeat('rework', `${why}, доработка не удалась`) : { action: 'rework' };
  }
  // Without a review (it failed or got stuck: `none`) the PR goes on: the review never holds the auto mode.
  if (qa.review === 'problems') {
    if ((qa.rounds || 0) >= REVIEW_LIMIT) return { wait: `ревьюер нашёл ошибки, доработок уже ${qa.rounds}` };
    return again === 'rework' ? repeat('rework', 'ревьюер нашёл ошибки, доработка не удалась') : { action: 'rework' };
  }
  if (!['pass', 'skipped'].includes(qa.verdict)) return repeat('qa', 'QA не смог проверить в браузере');
  const wait = holdReason(pr, qa);
  if (wait) return { wait };
  return again === 'merge' ? repeat('merge', 'слияние не проходит') : { action: 'merge' };
}

// For the report of a failed run: which repeat the auto mode will make by itself; '' when the owner decides. Never throws.
export function repeatNote(issue, what = 'Повторю сам') {
  try {
    if (!issue || !autoOn()) return '';
    const { repeats = 0, stopped } = workOf(issue);
    return !stopped && isAuto(issue) && repeats < LIMIT ? `🤖 ${what}: повтор ${repeats + 1} из ${LIMIT}.` : '';
  } catch (error) {
    console.log(`::warning::Auto mode: ${String(error.message).split('\n')[0]}`);
    return '';
  }
}

// Remembered before the start, so that a failed save cannot start the same thing every minute.
function note(issue, did, head, repeat) {
  const work = workOf(issue);
  save({ work: { ...readState().state.auto.work, [issue]: { repeats: (work.repeats || 0) + (repeat ? 1 : 0), did, head, at: new Date().toISOString() } } });
}
// The owner stopped a run: the auto mode leaves the PR alone until its branch changes. `title` is the run's name.
export function stopped(title = '') {
  const pr = title.match(/ PR #(\d+)/)?.[1];
  const issue = title.match(/^Implement proposal #(\d+)/)?.[1];
  if (!autoOn() || !(pr || issue)) return;
  const found = ghJson('pr', 'list', '--repo', repo, '--state', 'open', '--limit', '30', '--json', 'number,headRefName,headRefOid')
    .find((p) => (pr ? String(p.number) === pr : p.headRefName === `factory/issue-${issue}`));
  const n = found?.headRefName.match(/^factory\/issue-(\d+)$/)?.[1];
  if (n) save({ work: { ...readState().state.auto.work, [n]: { ...workOf(n), stopped: found.headRefOid } } });
}
const DISPATCH = {
  qa: (pr) => ['factory-qa.yml', '-f', `pr=${pr}`],
  rework: (pr) => ['factory-rework.yml', '-f', `pr=${pr}`],
  merge: (pr) => ['factory-merge.yml', '-f', `pr=${pr}`, '-f', 'action=merge', '-f', 'auto=true'],
};

// Moves the tasks of the auto mode on: reworks, checks again, merges, repeats what failed. The PRs left for the owner are
// kept in `waits`: they do not hold the queue (factory-queue.mjs).
function moveOn() {
  const mine = ghJson('issue', 'list', '--repo', repo, '--label', LABEL, '--state', 'open', '--json', 'number,labels')
    .filter((i) => i.labels.some((l) => l.name === 'accepted')).map((i) => String(i.number));
  const { prs, open } = collect();
  // The next poll re-runs a transient failure or pauses on a limit (factory-alerts.mjs): what has just failed is left to it.
  const failed = ghJson('api', `repos/${repo}/actions/runs?status=failure&per_page=30`).workflow_runs.filter((r) => ago(r.updated_at) < 3 * 60 * 1000);
  const settling = (issue, pr) => ago(workOf(issue).at) < 2 * 60 * 1000
    || failed.some((r) => (pr && new RegExp(` PR #${pr}\\b`).test(r.display_title)) || r.display_title === `Implement proposal #${issue}`);
  const waits = [];
  for (const { number, issue } of prs) {
    if (!mine.includes(issue)) { waits.push(number); continue; }
    if (settling(issue, number)) continue;
    try {
      const pr = ghJson('pr', 'view', String(number), '--repo', repo, '--json', 'comments,headRefOid');
      const step = nextStep(number, lastQa(pr.comments), pr.headRefOid, workOf(issue));
      if (step.wait) { waits.push(number); console.log(`PR #${number} waits for the owner: ${step.wait}`); continue; }
      note(issue, step.action, pr.headRefOid, step.repeat);
      if (step.action === 'merge') { makeLabel(); gh('pr', 'edit', String(number), '--repo', repo, '--add-label', LABEL); }
      const [file, ...inputs] = DISPATCH[step.action](number);
      gh('workflow', 'run', file, '--repo', repo, ...inputs);
      console.log(`PR #${number}: ${step.action}${step.repeat ? ', a repeat' : ''}`);
    } catch (error) { console.log(`::warning::Auto mode, PR #${number}: ${String(error.message).split('\n')[0]}`); }
  }
  const { state } = readState();
  // An implementation that failed before it opened a PR goes back to the front of the queue.
  const lost = mine.filter((n) => !open.includes(n) && !(state.tasks || []).includes(Number(n)) && !settling(n)
    && !(state.started?.issue === Number(n) && ago(state.started.at) < 2 * 60 * 1000));
  if (lost.length) {
    const runs = ghJson('api', `repos/${repo}/actions/workflows/factory-implement.yml/runs?per_page=20`).workflow_runs;
    for (const n of lost) {
      const last = runs.find((r) => r.display_title === `Implement proposal #${n}`);
      if (last?.status !== 'completed' || last.conclusion !== 'failure' || (workOf(n).repeats || 0) >= LIMIT) continue;
      note(n, 'implement', '', true);
      enqueue(n, { first: true });
      console.log(`#${n}: implemented again`);
    }
  }
  // Finished tasks are forgotten; the state is written only when something changed.
  const auto = readState().state.auto;
  const work = Object.fromEntries(Object.entries(auto.work || {}).filter(([n]) => mine.includes(n)));
  if (JSON.stringify([waits, work]) !== JSON.stringify([auto.waits || [], auto.work || {}])) save({ waits, work });
}

// The owner's own tasks first, then the small ones, then the older ones. L needs a plan. «partly» is taken
// only when the PM has brought nothing better (pickTask).
const review = (issue) => issue.body.match(/Feasible: \*\*(\w+)\*\* · effort: \*\*([SML])\*\*/) || [];
export function candidates(issues, feasible = ['yes']) {
  const has = (i, name) => i.labels.some((l) => l.name === name);
  return issues.filter((i) => feasible.includes(review(i)[1]) && ['S', 'M'].includes(review(i)[2]))
    .sort((a, b) => has(b, 'from-owner') - has(a, 'from-owner') || review(b)[2].localeCompare(review(a)[2]) || a.number - b.number);
}

async function pickTask(now) {
  const { auto } = readState().state;
  const today = now.toLocaleDateString('en-CA', { timeZone: 'Europe/Amsterdam' });
  const hour = Number(now.toLocaleString('en-GB', { timeZone: 'Europe/Amsterdam', hour: '2-digit', hour12: false }));
  if (auto.day === today || hour < 10 || tasks().length || blocker()) return;
  const waiting = ghJson('issue', 'list', '--repo', repo, '--label', 'feature-proposal', '--state', 'open', '--author', 'github-actions[bot]', '--limit', '50', '--json', 'number,title,body,labels')
    .filter((i) => !i.labels.some((l) => ['accepted', 'deferred', 'rejected'].includes(l.name)));
  // How many times the PM was asked today.
  const asks = auto.pm === today ? auto.asks || 1 : 0;
  const free = (list) => list.find((i) => !missingBase(i));
  const pmRuns = ghJson('api', `repos/${repo}/actions/workflows/pm-daily.yml/runs?per_page=5`).workflow_runs;
  // A run started a moment ago may not be in GitHub's list yet; one that has just failed may be re-run by the next poll.
  const pmBusy = ago(auto.pmAt) < 3 * 60 * 1000 || pmRuns.some((r) => r.status !== 'completed' || (r.conclusion === 'failure' && ago(r.updated_at) < 3 * 60 * 1000));
  const task = free(candidates(waiting)) || (asks >= 2 && !pmBusy && free(candidates(waiting, ['partly'])));
  if (task) {
    // The day is closed last: if a call to GitHub fails, the next poll chooses again.
    makeLabel();
    enqueue(task.number);
    gh('issue', 'edit', String(task.number), '--repo', repo, '--add-label', 'accepted', '--add-label', LABEL);
    save({ day: today });
    const { title, root } = taskOf({ issue: task.number });
    await send(card({ title: `🤖 Улучшение дня: ${title || task.title}`, subtitle: `предложение #${task.number}`, text: parseRu(task.body).summary,
      note: 'Взял в работу сам. Если проверки чистые, волью; если нет, пришлю на решение.' }), null, { replyTo: root });
    return;
  }
  if (pmBusy) return;
  if (asks < LIMIT) {
    gh('workflow', 'run', 'pm-daily.yml', '--repo', repo);
    save({ pm: today, asks: asks + 1, pmAt: new Date().toISOString() });
    return;
  }
  save({ day: today });
  await send(card({ title: '🤖 Сегодня без улучшения', text: `Просил PM ${LIMIT} раз, небольшой выполнимой задачи не нашлось.`, note: 'Дай свою — /task, возьму её первой. Завтра попробую снова.' }), [['Посмотреть предложения', 'cards:0']]);
}

export async function tick(now = new Date()) {
  if (!autoOn() || pausedUntil()) return;
  try { moveOn(); } catch (error) { console.log(`::warning::Auto mode: ${String(error.message).split('\n')[0]}`); }
  await pickTask(now);
}

// The latest changes merged by the auto mode and not rolled back, the newest first.
export const autoMerged = () => ghJson('pr', 'list', '--repo', repo, '--state', 'merged', '--label', LABEL, '--limit', '20', '--json', 'number,title,mergedAt,labels,headRefName')
  .filter((p) => !p.labels.some((l) => l.name === ROLLED_BACK))
  .sort((a, b) => b.mergedAt.localeCompare(a.mergedAt)).slice(0, 5)
  .map((p) => ({ number: p.number, title: taskOf({ issue: p.headRefName.split('-').pop() }).title || p.title }));

const undoMany = (list) => list.map((p, i) => [i === 0 ? 'Откатить последнее' : `Откатить последние ${i + 1}`, `undo:${p.number}:${list[0].number}`]);
export function undoList(head = '') {
  const list = autoMerged();
  if (!list.length) return { note: [head, 'Автоматических изменений, которые можно откатить, нет.'].filter(Boolean).join('\n\n') };
  return { note: [head, `Последние изменения из авторежима:\n${list.map((p, i) => `${i + 1}. ${p.title} · PR #${p.number}`).join('\n')}`].filter(Boolean).join('\n\n'),
    buttons: [...undoMany(list).map((button) => [button]), [['Ничего не откатывать', 'undo:0']]] };
}
// From PR `oldest` up to PR `newest`, as they stood in the pressed list; empty when the list has changed.
export function undoRange(oldest, newest) {
  const list = autoMerged();
  const from = list.findIndex((p) => p.number === Number(newest));
  const to = list.findIndex((p) => p.number === Number(oldest));
  return from < 0 || to < from ? [] : list.slice(from, to + 1);
}

export function autoCard() {
  const on = autoOn();
  return { note: on ? '🤖 Сейчас авторежим: каждый день после 10:00 беру одно предложение, делаю, проверяю и вливаю сам. Доработки и повторы — до пяти, сомнительное присылаю тебе; оно не мешает следующим.'
    : '✋ Сейчас ручной режим: берёшь предложения и вливаешь PR ты.\n\nВ авторежиме я каждый день сам делаю и вливаю одно улучшение. Большие задачи, проблемы QA и всё, что связано с письмами, входом и сетью, по-прежнему решаешь ты.',
    buttons: [[on ? ['✋ Вернуть ручной', 'auto:0'] : ['🤖 Включить авто', 'auto:1']], [['↩ Откатить изменения', 'auto:2']]] };
}
export function setAuto(on) {
  save({ on });
  if (on) return { note: '🤖 Авторежим включён: одно улучшение в день, после 10:00.', buttons: [['✋ Вернуть ручной', 'auto:0']] };
  // A task the auto mode has only queued goes back to the proposals; a started one ends with a PR that waits for the owner.
  const back = tasks().filter((n) => isAuto(n));
  for (const n of back) {
    gh('issue', 'edit', String(n), '--repo', repo, '--remove-label', 'accepted', '--remove-label', LABEL);
    dequeue(n);
  }
  return undoList(`✋ Ручной режим: сам больше ничего не беру и не вливаю. Начатое закончу и пришлю PR на решение.${back.length ? ` Из очереди вернул в предложения: #${back.join(', #')}.` : ''}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await tick();
