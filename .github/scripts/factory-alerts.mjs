// Reports failed GitHub Actions runs to Telegram. Runs inside each Telegram poll and covers the runs that finished since
// the previous poll started, so every failure is reported once without any stored state.
// Runs whose own report job already told the owner about the failure are skipped.
import { repo, send, ghJson, card, failureOf, failureNote, rerunButton } from './telegram.mjs';

const runId = Number(process.env.GITHUB_RUN_ID);
const polls = ghJson('api', `repos/${repo}/actions/workflows/telegram-poll.yml/runs?per_page=5`).workflow_runs;
const current = polls.find((r) => r.id === runId);
const previous = polls.find((r) => r.id < runId);
if (!current || !previous) process.exit(0);
const from = new Date(previous.run_started_at || previous.created_at);
const to = new Date(current.run_started_at || current.created_at);

const runs = ghJson('api', `repos/${repo}/actions/runs?status=failure&per_page=30`).workflow_runs
  .filter((r) => { const t = new Date(r.updated_at); return t >= from && t < to; });

// A job named like these sends its own Telegram note, also on failure.
const reporters = /(^|\/ )report$|^publish$/;
// A single failed poll is usually Telegram or GitHub being briefly unreachable, and the next poll catches up:
// polls are reported only when the last three all failed.
const pollsFailing = polls.filter((r) => r.status === 'completed').slice(0, 3);
const pollsDown = pollsFailing.length === 3 && pollsFailing.every((r) => r.conclusion === 'failure');
for (const run of runs) {
  if (run.name === 'Factory Telegram buttons' && !pollsDown) continue;
  const jobs = ghJson('api', `repos/${repo}/actions/runs/${run.id}/jobs`).jobs;
  const reported = ['Factory plan', 'Factory brief', 'Factory implement', 'Factory rework', 'Factory merge', 'Factory docs'].includes(run.name)
    && jobs.some((j) => reporters.test(j.name) && j.conclusion === 'success');
  if (reported) continue;
  const failed = jobs.filter((j) => j.conclusion === 'failure').map((j) => {
    const step = j.steps?.find((s) => s.conclusion === 'failure');
    return `${j.name}${step ? ` → ${step.name}` : ''}`;
  });
  console.log(`failure: ${run.name} ${run.html_url}`);
  const failure = run.name === 'Factory Telegram buttons' ? { lines: [], claude: '' } : failureOf(run.id);
  await send(card({
    title: `❌ Сбой: ${run.name}`,
    subtitle: `${{ schedule: 'по расписанию', workflow_dispatch: 'запуск вручную или ботом', push: 'после push' }[run.event] || run.event} · ${new Date(run.updated_at).toLocaleTimeString('ru-RU', { timeZone: 'Europe/Amsterdam', hour: '2-digit', minute: '2-digit' })}`,
    sections: [{ title: 'Почему', lines: failure.lines.length ? failure.lines : failed.length ? failed : ['весь запуск'] }],
    note: run.name === 'Factory Telegram buttons' ? 'Бот не видит нажатий: проверь задачу на cron-job.org и токен GitHub в ней.' : failureNote(failure),
    link: ['Журнал запуска', run.html_url],
  }), run.name === 'Factory Telegram buttons' ? undefined : [rerunButton(run.id)]);
}
