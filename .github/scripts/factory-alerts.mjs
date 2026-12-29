// Runs inside each Telegram poll and looks at the runs that failed since the previous poll started, so every failure is
// handled once without stored state:
// - a Claude usage limit pauses the factory (factory-pause.mjs): one note, the run waits for the reset;
// - a transient failure (Claude overloaded, the runner or network dropped) is re-run once by itself;
// - any other failure is reported, unless the run's own report job already told the owner.
// A poll started by GitHub's schedule (the backup of cron-job.org) also warns when the regular polls stopped.
import { repo, gh, send, ghJson, card, failureOf, failureNote, rerunButton, isLimit, isTransient, amsterdamTime, readState, writeState } from './telegram.mjs';
import { pause, resume } from './factory-pause.mjs';

const runId = Number(process.env.GITHUB_RUN_ID);
const polls = ghJson('api', `repos/${repo}/actions/workflows/telegram-poll.yml/runs?per_page=20`).workflow_runs
  // A poll that waited too long for the previous one is cancelled by GitHub and has looked at nothing.
  .filter((r) => r.conclusion !== 'cancelled');
const current = polls.find((r) => r.id === runId);
const previous = polls.find((r) => r.id < runId);

// Watchdog: the regular polls come from cron-job.org every minute; GitHub's own schedule is only a backup.
if (process.env.GITHUB_EVENT_NAME === 'schedule') {
  const [last] = ghJson('api', `repos/${repo}/actions/workflows/telegram-poll.yml/runs?event=workflow_dispatch&per_page=1`).workflow_runs;
  const quiet = last ? Date.now() - new Date(last.created_at) : Infinity;
  const { state } = readState();
  if (quiet > 30 * 60 * 1000 && state.watchdog !== (last?.id ?? 0)) {
    await send(card({
      title: '⚠️ Опрос Telegram остановился',
      subtitle: last ? `последний опрос в ${amsterdamTime(last.created_at)}` : 'опросов не было',
      text: 'Кнопки сейчас срабатывают только по запасному расписанию GitHub — с опозданием до нескольких часов.',
      note: 'Проверь задачу на cron-job.org: она включена и отвечает 204? Если там 401 — истёк токен GitHub: выпусти новый (Actions: Read and write на этот репозиторий) и вставь в заголовок Authorization.',
    }));
    writeState({ ...state, watchdog: last?.id ?? 0 });
  }
}

if (current && previous) {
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
  const limited = [];
  for (const run of runs) {
    const poll = run.name === 'Factory Telegram buttons';
    if (poll && !pollsDown) continue;
    const failure = poll ? { lines: [], claude: '' } : failureOf(run.id);
    const name = run.display_title || run.name;
    if (isLimit(failure)) { limited.push({ item: { run: run.id, name }, failure }); continue; }
    if (isTransient(failure) && run.run_attempt === 1) {
      console.log(`transient, re-run: ${name} ${run.html_url}`);
      try { gh('run', 'rerun', String(run.id), '--failed', '--repo', repo); continue; } catch (error) { console.log(`::warning::Re-run: ${error.message}`); }
    }
    const jobs = ghJson('api', `repos/${repo}/actions/runs/${run.id}/jobs`).jobs;
    // By the file: a run-name replaces run.name in the API.
    const reported = /\/factory-(plan|brief|implement|rework|merge|docs|external|rollback)\.yml$/.test(String(run.path).split('@')[0])
      && jobs.some((j) => reporters.test(j.name) && j.conclusion === 'success');
    if (reported) continue;
    const failed = jobs.filter((j) => j.conclusion === 'failure').map((j) => {
      const step = j.steps?.find((s) => s.conclusion === 'failure');
      return `${j.name}${step ? ` → ${step.name}` : ''}`;
    });
    console.log(`failure: ${run.name} ${run.html_url}`);
    await send(card({
      title: `❌ Сбой: ${name}`,
      subtitle: `${{ schedule: 'по расписанию', workflow_dispatch: 'запуск вручную или ботом', push: 'после push' }[run.event] || run.event} · ${amsterdamTime(run.updated_at)}`,
      sections: [{ title: 'Почему', lines: failure.lines.length ? failure.lines : failed.length ? failed : ['весь запуск'] }],
      note: poll ? 'Бот не видит нажатий: проверь задачу на cron-job.org и токен GitHub в ней.' : failureNote(failure),
      link: ['Журнал запуска', run.html_url],
    }), poll ? undefined : [rerunButton(run.id)]);
  }
  if (limited.length) await pause(limited.map((l) => l.item), limited[0].failure);
}

// The pause is over: start what waited for it.
await resume();
