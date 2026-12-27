// The queue of accepted tasks: one implementation at a time. The next one starts from a fresh master only when no
// implementation runs and no factory PR is open, so each task sees the result of the previous one and PRs do not conflict.
// The order is kept in the factory state (`tasks`: issue numbers). Run by itself (each Telegram poll), it starts what can start.
import { pathToFileURL } from 'node:url';
import { repo, owner, tg, gh, ghJson, send, card, inlineKeyboard, hasTelegram, parseRu, taskOf, proposalButtons, readState, writeState, amsterdamTime } from './telegram.mjs';
import { pausedUntil } from './factory-pause.mjs';
import { reportGist } from './factory-gist.mjs';

export const queueButtons = (n) => [[['Сделать следующей', `qfirst:${n}`], ['Начать сейчас', `qnow:${n}`]], [['Убрать из очереди', `qdrop:${n}`]]];
export const tasks = () => readState().state.tasks || [];
const save = (change) => { const { state } = readState(); writeState({ ...state, ...change(state) }); };

export function enqueue(n, { first = false } = {}) {
  const issue = Number(n);
  save(({ tasks: list = [] }) => ({ tasks: first ? [issue, ...list.filter((x) => x !== issue)] : list.includes(issue) ? list : [...list, issue] }));
}
export function dequeue(n) {
  if (tasks().includes(Number(n))) save(({ tasks: list = [] }) => ({ tasks: list.filter((x) => x !== Number(n)) }));
}

// «#55 «Title»» of the first task in the queue, for the messages about a merge; empty when the queue is. Never throws.
export function nextTask() {
  try {
    const [n] = tasks();
    return n ? `#${n} «${taskOf({ issue: n }).title || ''}»` : '';
  } catch (error) {
    console.log(`::warning::Next task: ${String(error.message).split('\n')[0]}`);
    return '';
  }
}

// An L proposal gets a plan before any code; the effort comes from the QA review in the issue body.
export const needsPlan = (issue) => /effort: \*\*L\*\*/.test(issue.body || '') && !issue.labels.some((l) => l.name === 'plan-approved');

// The proposal this one builds on, while it is not merged: { number, accepted, dropped }.
export function missingBase(issue) {
  const { after } = parseRu(issue.body);
  if (!after) return null;
  const base = ghJson('issue', 'view', String(after), '--repo', repo, '--json', 'state,stateReason,labels');
  if (base.state === 'CLOSED' && base.stateReason === 'COMPLETED') return null;
  return { number: after, accepted: base.labels.some((l) => l.name === 'accepted'), dropped: base.state === 'CLOSED' };
}

