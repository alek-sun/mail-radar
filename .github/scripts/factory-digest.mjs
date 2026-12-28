// The morning note: once a day after 9:00 Amsterdam the poll sends what happened in the last 24 hours, what waits for
// the owner and what the agents used; nothing is sent when nothing happened and nothing waits. The day it was sent is kept in the factory state, so it goes out once.
import { repo, ghJson, send, card, shorten, readState, writeState, amsterdamTime, usageSince, usageTotal, dollars, taskOf } from './telegram.mjs';
import { collect } from './factory-status.mjs';

const now = new Date();
const today = now.toLocaleDateString('en-CA', { timeZone: 'Europe/Amsterdam' });
const hour = Number(now.toLocaleString('en-GB', { timeZone: 'Europe/Amsterdam', hour: '2-digit', hour12: false }));
const { state } = readState();
const dry = process.env.DRY_RUN === '1';
// After a failed try the next one waits half an hour, so a Telegram outage does not make every poll rebuild the note.
if (!dry && (hour < 9 || state.digest === today || Date.now() - new Date(state.digestTry || 0) < 30 * 60 * 1000)) process.exit(0);
if (!dry) writeState({ ...state, digestTry: now.toISOString() });

const since = new Date(now - 864e5);
const day = since.toISOString().slice(0, 19) + 'Z';
const merged = ghJson('pr', 'list', '--repo', repo, '--state', 'merged', '--search', `merged:>=${day}`, '--json', 'number,title', '--limit', '20');
const proposals = ghJson('issue', 'list', '--repo', repo, '--label', 'feature-proposal', '--state', 'all', '--search', `created:>=${day}`, '--json', 'number', '--limit', '50');
const s = collect();
const waiting = [
  ...s.prs.map((p) => `PR #${p.number} «${p.title}» — Влить или Отклонить`),
  ...s.plans.map((p) => `План #${p.number} — Одобрить план`),
  ...s.briefs.map((b) => `Бриф #${b.number} — ответ на вопросы PM`),
  ...s.outside.map((p) => `Чужой PR #${p.number} «${shorten(p.title, 80)}» — ${p.review ? 'Взять или Отклонить' : 'Проверить'}`),
  // Every undecided proposal, whatever day it came: one short line each.
  ...s.proposals.map((p) => `💡 #${p.number} ${shorten(p.title, 80)}`),
];
const quiet = !merged.length && !proposals.length && !waiting.length;
const spent = quiet ? 0 : usageTotal(usageSince(since));
if (!quiet) await send(card({
  title: '☀️ Фабрика: утро',
  subtitle: s.pause ? `⏸ пауза по лимиту Claude до ≈${amsterdamTime(s.pause.until)}` : 'за последние сутки',
  sections: [
    { title: 'Сделано', lines: [
      // The factory's PRs by the Russian title of their proposal, others by their own title.
      ...merged.map((p) => `✔ ${(taskOf({ pr: p.number }).title || p.title.replace(/^Mail Radar:\s*/, '')).slice(0, 100)} · PR #${p.number}`),
      ...(proposals.length ? [`💡 новых предложений: ${proposals.length}`] : []),
    ].concat(merged.length || proposals.length ? [] : ['ничего нового']) },
    { title: `Ждёт тебя${waiting.length ? `: ${waiting.length}` : ''}`, lines: waiting.length ? waiting : ['ничего'] },
    ...(s.queue.length ? [{ title: `Очередь задач: ${s.queue.length}${s.queueWaits ? ` · ${s.queueWaits}` : ''}`, lines: s.queue.map((q) => `#${q.number} ${shorten(q.title, 80)}`), numbered: true }] : []),
  ],
  note: [
    s.proposals.length ? 'Решить по предложениям — /list.' : '',
    // Deferred proposals are not listed, only counted.
    s.deferred.length ? `⏸ Отложено: ${s.deferred.length}` : '',
    spent ? `💰 Расход агентов: ≈${dollars(spent)}` : '',
  ].filter(Boolean).join('\n'),
}), null, { silent: false });
if (!dry) writeState({ ...readState().state, digest: today });
