// What the factory is doing now and what waits for the owner, from GitHub alone: running runs (their run-name tells the
// task), open proposals, plans to approve, briefs with questions and PRs to merge. Used by the pinned status message,
// /status and /list.
import { repo, ghJson, card, shorten, parseRu, BRIEF_MARK, readState, amsterdamTime } from './telegram.mjs';
import { listOutside, skippedOutside } from './factory-outside.mjs';
import { needsPlan } from './factory-queue.mjs';

// The pinned status is found by this footer line; its first line is the short summary that the pin preview shows.
export const STATUS_MARK = '🏭 Статус фабрики';
export const LEGACY_TITLE = '🏭 Фабрика';
const clock = (date) => new Date(date).toLocaleTimeString('ru-RU', { timeZone: 'Europe/Amsterdam', hour: '2-digit', minute: '2-digit' });
const minutes = (from) => Math.max(0, Math.round((Date.now() - new Date(from)) / 60000));
const ruTitle = (issue) => parseRu(issue.body).title || issue.title;

// What each factory run is, from its run-name: an icon, a Russian name and the issue or PR it works on.
const runLabel = (run) => {
  const t = run.display_title || run.name;
  const rules = [
    [/^Implement proposal #(\d+)/, (n) => ({ icon: '🔨', kind: 'Реализация', issue: n })],
    [/^Plan for proposal #(\d+)/, (n) => ({ icon: '📝', kind: 'План', issue: n })],
    [/^Rework PR #(\d+)/, (n) => ({ icon: '🔧', kind: 'Доработка', pr: n })],
    [/^Merge PR #(\d+)/, (n) => ({ icon: '🔀', kind: 'Слияние', pr: n })],
    [/^Resolve PR #(\d+)/, (n) => ({ icon: '🧩', kind: 'Разбор конфликта', pr: n })],
    [/^QA PR #(\d+)/, (n) => ({ icon: '🧪', kind: 'QA в браузере', pr: n })],
    [/^Review outside PR #(\d+)/, (n) => ({ icon: '🛂', kind: 'Проверка чужого PR', outside: n })],
    [/^Take outside PR #(\d+)/, (n) => ({ icon: '🛂', kind: 'Перенос чужого PR в фабрику', outside: n })],
    [/^Roll back PR/, () => ({ icon: '↩', kind: 'Откат изменений' })],
    [/^New brief/, () => ({ icon: '🧭', kind: 'Бриф: PM изучает новую задачу' })],
    [/^Brief #(\d+)/, (n) => ({ icon: '🧭', kind: `Бриф #${n}: PM продолжает` })],
    [/^Docs/, () => ({ icon: '📚', kind: 'Docs обновляет документы' })],
    [/^PM proposals with a UI review/, () => ({ icon: '🔍', kind: 'PM обходит интерфейс и готовит предложения' })],
    [/^PM proposals/, () => ({ icon: '💡', kind: 'PM готовит предложения' })],
  ];
  for (const [re, fn] of rules) { const m = t.match(re); if (m) return fn(m[1]); }
  // A run-name replaces run.name in the API, so workflows without a matching rule are told apart by their file.
  return { 'pm-daily.yml': { icon: '💡', kind: 'PM готовит предложения' }, 'qa-weekly.yml': { icon: '🔎', kind: 'Аудит кода' },
    'factory-cleanup.yml': { icon: '🧹', kind: 'Уборка кода' } }[String(run.path || '').split('/').pop()] || null;
};

export function collect() {
  const runs = ['in_progress', 'queued'].flatMap((status) =>
    ghJson('api', `repos/${repo}/actions/runs?status=${status}&per_page=30`).workflow_runs);
  const running = runs.map((r) => ({ ...runLabel(r), min: minutes(r.run_started_at || r.created_at), queued: r.status === 'queued' }))
    .filter((r) => r.kind);
  const issues = ghJson('issue', 'list', '--repo', repo, '--state', 'open', '--author', 'github-actions[bot]', '--limit', '50',
    '--json', 'number,title,body,labels,comments');
  const label = (i, name) => i.labels.some((l) => l.name === name);
  const proposals = issues.filter((i) => label(i, 'feature-proposal') && !label(i, 'accepted') && !label(i, 'deferred'));
  const deferred = issues.filter((i) => label(i, 'feature-proposal') && !label(i, 'accepted') && label(i, 'deferred'));
  const plans = issues.filter((i) => label(i, 'accepted') && !label(i, 'plan-approved')
    && i.comments.some((c) => c.author.login === 'github-actions' && c.body.startsWith('## Implementation plan')));
  const briefs = issues.filter((i) => label(i, 'brief'));
  const prs = ghJson('pr', 'list', '--repo', repo, '--state', 'open', '--limit', '30', '--json', 'number,title,author,headRefName,labels,comments')
    // A fork can have a branch with such a name too.
    .filter((p) => p.author?.is_bot && /^factory\/issue-\d+$/.test(p.headRefName));
  const issueOf = (pr) => pr.headRefName.split('-').pop();
  // A PR waits for the owner once nothing runs on it. An implementation run opens the PR and then checks it in the browser,
  // and its name has only the issue.
  const busy = (pr) => running.some((r) => r.pr === String(pr.number) || r.issue === issueOf(pr));
  const titleOf = (pr) => { const i = issues.find((x) => String(x.number) === issueOf(pr)); return i ? ruTitle(i) : pr.title; };
  // The pause on a Claude usage limit (factory-pause.mjs), if it lasts.
  let pause = null;
  let limits = null;
  let tasks = [];
  let skipped = [];
  let auto = false;
  let waits = [];
  try {
    const { state } = readState();
    tasks = state.tasks || [];
    limits = state.limits || null;
    auto = Boolean(state.auto?.on);
    // They wait for the owner but do not hold the queue in the auto mode.
    waits = auto ? state.auto.waits || [] : [];
    skipped = skippedOutside(state);
    if (state.pause && new Date(state.pause.until) > new Date()) pause = { until: state.pause.until, queued: (state.queue || []).length };
  } catch (error) { console.log(`::warning::Pause: ${error.message}`); }
  // Other people's PRs that wait for a review or a decision.
  let outside = [];
  try {
    outside = listOutside(issues).filter((p) => !p.isDraft && !skipped.includes(p.number) && !running.some((r) => r.outside === String(p.number)));
  } catch (error) { console.log(`::warning::Outside PRs: ${String(error.message).split('\n')[0]}`); }
  // The task each run works on, by its Russian title.
  for (const r of running) {
    const pr = r.pr && prs.find((p) => String(p.number) === r.pr);
    const issue = issues.find((i) => String(i.number) === (r.issue || (pr && issueOf(pr))));
    r.title = issue ? ruTitle(issue) : pr?.title;
    r.ref = r.pr ? `PR #${r.pr}` : r.outside ? `#${r.outside}` : r.issue ? `#${r.issue}` : '';
  }
  // The task queue (factory-queue.mjs) and what holds it.
  const holding = prs.filter((p) => !waits.includes(p.number));
  const current = running.find((r) => r.kind === 'Реализация') || running.find((r) => r.kind === 'План');
  return { pause, limits, auto,
    running,
    outside,
    queue: tasks.map((n) => { const i = issues.find((x) => x.number === n); return { number: n, title: i ? ruTitle(i) : '', plan: Boolean(i && needsPlan(i)) }; }),
    queueWaits: pause ? 'ждёт сброса лимита' : current ? `идёт ${current.kind.toLowerCase()} #${current.issue}` : holding.length ? `ждёт решения по PR #${holding.map((p) => p.number).join(', #')}` : '',
    proposals: proposals.map((i) => ({ number: i.number, title: ruTitle(i), summary: parseRu(i.body).summary })),
    deferred: deferred.map((i) => ({ number: i.number, title: ruTitle(i), summary: parseRu(i.body).summary })),
    // A plan that waits to be written again is not offered for approval.
    plans: plans.filter((i) => !tasks.includes(i.number)).map((i) => ({ number: i.number, title: ruTitle(i) })),
    briefs: briefs.map((i) => ({ number: i.number, title: i.title.replace(/^Brief:\s*/, '') })),
    // Issues that have an open PR, running or not.
    open: prs.map(issueOf),
    prs: prs.filter((p) => !busy(p)).map((p) => ({ number: p.number, issue: issueOf(p), title: titleOf(p), preview: p.labels?.some((l) => l.name === 'preview'), ready: qaPassed(p) })),
  };
}

// The last browser check passed (or was not needed), the code review found no errors and no existing test was changed: such a PR may be merged from the status.
const qaPassed = (pr) => {
  const last = (pr.comments || []).filter((c) => c.author?.login === 'github-actions' && c.body.startsWith('## Browser QA:')).at(-1)?.body || '';
  return /^## Browser QA: (pass|skipped)/.test(last) && !last.includes('Existing tests changed') && !last.includes('"review":"problems"');
};

// Buttons of the status message, one per row: the shortest way to each decision. A PR with problems opens its card instead.
export function statusButtons(s) {
  const rows = [
    ...s.prs.slice(0, 3).map((p) => (p.ready ? [`🔀 Влить PR #${p.number}`, `merge:${p.number}`] : [`🔀 Решить по PR #${p.number}`, `cards:${p.number}`])),
    ...s.plans.slice(0, 3).map((p) => [`📝 Одобрить план #${p.number}`, `plan:${p.number}`]),
    ...s.outside.slice(0, 2).map((p) => [`🛂 Чужой PR #${p.number}`, `cards:${p.number}`]),
    ...(s.proposals.length ? [[`💡 Решить предложения: ${s.proposals.length}`, 'cards:0']] : []),
  ];
  return rows.length ? rows.map((button) => [button]) : null;
}

// What is left of the Claude subscription's windows as of the last agent run (factory-limits.mjs). A window whose reset
// has passed since then is full again.
const day = (date, options) => new Date(date).toLocaleDateString('ru-RU', { timeZone: 'Europe/Amsterdam', ...options });
export function limitWindows(limits, now = new Date()) {
  return [['five_hour', '5 часов'], ['seven_day', 'неделя']].filter(([key]) => limits?.[key]).map(([key, name]) => {
    const { used, resets } = limits[key];
    const reset = new Date(resets * 1000);
    if (reset <= now) return { left: 100, text: `${name} 100%` };
    const left = Math.min(100, Math.max(0, Math.round((1 - used) * 100)));
    return { left, text: `${name} ${left}% (до ${day(reset) === day(now) ? '' : `${day(reset, { weekday: 'short' })} `}${clock(reset)})` };
  });
}

const plural = (n, one, few, many) => `${n} ${n % 10 === 1 && n % 100 !== 11 ? one : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? few : many}`;
// Decisions first, then the work, then the limits; a section with nothing in it is left out.
export function statusCard(s, { at = new Date() } = {}) {
  const active = s.running.filter((r) => !r.queued);
  const queued = s.running.filter((r) => r.queued);
  // A run on a task goes by the task's title; the implementation is the usual one, so only its icon tells it.
  const line = (r) => [`${r.icon} ${r.title || r.kind}`, r.title && r.kind !== 'Реализация' && r.kind.replace(/^[А-Я]/, (c) => c.toLowerCase()), r.queued ? 'запускается' : `${r.min} мин`, r.ref].filter(Boolean).join(' · ');
  const decisions = [
    ...s.prs.map((p) => `🔀 ${p.title} — ${p.ready ? 'можно влить' : 'влить, доработать или отклонить'}${p.preview ? ' · 🖥 открыт на Mac' : ''} · PR #${p.number}`),
    ...s.plans.map((p) => `📝 ${p.title} — одобрить план · #${p.number}`),
    ...s.briefs.map((b) => `🧭 ${b.title} — ответить на вопросы PM · ${BRIEF_MARK}${b.number}`),
    ...s.outside.map((p) => `🛂 ${shorten(p.title, 100)} — ${p.review ? 'проверен, взять или отклонить' : 'проверить'} · чужой PR #${p.number}`),
  ];
  const windows = limitWindows(s.limits, at);
  // One line for the pin preview: what waits, what runs and for how long, and the tighter limit.
  const head = [
    s.pause ? `⏸ пауза до ${amsterdamTime(s.pause.until)}` : '',
    decisions.length ? `🙋 ${plural(decisions.length, 'решение', 'решения', 'решений')}` : '',
    s.proposals.length ? `💡 ${plural(s.proposals.length, 'идея', 'идеи', 'идей')}` : '',
    active.length === 1 ? `${active[0].icon} ${active[0].min} мин` : active.length ? `⚙️ ${active.length} в работе` : '',
    !active.length && queued.length ? '⏳ запускается' : '',
  ].filter(Boolean);
  return card({
    title: [...(head.length ? head : ['✅ Всё спокойно']), ...(windows.length ? [`🔋 ${Math.min(...windows.map((w) => w.left))}%`] : [])].join(' · '),
    sections: [
      { title: 'Реши', bare: true, lines: [...decisions, s.proposals.length ? `💡 Предложения: ${s.proposals.length}` : ''] },
      { title: 'В работе', bare: true, lines: [
        ...[...active, ...queued].map(line),
        // What holds the queue is said only when no run above shows it.
        s.queue.length ? `🕒 В очереди: ${s.queue.length}${!active.length && !queued.length && s.queueWaits ? ` · ${s.queueWaits}` : ''}` : '',
        s.pause ? `⏸ Лимит Claude: после ≈${amsterdamTime(s.pause.until)} само запустится отложенное (${s.pause.queued})` : '',
      ] },
    ],
    note: [windows.length ? `🔋 ${windows.map((w) => w.text).join(' · ')}` : '', `${STATUS_MARK} · ${clock(at)}${s.auto ? ' · 🤖 авторежим' : ''}`].filter(Boolean).join('\n'),
  });
}
