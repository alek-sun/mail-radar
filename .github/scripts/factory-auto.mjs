// The auto mode (/auto): once a day the best undecided proposal is taken into work without the owner, and its PR is merged
// by itself when every check is clean. Anything doubtful waits for the owner, as in the manual mode. The mode is kept in the
// factory state: `auto` { on, day — the day whose task is chosen, pm and pmAt — when the PM was asked, tried — the PR head
// already sent to merge }. The task and its PR carry the label `auto`; the rollback finds them by it.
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
const SENSITIVE_FILES = /^outputs\/mail-dashboard\/((gmail-|imap-|smtp-).*|PRIVACY\.md|TERMS\.md|owl-prompt\.txt|package\.json|mac\/.*)$/;
const SENSITIVE_CODE = /googleapis|oauth|(access|refresh|id)_?token|\btoken\.|client_?secret|password|\/send\b|\bsend(Mail|Message|Reply)|\/trash\b|\btrash\w*\(|batchDelete|batchModify|\bimap|\bsmtp|child_process|\bexec(File)?(Sync)?\(|\bspawn\(|\beval\(|https?:\/\/(?!127\.0\.0\.1|localhost|www\.w3\.org)/i;
const isText = (file) => /\.md$|\.test\.js$|^docs\/|^outputs\/mail-dashboard\/i18n\//.test(file);
// Why a factory PR must wait for the owner, in Russian; '' when it may be merged by itself.
export function holdReason(pr, qa, head) {
  if (!qa || qa.head !== head) return 'последняя версия не проверена QA';
  if (!qa.checks) return 'тесты не прошли';
  if (!['pass', 'skipped'].includes(qa.verdict)) return qa.verdict === 'issues' ? 'QA нашёл проблемы' : 'QA не смог проверить в браузере';
  if (qa.testsChanged) return 'изменены существующие тесты';
  const files = ghJson('api', `repos/${repo}/pulls/${pr}/files?per_page=100`);
  if (files.length >= 100) return 'слишком много файлов';
  for (const { filename, previous_filename: from, patch } of files) {
    for (const name of [filename, from].filter(Boolean)) {
      if (SENSITIVE_FILES.test(name)) return `изменён ${name.split('/').pop()}`;
      if (!/^(outputs\/mail-dashboard|docs)\/|^README\.md$/.test(name) || name.startsWith('docs/factory/')) return `изменён ${name}`;
    }
    if (isText(filename) || /\.(png|svg|jpe?g|woff2|m4a)$/.test(filename)) continue;
    // GitHub leaves the patch out when it is too large.
    if (!patch) return `не видно изменений в ${filename.split('/').pop()}`;
    if (patch.split('\n').some((line) => /^[+-](?!\s*\/\/)/.test(line) && SENSITIVE_CODE.test(line))) return `${filename.split('/').pop()}: код связан с письмами, входом или сетью`;
  }
  return '';
}

// Merges the task of the day once nothing runs on its PR and every check is clean. One try per version of the branch.
function mergeReady() {
  const mine = ghJson('issue', 'list', '--repo', repo, '--label', LABEL, '--state', 'open', '--json', 'number').map((i) => String(i.number));
  if (!mine.length) return;
  for (const { number, issue } of collect().prs) {
    if (!mine.includes(issue)) continue;
    const pr = ghJson('pr', 'view', String(number), '--repo', repo, '--json', 'comments,headRefOid');
    if (readState().state.auto?.tried === pr.headRefOid) continue;
    const hold = holdReason(number, lastQa(pr.comments), pr.headRefOid);
    if (hold) { console.log(`PR #${number} waits for the owner: ${hold}`); continue; }
    save({ tried: pr.headRefOid });
    try {
      makeLabel();
      gh('pr', 'edit', String(number), '--repo', repo, '--add-label', LABEL);
      gh('workflow', 'run', 'factory-merge.yml', '--repo', repo, '-f', `pr=${number}`, '-f', 'action=merge', '-f', 'auto=true');
    } catch (error) { save({ tried: undefined }); throw error; }
    console.log(`PR #${number}: merging by itself`);
  }
}

// The owner's own tasks first, then the small ones, then the older ones. L needs a plan, «partly» needs a decision.
const review = (issue) => issue.body.match(/Feasible: \*\*(\w+)\*\* · effort: \*\*([SML])\*\*/) || [];
export function candidates(issues) {
  const has = (i, name) => i.labels.some((l) => l.name === name);
  return issues.filter((i) => review(i)[1] === 'yes' && ['S', 'M'].includes(review(i)[2]))
    .sort((a, b) => has(b, 'from-owner') - has(a, 'from-owner') || review(b)[2].localeCompare(review(a)[2]) || a.number - b.number);
}

async function pickTask(now) {
  const { auto } = readState().state;
  const today = now.toLocaleDateString('en-CA', { timeZone: 'Europe/Amsterdam' });
  const hour = Number(now.toLocaleString('en-GB', { timeZone: 'Europe/Amsterdam', hour: '2-digit', hour12: false }));
  if (auto.day === today || hour < 10 || tasks().length || blocker()) return;
  const waiting = ghJson('issue', 'list', '--repo', repo, '--label', 'feature-proposal', '--state', 'open', '--author', 'github-actions[bot]', '--limit', '50', '--json', 'number,title,body,labels')
    .filter((i) => !i.labels.some((l) => ['accepted', 'deferred', 'rejected'].includes(l.name)));
  const task = candidates(waiting).find((i) => !missingBase(i));
  if (task) {
    save({ day: today });
    makeLabel();
    gh('issue', 'edit', String(task.number), '--repo', repo, '--add-label', 'accepted', '--add-label', LABEL);
    enqueue(task.number);
    const { title, root } = taskOf({ issue: task.number });
    await send(card({ title: `🤖 Улучшение дня: ${title || task.title}`, subtitle: `предложение #${task.number}`, text: parseRu(task.body).summary,
      note: 'Взял в работу сам. Если проверки чистые, волью; если нет, пришлю на решение.' }), null, { replyTo: root });
    return;
  }
  const pmRuns = () => ghJson('api', `repos/${repo}/actions/workflows/pm-daily.yml/runs?per_page=5`).workflow_runs.some((r) => r.status !== 'completed');
  // A run started a moment ago may not be in GitHub's list yet.
  if (pmRuns() || Date.now() - new Date(auto.pmAt || 0) < 3 * 60 * 1000) return;
  if (auto.pm !== today && waiting.length < 6) {
    gh('workflow', 'run', 'pm-daily.yml', '--repo', repo);
    save({ pm: today, pmAt: new Date().toISOString() });
    return;
  }
  save({ day: today });
  await send(card({ title: '🤖 Сегодня без улучшения', text: 'Подходящих предложений нет: остались большие или спорные, их решаешь ты.', note: 'Посмотреть — /list. Завтра попробую снова.' }));
}

export async function tick(now = new Date()) {
  if (!autoOn() || pausedUntil()) return;
  try { mergeReady(); } catch (error) { console.log(`::warning::Auto merge: ${String(error.message).split('\n')[0]}`); }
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
  return { note: on ? '🤖 Сейчас авторежим: каждый день после 10:00 беру одно предложение, делаю, проверяю и вливаю сам. Сомнительное присылаю тебе.'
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
