// Weekly factory summary for Telegram: proposals, decisions, QA verdicts, time from «Сделать» to merge, rework rounds.
// No model: everything comes from GitHub. Usage: node factory-summary.mjs [days, default 7]
import { repo, send, ghJson, rejectReasons, card, usageSince, usageLines, usageTotal, dollars } from './telegram.mjs';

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
const duration = (h) => (h < 0.75 ? `${Math.max(1, Math.round(h * 60))} мин` : h < 24 ? `${Math.round(h)} ч` : `${(h / 24).toFixed(1)} дн`);
const rejectedTotal = Object.values(rejected).reduce((a, b) => a + b, 0);
const clean = rounds.filter((n) => n === 0).length;
const date = (d) => d.toLocaleDateString('ru-RU', { timeZone: 'Europe/Amsterdam', day: 'numeric', month: 'long' });
// At API prices: the subscription is not charged per token, but this shows which agents spend the limit.
const usage = usageSince(since);

// QA audits nobody has closed yet; the number of problems is in the title («QA audit 2026-12-27: 3 problem(s)»).
const audits = ghJson('issue', 'list', '--repo', repo, '--label', 'qa-report', '--state', 'open', '--limit', '50', '--json', 'title');
const problems = audits.reduce((sum, a) => sum + Number(a.title.match(/: (\d+) problem/)?.[1] || 0), 0);

// The message has only what helps to decide something; the details go to the run's log.
console.log(JSON.stringify({ created, accepted, rejected, merged, closed, verdicts, hours, rounds, usage, audits: audits.length, problems }));
const message = card({
  title: '📊 Фабрика за неделю',
  subtitle: `${date(new Date(since.getTime() + 864e5))} — ${date(new Date())}`,
  sections: [
    { title: `✅ Влито: ${merged}`, lines: [
      hours.length ? `обычно за ${duration(median(hours))} после «Сделать»` : '',
      rounds.length ? `без доработок — ${clean} из ${rounds.length}` : '',
      closed ? `готовых PR отклонено — ${closed}` : '',
    ] },
    { title: `💡 Предложено: ${created}`, lines: [`принято — ${accepted}`, `отклонено — ${rejectedTotal}`] },
    { title: `💰 Расход: ≈${dollars(usageTotal(usage))} по ценам API`, lines: usageLines(usage) },
  ],
  ...(audits.length ? { link: [`🔎 Аудит QA: проблем — ${problems}, открытых отчётов — ${audits.length}`, `https://github.com/${repo}/issues?q=is%3Aopen+label%3Aqa-report`] } : {}),
});
console.log(message.html);
if (process.env.DRY_RUN !== '1') await send(message);
