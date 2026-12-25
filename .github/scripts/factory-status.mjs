// What the factory is doing now and what waits for the owner, from GitHub alone: running runs (their run-name tells the
// task), open proposals, plans to approve, briefs with questions and PRs to merge. Used by the pinned status message,
// /status and /list.
import { repo, ghJson, card, parseRu, BRIEF_MARK, readState, amsterdamTime } from './telegram.mjs';

export const STATUS_TITLE = '🏭 Фабрика';
const clock = (date) => new Date(date).toLocaleTimeString('ru-RU', { timeZone: 'Europe/Amsterdam', hour: '2-digit', minute: '2-digit' });
const minutes = (from) => Math.max(0, Math.round((Date.now() - new Date(from)) / 60000));
const ruTitle = (issue) => parseRu(issue.body).title || issue.title;

// Russian names for the run-name of each factory workflow.
const runLabel = (run) => {
  const t = run.display_title || run.name;
  const rules = [
    [/^Implement proposal #(\d+)/, (n) => `реализация, предложение #${n}`],
    [/^Plan for proposal #(\d+)/, (n) => `план, предложение #${n}`],
    [/^Rework PR #(\d+)/, (n) => `доработка, PR #${n}`],
    [/^Merge PR #(\d+)/, (n) => `слияние, PR #${n}`],
    [/^Resolve PR #(\d+)/, (n) => `разбор конфликта, PR #${n}`],
    [/^QA PR #(\d+)/, (n) => `QA в браузере, PR #${n}`],
    [/^New brief/, () => 'бриф: PM изучает новую задачу'],
    [/^Brief #(\d+)/, (n) => `бриф #${n}: PM продолжает`],
    [/^Docs/, () => 'Docs обновляет документы'],
    [/^PM proposals with a UI review/, () => 'PM проходит по интерфейсу и готовит предложения'],
    [/^PM proposals/, () => 'PM готовит предложения'],
  ];
  for (const [re, fn] of rules) { const m = t.match(re); if (m) return fn(m[1]); }
  // A run-name replaces run.name in the API, so workflows without a matching rule are told apart by their file.
  return { 'pm-daily.yml': 'PM готовит предложения', 'qa-weekly.yml': 'аудит кода', 'factory-cleanup.yml': 'уборка кода' }[String(run.path || '').split('/').pop()] || null;
};

export function collect() {
  const runs = ['in_progress', 'queued'].flatMap((status) =>
    ghJson('api', `repos/${repo}/actions/runs?status=${status}&per_page=30`).workflow_runs);
  const running = runs.map((r) => ({ label: runLabel(r), min: minutes(r.run_started_at || r.created_at), queued: r.status === 'queued' }))
    .filter((r) => r.label);
  const issues = ghJson('issue', 'list', '--repo', repo, '--state', 'open', '--author', 'github-actions[bot]', '--limit', '50',
    '--json', 'number,title,body,labels,comments');
  const label = (i, name) => i.labels.some((l) => l.name === name);
  const proposals = issues.filter((i) => label(i, 'feature-proposal') && !label(i, 'accepted') && !label(i, 'deferred'));
  const deferred = issues.filter((i) => label(i, 'feature-proposal') && !label(i, 'accepted') && label(i, 'deferred'));
  const plans = issues.filter((i) => label(i, 'accepted') && !label(i, 'plan-approved')
    && i.comments.some((c) => c.author.login === 'github-actions' && c.body.startsWith('## Implementation plan')));
  const briefs = issues.filter((i) => label(i, 'brief'));
  const prs = ghJson('pr', 'list', '--repo', repo, '--state', 'open', '--limit', '30', '--json', 'number,title,headRefName,labels')
    .filter((p) => /^factory\/issue-\d+$/.test(p.headRefName));
  // A PR waits for the owner once nothing runs on it.
  const busy = new Set(running.map((r) => r.label.match(/PR #(\d+)/)?.[1]).filter(Boolean));
  const issueOf = (pr) => pr.headRefName.split('-').pop();
  const titleOf = (pr) => { const i = issues.find((x) => String(x.number) === issueOf(pr)); return i ? ruTitle(i) : pr.title; };
  // The pause on a Claude usage limit (factory-pause.mjs), if it lasts.
  let pause = null;
  try {
    const { state } = readState();
    if (state.pause && new Date(state.pause.until) > new Date()) pause = { until: state.pause.until, queued: (state.queue || []).length };
  } catch (error) { console.log(`::warning::Pause: ${error.message}`); }
  return { pause,
    running,
    proposals: proposals.map((i) => ({ number: i.number, title: ruTitle(i) })),
    deferred: deferred.map((i) => ({ number: i.number, title: ruTitle(i) })),
    plans: plans.map((i) => ({ number: i.number, title: ruTitle(i) })),
    briefs: briefs.map((i) => ({ number: i.number, title: i.title.replace(/^Brief:\s*/, '') })),
    prs: prs.filter((p) => !busy.has(String(p.number))).map((p) => ({ number: p.number, issue: issueOf(p), title: titleOf(p), preview: p.labels?.some((l) => l.name === 'preview') })),
  };
}

export function statusCard(s, { at = new Date() } = {}) {
  const waiting = [
    ...s.prs.map((p) => `PR #${p.number} «${p.title}» — Влить или Отклонить${p.preview ? ' · 🖥 открыт на Mac' : ''}`),
    ...s.plans.map((p) => `План #${p.number} «${p.title}» — Одобрить план`),
    ...s.briefs.map((b) => `${BRIEF_MARK}${b.number} «${b.title}» — ответ на вопросы PM`),
    ...(s.proposals.length ? [`Предложения: ${s.proposals.length} — Сделать, Отложить или Отклонить (/list)`] : []),
  ];
  return card({
    title: STATUS_TITLE,
    subtitle: `обновлено ${clock(at)} · кнопки обрабатываются в течение минуты`,
    sections: [
      ...(s.pause ? [{ title: `⏸ Лимит Claude: пауза до ≈${amsterdamTime(s.pause.until)}`, lines: [`отложено: ${s.pause.queued} — запустится само после сброса`] }] : []),
      { title: `Идёт сейчас${s.running.length ? `: ${s.running.length}` : ''}`, lines: s.running.length ? s.running.map((r) => `${r.label} — ${r.queued ? 'в очереди' : `${r.min} мин`}`) : ['ничего'] },
      { title: `Ждёт тебя${waiting.length ? `: ${waiting.length}` : ''}`, lines: waiting.length ? waiting : ['ничего'] },
      { title: '', lines: s.deferred.length ? [`⏸ Отложено: ${s.deferred.length} (/list)`] : [] },
    ],
  });
}