// Why the next task cannot start now, in Russian; null when it can.
export function blocker() {
  const until = pausedUntil();
  if (until) return `сбросится лимит Claude (≈${amsterdamTime(until)})`;
  const runs = ghJson('api', `repos/${repo}/actions/workflows/factory-implement.yml/runs?per_page=20`).workflow_runs;
  const numberOf = (run) => run.display_title?.match(/#(\d+)/)?.[0] || '';
  const active = runs.find((r) => r.status !== 'completed');
  if (active) return `закончится реализация ${numberOf(active)} и решится её PR`;
  const pr = ghJson('pr', 'list', '--repo', repo, '--state', 'open', '--limit', '30', '--json', 'number,author,headRefName')
    .find((p) => p.author?.is_bot && /^factory\/issue-\d+$/.test(p.headRefName));
  if (pr) return `PR #${pr.number} будет влит или отклонён`;
  // A run that has just failed may still be re-run or put on pause by the next poll (factory-alerts.mjs).
  const failed = runs.find((r) => r.conclusion === 'failure' && Date.now() - new Date(r.updated_at) < 3 * 60 * 1000);
  if (failed) return `разберусь со сбоем реализации ${numberOf(failed)}`;
  // A run started a moment ago may not be in GitHub's list yet.
  const { started } = readState().state;
  if (started && Date.now() - new Date(started.at) < 2 * 60 * 1000 && !runs.some((r) => r.id === started.run)) return `закончится реализация #${started.issue} и решится её PR`;
  return null;
}

// What the task waits for and its place, for its messages; null when it can start now.
export function waitNote(n, base) {
  const place = tasks().indexOf(Number(n)) + 1;
  const wait = base ? `#${base.number} будет влит${base.accepted ? '' : ' (на нём тоже нажми «Сделать»)'}` : place === 1 ? blocker() : 'подойдёт её очередь';
  return wait && `🕒 В очереди, ${place}-я. Начну, когда ${wait}.`;
}

// Messages that show a task's place: `cards` in the factory state, each with the text before the note, so that a new
// note replaces the old one. They are refreshed when the order or the reason changes and when the task leaves the queue.
export const cardOf = (id) => (readState().state.cards || []).find((c) => c.id === id);
export const track = (entry) => save(({ cards = [] }) => ({ cards: [...cards.filter((c) => c.id !== entry.id), entry] }));
export const untrack = (id) => { if (cardOf(id)) save(({ cards = [] }) => ({ cards: cards.filter((c) => c.id !== id) })); };
export async function refreshCards() {
  const { cards = [], started } = readState().state;
  if (!cards.length || !hasTelegram()) return;
  const list = tasks();
  const notes = {};
  for (const n of new Set(cards.map((c) => c.task))) {
    try {
      const issue = ghJson('issue', 'view', String(n), '--repo', repo, '--json', 'labels,body');
      notes[n] = list.includes(n) ? waitNote(n, missingBase(issue)) || '🕒 В очереди, начну в течение минуты.'
        : started?.issue === n ? '▶ Очередь подошла: реализация запущена, пришлю PR.'
        : issue.labels.some((l) => l.name === 'accepted') ? '▶ Уже в работе.' : 'Больше не в очереди.';
    } catch (error) { console.log(`::warning::Note of #${n}: ${String(error.message).split('\n')[0]}`); }
  }
  for (const c of cards) {
    const note = notes[c.task];
    if (!note) continue;
    const waiting = list.includes(c.task);
    if (note !== c.note) {
      try {
        await tg('editMessageText', { chat_id: owner, message_id: c.id, text: `${c.text}\n\n⏳ ${amsterdamTime(new Date())} · ${note}`, disable_web_page_preview: true,
          ...(c.entities?.length ? { entities: c.entities } : {}), ...(waiting ? { reply_markup: inlineKeyboard(queueButtons(c.task)) } : {}) });
      } catch (error) {
        console.log(`::warning::Message ${c.id} of #${c.task}: ${error.message}`);
        // A deleted message is forgotten; after any other error the next poll tries again.
        if (/not found|can't be edited/.test(error.message)) untrack(c.id);
        if (!/not modified/.test(error.message)) continue;
      }
    }
    if (!waiting) untrack(c.id);
    else if (note !== c.note) track({ ...c, note });
  }
}

// Takes the task out of the queue and starts it; returns the run's URL.
export function start(n) {
  const url = gh('workflow', 'run', 'factory-implement.yml', '--repo', repo, '-f', `issue=${n}`).match(/https:\/\/\S+\/actions\/runs\/(\d+)/);
  save(({ tasks: list = [] }) => ({ tasks: list.filter((x) => x !== Number(n)), started: { issue: Number(n), run: Number(url?.[1]) || null, at: new Date().toISOString() } }));
  return url?.[0];
}

export async function advance() {
  const list = tasks();
  if (!list.length || pausedUntil()) return;
  let blocked;
  for (const n of list) {
    try {
      const issue = ghJson('issue', 'view', String(n), '--repo', repo, '--json', 'state,labels,body');
      if (issue.state !== 'OPEN' || !issue.labels.some((l) => l.name === 'accepted')) { dequeue(n); continue; }
      const base = missingBase(issue);
      if (base?.dropped) {
        gh('issue', 'edit', String(n), '--repo', repo, '--remove-label', 'accepted');
        dequeue(n);
        const task = taskOf({ issue: n });
        await send(card({ title: `Убрано из очереди: ${task.title}`, subtitle: `предложение #${n}`, text: `Задача опирается на #${base.number}, а та закрыта без реализации.` }), proposalButtons(n), { replyTo: task.root });
        continue;
      }
      if (base) continue;
      // A plan only reads the code, so it does not wait for its turn; the task comes back to the queue once it is approved.
      if (needsPlan(issue)) {
        gh('workflow', 'run', 'factory-plan.yml', '--repo', repo, '-f', `issue=${n}`);
        dequeue(n);
        continue;
      }
      if (blocked === undefined) blocked = blocker();
      if (blocked) { console.log(`#${n} waits: ${blocked}`); continue; }
      console.log(`#${n} started: ${start(n)}`);
      blocked = 'started';
    } catch (error) { console.log(`::warning::Queue #${n}: ${String(error.message).split('\n')[0]}`); }
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  await advance();
  await refreshCards();
  try { await reportGist(); } catch (error) { console.log(`::warning::Gist: ${error.message}`); }
}
