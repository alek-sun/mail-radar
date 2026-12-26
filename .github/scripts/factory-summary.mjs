// Weekly factory summary for Telegram: proposals, decisions, QA verdicts, time from «Сделать» to merge, rework rounds.
// No model: everything comes from GitHub. Usage: node factory-summary.mjs [days, default 7]
import { repo, send, ghJson, rejectReasons, card, usageSince, usageLines } from './telegram.mjs';

const days = Number(process.argv[2]) || 7;
const since = new Date(Date.now() - days * 864e5);
const inWeek = (time) => time && new Date(time) >= since;
const day = since.toISOString().slice(0, 10);

const timeline = (n) => ghJson('api', '--paginate', '--slurp', `repos/${repo}/issues/${n}/timeline`).flat();
const labelTime = (events, label) => events.find((e) => e.event === 'labeled' && e.label?.name === label)?.created_at;

const proposals = ghJson('issue', 'list', '--repo', repo, '--label', 'feature-proposal', '--state', 'all', '--limit', '200',
  '--search', `updated:>=${day}`, '--json', 'number,createdAt,labels,state,closedAt,stateReason');
const created = proposals.filter((p) => inWeek(p.createdAt)).length;
let accepted = 0;
const rejected = {};
const acceptedAt = {};
for (const p of proposals) {
  const events = timeline(p.number);
  const acc = labelTime(events, 'accepted');
  if (acc) acceptedAt[p.number] = acc;
  if (inWeek(acc)) accepted++;
  if (inWeek(labelTime(events, 'rejected'))) {
    const reason = p.labels.map((l) => l.name).find((name) => name.startsWith('rejected:'))?.slice('rejected:'.length);
    const key = rejectReasons[reason] || 'без причины';
    rejected[key] = (rejected[key] || 0) + 1;
  }
}

const prs = ghJson('pr', 'list', '--repo', repo, '--state', 'all', '--limit', '100', '--search', `updated:>=${day}`,
  '--json', 'number,headRefName,state,mergedAt,closedAt')
  .filter((pr) => pr.headRefName.startsWith('factory/'))
  // Comments and commits are read one PR at a time: in the list query they exceed GitHub's node limit.
  .map((pr) => ({ ...pr, ...ghJson('pr', 'view', String(pr.number), '--repo', repo, '--json', 'comments,commits') }));
const verdicts = {};
const hours = [];
const rounds = [];
let merged = 0;
let closed = 0;
for (const pr of prs) {
  for (const c of pr.comments) {
    const verdict = inWeek(c.createdAt) && c.body.match(/^## Browser QA: (\w+)/)?.[1];
    if (verdict) verdicts[verdict] = (verdicts[verdict] || 0) + 1;
  }
  if (inWeek(pr.mergedAt)) {
    merged++;
    const issue = pr.headRefName.match(/^factory\/issue-(\d+)$/)?.[1];
    if (issue && acceptedAt[issue]) hours.push((new Date(pr.mergedAt) - new Date(acceptedAt[issue])) / 36e5);
    // A merged PR holds one commit with the messages of all rounds.
    rounds.push(Math.max(0, ...pr.commits.flatMap((c) => [...`${c.messageBody}`.matchAll(/^Factory-rework: (\d+)/gm)].map((m) => Number(m[1])))));
  } else if (pr.state === 'CLOSED' && inWeek(pr.closedAt)) closed++;
}

const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor((s.length - 1) / 2)] : null; };
const duration = (h) => (h < 24 ? `${Math.round(h)} ч` : `${(h / 24).toFixed(1)} дн`);
const join = (obj) => Object.entries(obj).map(([k, v]) => `${k} — ${v}`).join(', ') || '—';
const verdictRu = { pass: 'всё работает', issues: 'есть проблемы', blocked: 'не проверено' };
const rejectedTotal = Object.values(rejected).reduce((a, b) => a + b, 0);

const lines = {
  'Предложения': [
    `Предложено: ${created}`,
    `Принято: ${accepted}`,
    `Отклонено: ${rejectedTotal}${rejectedTotal ? ` (${join(rejected)})` : ''}`,
  ],
  'PR фабрики': [
    `Влито: ${merged}${closed ? `, закрыто без слияния: ${closed}` : ''}`,
    `Вердикты QA: ${join(Object.fromEntries(Object.entries(verdicts).map(([k, v]) => [verdictRu[k] || k, v])))}`,
    `От «Сделать» до слияния: ${hours.length ? `медиана ${duration(median(hours))}` : '—'}`,
    `Круги доработки во влитых: ${rounds.length ? rounds.join(', ') : '—'}`,
  ],
  // At API prices: the subscription is not charged per token, but this shows which roles spend the limit.
  'Расход агентов': usageLines(usageSince(since)),
};
const text = Object.entries(lines).map(([title, items]) => `${title}\n${items.map((l) => `  ${l}`).join('\n')}`).join('\n\n');
console.log(text);
if (process.env.DRY_RUN !== '1') {
  await send(card({ title: '📊 Фабрика за неделю', subtitle: `${days} дн.`, sections: Object.entries(lines).map(([title, items]) => ({ title, lines: items })) }));
}
