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
    [/^Implement proposal #(\d+)/, (n) => ({ icon: '🔨', kind: 'Реализация', short: `Реализация #${n}`, issue: n })],
    [/^Plan for proposal #(\d+)/, (n) => ({ icon: '📝', kind: 'План', short: `План #${n}`, issue: n })],
    [/^Rework PR #(\d+)/, (n) => ({ icon: '🔧', kind: 'Доработка', short: `Доработка PR #${n}`, pr: n })],
    [/^Merge PR #(\d+)/, (n) => ({ icon: '🔀', kind: 'Слияние', short: `Слияние PR #${n}`, pr: n })],
    [/^Resolve PR #(\d+)/, (n) => ({ icon: '🧩', kind: 'Разбор конфликта', short: `Конфликт PR #${n}`, pr: n })],
    [/^QA PR #(\d+)/, (n) => ({ icon: '🧪', kind: 'QA в браузере', short: `QA PR #${n}`, pr: n })],
    [/^Review outside PR #(\d+)/, (n) => ({ icon: '🛂', kind: 'Проверка чужого', short: `Чужой PR #${n}`, outside: n })],
    [/^Take outside PR #(\d+)/, (n) => ({ icon: '🛂', kind: 'Перенос в фабрику чужого', short: `Чужой PR #${n}`, outside: n })],
    [/^New brief/, () => ({ icon: '🧭', kind: 'Бриф: PM изучает новую задачу', short: 'Бриф' })],
    [/^Brief #(\d+)/, (n) => ({ icon: '🧭', kind: `Бриф #${n}: PM продолжает`, short: `Бриф #${n}` })],
    [/^Docs/, () => ({ icon: '📚', kind: 'Docs обновляет документы', short: 'Docs' })],
    [/^PM proposals with a UI review/, () => ({ icon: '🔍', kind: 'PM обходит интерфейс и готовит предложения', short: 'PM: обход интерфейса' })],
    [/^PM proposals/, () => ({ icon: '💡', kind: 'PM готовит предложения', short: 'PM' })],
  ];
  for (const [re, fn] of rules) { const m = t.match(re); if (m) return fn(m[1]); }
  // A run-name replaces run.name in the API, so workflows without a matching rule are told apart by their file.
  return { 'pm-daily.yml': { icon: '💡', kind: 'PM готовит предложения', short: 'PM' }, 'qa-weekly.yml': { icon: '🔎', kind: 'Аудит кода', short: 'Аудит' },
    'factory-cleanup.yml': { icon: '🧹', kind: 'Уборка кода', short: 'Уборка' } }[String(run.path || '').split('/').pop()] || null;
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
  try {
    const { state } = readState();
    tasks = state.tasks || [];
    limits = state.limits || null;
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
    r.ref = r.pr || r.outside ? `PR #${r.pr || r.outside}` : r.issue ? `#${r.issue}` : '';
  }
  // The task queue (factory-queue.mjs) and what holds it.
  const current = running.find((r) => r.kind === 'Реализация') || running.find((r) => r.kind === 'План');
  return { pause, limits,
    running,
    outside,
    queue: tasks.map((n) => { const i = issues.find((x) => x.number === n); return { number: n, title: i ? ruTitle(i) : '', plan: Boolean(i && needsPlan(i)) }; }),
    queueWaits: pause ? 'ждёт сброса лимита' : current ? `идёт ${current.kind.toLowerCase()} #${current.issue}` : prs.length ? `ждёт решения по PR #${prs.map((p) => p.number).join(', #')}` : '',
    proposals: proposals.map((i) => ({ number: i.number, title: ruTitle(i), summary: parseRu(i.body).summary })),
    deferred: deferred.map((i) => ({ number: i.number, title: ruTitle(i), summary: parseRu(i.body).summary })),
    // A plan that waits to be written again is not offered for approval.
    plans: plans.filter((i) => !tasks.includes(i.number)).map((i) => ({ number: i.number, title: ruTitle(i) })),
    briefs: briefs.map((i) => ({ number: i.number, title: i.title.replace(/^Brief:\s*/, '') })),
    prs: prs.filter((p) => !busy(p)).map((p) => ({ number: p.number, issue: issueOf(p), title: titleOf(p), preview: p.labels?.some((l) => l.name === 'preview'), ready: qaPassed(p) })),
  };
}

// The last browser check passed (or was not needed) and no existing test was changed: such a PR may be merged from the status.
const qaPassed = (pr) => {
  const last = (pr.comments || []).filter((c) => c.author?.login === 'github-actions' && c.body.startsWith('## Browser QA:')).at(-1)?.body || '';
  return /^## Browser QA: (pass|skipped)/.test(last) && !last.includes('Existing tests changed');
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
const when = (date, now, options) => (day(date) === day(now) ? `в ${clock(date)}` : `${day(date, options)} в ${clock(date)}`);
export function limitWindows(limits, now = new Date()) {
  return [['five_hour', '5 часов'], ['seven_day', 'неделя']].filter(([key]) => limits?.[key]).map(([key, name]) => {
    const { used, resets } = limits[key];
    const reset = new Date(resets * 1000);
    const passed = reset <= now;
    const left = passed ? 100 : Math.min(100, Math.max(0, Math.round((1 - used) * 100)));
    // A nearly empty window still shows one square, a used one is never drawn full.
    const full = left === 100 ? 10 : left === 0 ? 0 : Math.min(9, Math.max(1, Math.round(left / 10)));
    const bar = (left > 50 ? '🟩' : left > 20 ? '🟨' : '🟥').repeat(full) + '⬜'.repeat(10 - full);
    return { left, text: `${bar} ${left}%\n      ${name} · ${passed ? 'сбросился' : 'сброс'} ${when(reset, now, { weekday: 'short' })}` };
  });
}

// The task's title goes on its own indented line under the run or item.
const under = (title) => (title ? `\n      ${title}` : '');
export function statusCard(s, { at = new Date() } = {}) {
  const line = (r) => `${[`${r.icon} ${r.kind}${r.ref ? ` ${r.ref}` : ''}`, r.queued ? '' : `${r.min} мин`].filter(Boolean).join(' · ')}${under(r.title)}`;
  const active = s.running.filter((r) => !r.queued);
  const queued = s.running.filter((r) => r.queued);
  const shown = s.proposals.slice(0, 3);
  const total = s.prs.length + s.plans.length + s.briefs.length + s.outside.length + s.proposals.length;
  const waiting = [
    ...s.prs.map((p) => `🔀 PR #${p.number} · ${p.ready ? 'проверки пройдены, можно влить' : 'влить, доработать или отклонить'}${p.preview ? ' · 🖥 открыт на Mac' : ''}${under(p.title)}`),
    ...s.plans.map((p) => `📝 План #${p.number} · одобрить${under(p.title)}`),
    ...s.briefs.map((b) => `🧭 ${BRIEF_MARK}${b.number} · ответить на вопросы PM${under(b.title)}`),
    ...s.outside.map((p) => `🛂 Чужой PR #${p.number} · ${p.review ? 'проверен, взять или отклонить' : 'проверить'}${under(shorten(p.title, 100))}`),
    ...shown.map((p) => `💡 Предложение #${p.number}${under(p.title)}`),
    ...(s.proposals.length > shown.length ? [`💡 и ещё ${s.proposals.length - shown.length}`] : []),
  ];
  const windows = limitWindows(s.limits, at);
  // One line for the pin preview: what runs (by name when it is one), how long, how much waits and the tighter limit.
  const head = [
    s.pause ? `⏸ пауза до ${amsterdamTime(s.pause.until)}` : '',
    active.length === 1 ? `${active[0].icon} ${active[0].short || active[0].kind} ${active[0].min} мин`
      : active.length === 2 ? active.map((r) => `${r.icon} ${r.short || r.kind}`).join(' + ')
      : active.length ? `⚙️ ${active.length} в работе ${active.map((r) => r.icon).join('')}` : '',
    queued.length ? `⏳ запускается: ${queued.length}` : '',
    s.queue.length ? `🕒 задач в очереди: ${s.queue.length}` : '',
    total ? `🙋 ждут тебя: ${total}` : '',
  ].filter(Boolean);
  return card({
    title: [...(head.length ? head : ['✅ Всё спокойно']), ...(windows.length ? [`🔋 ${Math.min(...windows.map((w) => w.left))}%`] : [])].join('  ·  '),
    sections: [
      ...(s.pause ? [{ title: `⏸ Лимит Claude: пауза до ≈${amsterdamTime(s.pause.until)}`, lines: [`в очереди: ${s.pause.queued} — запустится само после сброса`] }] : []),
      { title: `⚙️ В работе${active.length ? ` — ${active.length}` : ''}`, lines: active.length ? active.map(line) : ['ничего не идёт'] },
      ...(queued.length ? [{ title: `⏳ Запускается — ${queued.length}`, lines: queued.map(line) }] : []),
      ...(s.queue.length ? [{ title: `🕒 Очередь задач — ${s.queue.length}${s.queueWaits ? ` · ${s.queueWaits}` : ''}`, lines: s.queue.map((q) => `#${q.number} ${q.title}${q.plan ? ' · сначала план' : ''}`), numbered: true }] : []),
      { title: `🙋 Ждёт тебя${total ? ` — ${total}` : ''}`,
        lines: waiting.length ? waiting : ['ничего'] },
      ...(windows.length ? [{ title: `🔋 Остаток лимита Claude`, lines: windows.map((w) => w.text), bare: true }] : []),
    ],
    note: [
      windows.length ? `Лимит — по последнему запуску агента ${when(s.limits.at, at, { day: 'numeric', month: 'short' })}.` : '',
      s.proposals.length ? 'Предложения — кнопкой ниже или в /list.' : '',
      s.queue.length ? 'Следующая задача начнётся, когда готов план предыдущей или её PR влит либо отклонён; порядок — в /list.' : '',
      s.deferred.length ? `⏸ Отложено: ${s.deferred.length} — тоже в /list.` : '',
      'Кнопки срабатывают за несколько секунд, изредка — до полуминуты.',
      `${STATUS_MARK} · обновлено ${clock(at)}`,
    ].filter(Boolean).join('\n'),
  });
}
