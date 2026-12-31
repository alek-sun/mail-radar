// One live message per running task, in the task's thread: the stages of the run with the current one and its minutes.
// Every Telegram poll refreshes it; when the run ends the message goes away, because the result comes as a separate message
// with the buttons. Only a stopped run, which has no result, leaves a line. The message ids live in the issue's hidden block (see saveTg in telegram.mjs).
import { repo, owner, tg, ghJson, parseTg, saveTg, parseRu, esc, hasTelegram, inlineKeyboard } from './telegram.mjs';

if (!hasTelegram()) process.exit(0);

// Stages by job name, in order; the first job that has not finished is the current one.
const FLOWS = {
  implement: { re: /^Implement proposal #(\d+)/, kind: 'issue', title: 'Реализация', stages: [['implement', 'Developer пишет код и проверяет'], ['publish', 'PR'], ['qa / qa', 'QA в браузере'], ['qa / review', 'Ревью кода'], ['qa / report', 'Итог']] },
  plan: { re: /^Plan for proposal #(\d+)/, kind: 'issue', title: 'План', note: 'Только план, код не меняется. ', stages: [['plan', 'Developer изучает код и пишет план'], ['publish', 'План в issue']] },
  rework: { re: /^Rework PR #(\d+)/, kind: 'pr', title: 'Доработка', stages: [['rework', 'Developer дорабатывает'], ['publish', 'Push в ветку'], ['qa / qa', 'QA в браузере'], ['qa / review', 'Ревью кода'], ['qa / report', 'Итог']] },
  merge: { re: /^(?:Merge|Resolve) PR #(\d+)/, kind: 'pr', title: 'Слияние', stages: [['merge', 'Обновление с master и проверки'], ['publish', 'Push и слияние'], ['report', 'Итог']] },
  qa: { re: /^QA PR #(\d+)/, kind: 'pr', title: 'Проверка QA', stages: [['qa', 'QA в браузере'], ['review', 'Ревью кода'], ['report', 'Итог']] },
};
const STEP_RU = { 'Developer implements': 'пишет код', 'Run checks': 'тесты и переводы', 'Developer reworks': 'правит по замечаниям', 'Developer plans': 'пишет план', 'Developer resolves': 'разбирает конфликт', 'Check and bundle': 'проверки' };
const minutes = (from, to = Date.now()) => Math.max(0, Math.round((new Date(to) - new Date(from)) / 60000));

const issueOfPr = (pr) => ghJson('pr', 'view', String(pr), '--repo', repo, '--json', 'headRefName').headRefName.match(/^factory\/issue-(\d+)$/)?.[1];
const flowOf = (run) => {
  for (const [name, flow] of Object.entries(FLOWS)) { const m = (run.display_title || '').match(flow.re); if (m) return { name, flow, n: m[1] }; }
  return null;
};

function render(flow, run, jobs, issueTitle, numbers, ended) {
  const byName = Object.fromEntries(jobs.map((j) => [j.name, j]));
  let currentFound = false;
  const lines = flow.stages.map(([job, label]) => {
    const j = byName[job];
    if (j?.conclusion === 'success') return `✅ ${esc(label)}`;
    if (j?.conclusion === 'skipped') return `➖ ${esc(label)}`;
    if (j?.conclusion && j.conclusion !== 'success') return `❌ ${esc(label)}`;
    if (!ended && !currentFound && (j?.status === 'in_progress' || j?.status === 'queued' || !j)) {
      currentFound = true;
      const step = j?.steps?.find((s) => s.status === 'in_progress')?.name;
      const detail = j?.status === 'in_progress' ? ` — ${minutes(j.started_at)} мин${STEP_RU[step] ? `, ${STEP_RU[step]}` : ''}` : ' — запускается';
      return `⏳ <b>${esc(label)}</b>${esc(detail)}`;
    }
    return `○ ${esc(label)}`;
  });
  const head = ended ? (run.conclusion === 'success' ? '✅' : run.conclusion === 'cancelled' ? '⏹' : '❌') : '⏳';
  const total = minutes(run.run_started_at || run.created_at, ended ? run.updated_at : Date.now());
  const tail = ended ? (run.conclusion === 'success' ? 'Готово — итог ниже.' : run.conclusion === 'cancelled' ? 'Остановлено.' : 'Сорвалось — подробности в запуске.') : `${flow.note || ''}Обновляется каждую минуту.`;
  return [`<b>${head} ${esc(flow.title)}: ${esc(issueTitle)}</b>`, `<i>${esc(numbers)} · ${total} мин</i>`, '', ...lines, '', esc(tail), `<a href="${esc(run.html_url)}">Запуск в GitHub</a>`].join('\n');
}

async function show(issue, state, html, run, active) {
  if (!active && run.conclusion !== 'cancelled' && state.card && state.cardRun === run.id) {
    try {
      await tg('deleteMessage', { chat_id: owner, message_id: state.card });
      // Without `card` a re-run of the same run gets a new message.
      saveTg(issue, { active: false, card: null });
      return;
    } catch (error) { console.log(`::warning::Message ${state.card} stays: ${error.message}`); }
  }
  // «Остановить» while the run goes; the finished message has no buttons.
  const markup = active ? { reply_markup: inlineKeyboard([['⏹ Остановить', `stop:${run.id}`]]) } : {};
  if (state.card && state.cardRun === run.id) {
    await tg('editMessageText', { chat_id: owner, message_id: state.card, text: html, parse_mode: 'HTML', disable_web_page_preview: true, ...markup })
      .catch((error) => { if (!/not modified/.test(error.message)) throw error; });
    if (!active && state.active) saveTg(issue, { active: false });
    return;
  }
  const sent = await tg('sendMessage', { chat_id: owner, text: html, parse_mode: 'HTML', disable_web_page_preview: true, disable_notification: true, ...markup,
    ...(state.root ? { reply_parameters: { message_id: state.root, allow_sending_without_reply: true } } : {}) });
  saveTg(issue, { card: sent.message_id, cardRun: run.id, active });
}

async function refresh(run, alive) {
  const f = flowOf(run);
  if (!f) return null;
  const issue = f.flow.kind === 'issue' ? f.n : issueOfPr(f.n);
  if (!issue) return null;
  const { title, body } = ghJson('issue', 'view', issue, '--repo', repo, '--json', 'title,body');
  let state = parseTg(body);
  // A new run of the same task (QA after rework, merge after QA): the previous message first shows how its run ended.
  if (alive && state.active && state.cardRun && state.cardRun !== run.id) {
    try {
      const old = ghJson('api', `repos/${repo}/actions/runs/${state.cardRun}`);
      if (old.status === 'completed' && flowOf(old)) await refresh(old, false);
    } catch (error) { console.log(`::warning::Finishing run ${state.cardRun}: ${error.message}`); }
    state = parseTg(ghJson('issue', 'view', issue, '--repo', repo, '--json', 'body').body);
  }
  const jobs = ghJson('api', `repos/${repo}/actions/runs/${run.id}/jobs?per_page=50`).jobs;
  const numbers = [`предложение #${issue}`, f.flow.kind === 'pr' && `PR #${f.n}`].filter(Boolean).join(' · ');
  await show(issue, state, render(f.flow, run, jobs, parseRu(body).title || title, numbers, !alive), run, alive);
  return issue;
}

// Running tasks: one message each, the newest run per task.
const runs = ['in_progress', 'queued'].flatMap((status) => ghJson('api', `repos/${repo}/actions/runs?status=${status}&per_page=30`).workflow_runs)
  .filter((r) => flowOf(r)).sort((a, b) => b.id - a.id);
const done = new Set();
for (const run of runs) {
  const key = `${flowOf(run).name}:${flowOf(run).n}`;
  if (done.has(key)) continue;
  done.add(key);
  try { await refresh(run, true); } catch (error) { console.log(`::warning::Progress of ${run.display_title}: ${error.message}`); }
}

// Tasks whose message still says «running»: their run has ended, so the message shows how it ended, once.
const stale = ghJson('issue', 'list', '--repo', repo, '--state', 'all', '--author', 'github-actions[bot]', '--limit', '30',
  '--search', 'sort:updated-desc', '--json', 'number,body')
  .map((i) => ({ number: i.number, state: parseTg(i.body) })).filter((i) => i.state.active && i.state.cardRun);
for (const { state } of stale) {
  if (runs.some((r) => r.id === state.cardRun)) continue;
  try {
    const run = ghJson('api', `repos/${repo}/actions/runs/${state.cardRun}`);
    if (run.status === 'completed') await refresh(run, false);
  } catch (error) { console.log(`::warning::Finishing run ${state.cardRun}: ${error.message}`); }
}
