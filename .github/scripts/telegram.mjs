// Telegram Bot API and gh helpers shared by the factory scripts.
import { execFileSync } from 'node:child_process';

export const repo = process.env.GITHUB_REPOSITORY;
export const owner = process.env.TELEGRAM_CHAT_ID;

export const hasTelegram = () => Boolean(process.env.TELEGRAM_BOT_TOKEN && owner);

export async function tg(method, payload = {}) {
  const call = () => fetch(`https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/${method}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  });
  // GitHub's runners sometimes cannot reach Telegram for a moment: one more try after a pause.
  const res = await call().catch(() => new Promise((resolve) => setTimeout(resolve, 5000)).then(call));
  const data = await res.json();
  if (!data.ok) throw new Error(`Telegram ${method}: ${data.description || res.status}`);
  return data.result;
}

// A structured message: a bold title, a muted subtitle, an optional paragraph, titled sections of bullet lines and
// a link (or a list of links) at the end. Every value is escaped, so model text cannot break the HTML. Empty parts are left out.
export const esc = (text) => String(text ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const plain = (text) => String(text ?? '').replace(/\*\*|__|`/g, '').trim();
// The first sentences of a text, at most `max` characters: Telegram notes stay short, details live in GitHub.
export function shorten(text, max = 220) {
  const t = String(text ?? '').replace(/\*\*|__|`/g, '').replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  const sentences = t.match(/[^.!?…]+[.!?…]+(\s|$)/g) || [];
  let out = '';
  for (const s of sentences) { if ((out + s).length > max) break; out += s; }
  return (out.trim() || `${t.slice(0, max - 1).replace(/\s+\S*$/, '')}…`);
}
// Letters of the answers to a PM's question. Always Cyrillic: the owner's «В» must not be read as the Latin B.
export const optionLetter = (i) => 'АБВГ'[i];
// A question of the PM: a heading, the question and its options in a quote. The limits keep five questions within one message.
const questionBlock = (q, i) => [
  `<b>${i + 1}. ${esc(shorten(q.title_ru, 50))}</b>`,
  esc(shorten(q.question_ru, 160)),
  ...(q.options?.length ? [`<blockquote>${q.options.map((o, n) =>
    `<b>${optionLetter(n)}</b> — ${esc(shorten(o.ru, 90))}${q.recommended === n + 1 ? ' 💡' : ''}`).join('\n')}</blockquote>`] : []),
].join('\n');
export function card({ title, subtitle, text, sections = [], questions = [], link, note }) {
  const parts = [`<b>${esc(title)}</b>${subtitle ? `\n<i>${esc(subtitle)}</i>` : ''}`];
  if (plain(text)) parts.push(esc(plain(text)));
  for (const { title: heading, lines = [], numbered, bare } of sections) {
    const items = lines.map(plain).filter(Boolean);
    if (!items.length && /\d/.test(heading || '')) parts.push(`<b>${esc(heading)}</b>`);
    if (items.length) parts.push(`${heading ? `<b>${esc(heading)}</b>\n` : ''}${items.map((line, i) => `${bare ? '' : numbered ? `${i + 1}. ` : '• '}${esc(line)}`).join('\n')}`);
  }
  parts.push(...questions.map(questionBlock));
  if (note) parts.push(esc(plain(note)));
  if (link) parts.push((Array.isArray(link[0]) ? link : [link]).map(([label, url]) => `<a href="${esc(url)}">${esc(label)}</a>`).join(' · '));
  return { html: parts.join('\n\n').slice(0, 4000) };
}

// replyTo: the task's first message, so everything about one task stays in one thread.
export function send(text, buttons, { silent = !buttons, replyTo } = {}) {
  if (!hasTelegram()) return console.log('::warning::Telegram secrets are not set, message skipped');
  return tg('sendMessage', {
    chat_id: owner,
    ...(typeof text === 'object' ? { text: text.html, parse_mode: 'HTML' } : { text }),
    disable_web_page_preview: true,
    // Only what waits for a decision makes a sound.
    disable_notification: silent,
    ...(replyTo ? { reply_parameters: { message_id: Number(replyTo), allow_sending_without_reply: true } } : {}),
    ...(buttons ? { reply_markup: inlineKeyboard(buttons) } : {}),
  });
}

// Buttons: [[label, data], …] for one row, or [[[label, data], …], …] for several rows.
export function inlineKeyboard(buttons) {
  const rows = Array.isArray(buttons[0]?.[0]) ? buttons : [buttons];
  return { inline_keyboard: rows.map((row) => row.map(([label, data]) => ({ text: label, callback_data: data }))) };
}

// Under a PR that waits for the owner: say in words what is wrong (the bot opens the reply field), or look at it on the Mac.
export const askButton = (pr) => ['✍️ Что не так', `ask:${pr}`];
export const lookButtons = (pr) => [askButton(pr), ['🖥 Открыть на Mac', `preview:${pr}`]];

// Sends up to 10 local pictures as one album; each item is { file, caption }.
export async function sendPhotos(items, { replyTo } = {}) {
  if (!hasTelegram() || !items.length) return;
  const { readFile } = await import('node:fs/promises');
  const form = new FormData();
  form.append('chat_id', owner);
  form.append('disable_notification', 'true');
  if (replyTo) form.append('reply_parameters', JSON.stringify({ message_id: Number(replyTo), allow_sending_without_reply: true }));
  form.append('media', JSON.stringify(items.slice(0, 10).map((item, i) => ({ type: 'photo', media: `attach://p${i}`, caption: item.caption.slice(0, 1000) }))));
  for (const [i, item] of items.slice(0, 10).entries()) form.append(`p${i}`, new Blob([await readFile(item.file)], { type: 'image/png' }), `p${i}.png`);
  // An album needs at least two pictures; a single one goes as a plain photo.
  if (items.length === 1) {
    form.delete('media');
    form.set('photo', form.get('p0'));
    form.delete('p0');
    form.append('caption', items[0].caption.slice(0, 1000));
  }
  const method = items.length === 1 ? 'sendPhoto' : 'sendMediaGroup';
  const res = await fetch(`https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/${method}`, { method: 'POST', body: form });
  const data = await res.json();
  if (!data.ok) console.log(`::warning::Telegram ${method}: ${data.description}`);
}

export const gh = (...args) => execFileSync('gh', args, { encoding: 'utf8' }).trim();
export const ghJson = (...args) => JSON.parse(gh(...args));

// Buttons under a proposal: implement it in the cloud or reject it.
export const proposalButtons = (issue) => [['Сделать', `impl:${issue}`], ['Отложить', `later:${issue}`], ['Отклонить', `reject:${issue}`]];

// Why a proposal was rejected: label `rejected:<key>`, read by the PM and the weekly summary.
export const rejectReasons = { 'not-needed': 'не нужно', exists: 'уже есть', 'too-big': 'слишком большое', other: 'другое' };

// Bot messages about a brief start with this mark and the issue number; a reply to such a message is the owner's answer.
export const BRIEF_MARK = 'Бриф #';

// What a bot message is about, so that a reply to it goes there: { brief }, { pr }, { issue } or { outside } (another person's PR). Only the title and the subtitle
// name the task; notes below them, the pinned status and the digest mention other PRs and briefs too.
export function replyTarget(text) {
  const [title = '', subtitle = ''] = String(text || '').split('\n');
  if (/Статус фабрики|^☀️/.test(text)) return {};
  const brief = `${title}\n${subtitle}`.match(new RegExp(`${BRIEF_MARK}(\\d+)`))?.[1];
  if (brief) return { brief };
  const pr = (subtitle.match(/^(?:предложение #\d+ · )?PR #(\d+)/) || title.match(/ · PR #(\d+)$/) || title.match(/^❌ Сбой: .*PR #(\d+)/))?.[1];
  if (pr) return { pr };
  const outside = subtitle.match(/^чужой PR #(\d+)/)?.[1];
  if (outside) return { outside };
  const issue = subtitle.match(/^(?:предложение )?#(\d+)(?= · |$)/)?.[1];
  return issue ? { issue } : {};
}

// The owner's notes on a proposal go into the issue body, not into a comment: every agent of the factory reads the body.
export function addOwnerNote(issue, text) {
  const { body } = ghJson('issue', 'view', String(issue), '--repo', repo, '--json', 'body');
  const heading = "## Owner's notes";
  const note = `- ${text.trim().replace(/<!--/g, '&lt;!--').replace(/\s*\n\s*/g, '\n  ')}`;
  // Before the footer and the hidden blocks, after the earlier notes.
  const at = [body.indexOf('\n---\nDecision:'), body.search(/\n<!-- factory-/)].filter((i) => i >= 0);
  const cut = at.length ? Math.min(...at) : body.length;
  const top = body.slice(0, cut).trimEnd();
  const next = `${top}${top.includes(`\n${heading}\n`) ? '\n' : `\n\n${heading}\nThey win over the text above.\n\n`}${note}\n\n${body.slice(cut).trimStart()}`;
  execFileSync('gh', ['issue', 'edit', String(issue), '--repo', repo, '--body-file', '-'], { input: next, encoding: 'utf8' });
}

// Russian title and summary of a proposal, kept by the publish step in a hidden block at the end of the issue body.
export const RU_MARK = 'factory-ru';
// `after`: the proposal this one builds on (parts of one brief); it is not started before that one is merged.
export const ruBlock = (title, summary, after) => `<!-- ${RU_MARK} ${JSON.stringify({ title, summary, ...(after ? { after } : {}) }).replace(/--/g, '\\u002d\\u002d')} -->`;
export function parseRu(body) {
  const json = String(body || '').match(new RegExp(`<!-- ${RU_MARK} (\\{.*\\}) -->`))?.[1];
  try { return json ? JSON.parse(json) : {}; } catch { return {}; }
}
// The task behind a message: its proposal number and Russian title (English title for issues made before the block).
// Never throws: a message is still sent with the numbers alone.
export function taskOf({ issue, pr } = {}) {
  try {
    if (!issue && pr) issue = ghJson('pr', 'view', String(pr), '--repo', repo, '--json', 'headRefName').headRefName.match(/^factory\/issue-(\d+)$/)?.[1];
    if (!issue) return {};
    const { title, body } = ghJson('issue', 'view', String(issue), '--repo', repo, '--json', 'title,body');
    const ru = parseRu(body);
    return { issue: String(issue), title: ru.title || title, summary: ru.summary, root: parseTg(body).root };
  } catch (error) {
    console.log(`::warning::Task of ${issue || `PR #${pr}`}: ${String(error.message).split('\n')[0]}`);
    return { issue: issue ? String(issue) : undefined };
  }
}
// «предложение #22 · PR #24» under a task's title.
export const taskNumbers = (issue, pr) => [issue && `предложение #${issue}`, pr && `PR #${pr}`].filter(Boolean).join(' · ');

// Telegram state of a task, in a hidden block of the proposal issue: `root` — the proposal's message, which starts the
// task's thread; `card` and `cardRun` — the live progress message and the run it shows; `active` — still running.
export const TG_MARK = 'factory-tg';
export function parseTg(body) {
  const json = String(body || '').match(new RegExp(`<!-- ${TG_MARK} (\\{.*?\\}) -->`))?.[1];
  try { return json ? JSON.parse(json) : {}; } catch { return {}; }
}
export function saveTg(issue, patch) {
  const { body } = ghJson('issue', 'view', String(issue), '--repo', repo, '--json', 'body');
  const state = { ...parseTg(body), ...patch };
  const block = `<!-- ${TG_MARK} ${JSON.stringify(state)} -->`;
  const re = new RegExp(`<!-- ${TG_MARK} \\{.*?\\} -->`);
  const next = re.test(body) ? body.replace(re, block) : `${body.trimEnd()}\n\n${block}\n`;
  execFileSync('gh', ['issue', 'edit', String(issue), '--repo', repo, '--body-file', '-'], { input: next, encoding: 'utf8' });
  return state;
}

// Why a run failed, in Russian: per failed job, the failed step and the first error annotation. `claude` is set when
// Claude itself refused (usage limit, credits, token, overload: see claude-error.mjs). Never throws.
const STEP_WHY = {
  'Developer implements': 'Developer писал код', 'Developer reworks': 'Developer дорабатывал', 'Developer resolves': 'Developer разбирал конфликт',
  'Developer plans': 'Developer писал план', 'Tech Writer updates the docs': 'Tech Writer обновлял документы', 'PM proposes': 'PM придумывал предложения',
  'PM works out the requirements': 'PM писал требования', 'QA reviews feasibility': 'QA оценивал предложения', 'QA audits': 'QA проверял код', 'Reviewer reads the PR': 'QA читал чужой PR', 'Take the PR into the factory': 'перенос PR в фабрику',
  'Start the server and Playwright for screenshots': 'не запустились браузер или сервер для скриншотов',
  'Run checks': 'проверки', 'Check the issue and prepare': 'подготовка задачи', 'Commit and open a PR': 'создание PR',
};
export function failureOf(runId) {
  const out = { lines: [], claude: '' };
  try {
    const jobs = ghJson('api', `repos/${repo}/actions/runs/${runId}/jobs`).jobs.filter((j) => j.conclusion === 'failure');
    out.lines = jobs.slice(0, 2).map((j) => {
      const step = j.steps?.find((s) => s.conclusion === 'failure')?.name;
      const notes = ghJson('api', `repos/${repo}/check-runs/${j.id}/annotations`)
        .filter((a) => a.annotation_level === 'failure').map((a) => a.message.replace(/^Action failed with error:\s*/, ''));
      const claude = notes.find((m) => m.startsWith('Claude: '))?.slice(8);
      if (claude) out.claude ||= claude;
      // «Process completed with exit code 1» says nothing: the annotation before it has the reason.
      const note = claude || notes.find((m) => !/^Process completed with exit code|did not return structured_output/.test(m)) || '';
      const turns = note.match(/after (\d+) turns, exceeding the configured maximum of (\d+)/);
      // No answer at all, and claude-error.mjs found no reason: the usual cause is the usage limit.
      const silent = !note && notes.some((m) => /did not return structured_output/.test(m));
      if (silent) out.claude ||= 'агент не ответил — похоже, закончился лимит подписки Claude';
      const reason = turns ? `агенту не хватило шагов: ${turns[1]} при лимите ${turns[2]}` : silent ? out.claude : note.split('\n')[0].slice(0, 160);
      return `${STEP_WHY[step] || step || j.name}${reason ? ` — ${reason}` : ''}`;
    });
  } catch (error) {
    console.log(`::warning::Failure of run ${runId}: ${error.message}`);
  }
  return out;
}

// What to do after a failure, for the card's note.
export function failureNote(failure, retry = '«Повторить» — запустить ещё раз (обычно сбой разовый).') {
  if (/лимит|кредиты/.test(failure.claude)) return '⏸ Пока лимит Claude не сбросится, агенты не работают. Остаток и время сброса — claude.ai → Settings → Usage. После сброса нажми «Повторить».';
  if (/токен/.test(failure.claude)) return '🔑 Токен Claude недействителен: на Mac выполни «claude setup-token» и положи новый токен в секрет CLAUDE_CODE_OAUTH_TOKEN репозитория, потом «Повторить».';
  return `Что дальше: ${retry}`;
}

// Re-runs the failed jobs of the same run, with the same inputs.
export const rerunButton = (runId) => ['Повторить', `rerun:${runId}`];

export const isLimit = (failure) => /лимит подписки|кредиты/.test(failure?.claude || '');
// A failure that usually passes on the next try: Claude overloaded, the runner or the network dropped.
const TRANSIENT = /перегружены|lost communication|shutdown signal|ECONNRESET|ETIMEDOUT|EAI_AGAIN|503 Service Unavailable|502 Bad Gateway/i;
export const isTransient = (failure) => TRANSIENT.test(`${failure?.claude || ''}\n${(failure?.lines || []).join('\n')}`);
// A report job skips its note for these: the poll pauses the factory on a limit (one note for all) and re-runs a
// transient failure once by itself.
export const quietFailure = (failure) => isLimit(failure) || (isTransient(failure) && Number(process.env.GITHUB_RUN_ATTEMPT || 1) === 1);

// The factory's own state (the pause on a usage limit and what waits for it) lives in a hidden block of one open issue.
const STATE_MARK = 'factory-state';
export function readState() {
  const [issue] = ghJson('issue', 'list', '--repo', repo, '--label', STATE_MARK, '--state', 'open', '--json', 'number,body,labels', '--limit', '1');
  const json = issue?.body.match(new RegExp(`<!-- ${STATE_MARK} (.*?) -->`, 's'))?.[1];
  return { issue: issue?.number, labels: (issue?.labels || []).map((l) => l.name), state: json ? JSON.parse(json) : {} };
}
export function writeState(state) {
  const { issue } = readState();
  const body = `Managed by the factory's Telegram bot: the pause on a Claude usage limit and the runs that wait for it. Do not edit or close.\n\n<!-- ${STATE_MARK} ${JSON.stringify(state).replace(/--/g, '\\u002d\\u002d')} -->`;
  if (issue) execFileSync('gh', ['issue', 'edit', String(issue), '--repo', repo, '--body-file', '-'], { input: body, encoding: 'utf8' });
  else {
    try { gh('label', 'create', STATE_MARK, '--repo', repo, '--color', 'ededed', '--description', 'Factory state, managed by the bot'); } catch { /* exists */ }
    execFileSync('gh', ['issue', 'create', '--repo', repo, '--title', 'Factory state', '--label', STATE_MARK, '--body-file', '-'], { input: body, encoding: 'utf8' });
  }
}
export const amsterdamTime = (date) => new Date(date).toLocaleTimeString('ru-RU', { timeZone: 'Europe/Amsterdam', hour: '2-digit', minute: '2-digit' });
// «…сбросится в 19:00» → the next such moment in Amsterdam; without a time, an hour from now.
export function resetTime(failure, now = new Date()) {
  const m = failure?.claude?.match(/в (\d\d):(\d\d)/);
  if (!m) return new Date(now.getTime() + 60 * 60 * 1000);
  for (let add = 0; add < 48 * 60; add += 1) {
    const t = new Date(now.getTime() + add * 60 * 1000);
    if (amsterdamTime(t) === `${m[1]}:${m[2]}`) return t;
  }
  return new Date(now.getTime() + 60 * 60 * 1000);
}

// What the agents used since `since`: per role, runs, turns, tokens and the cost at API prices. Read from the «Usage»
// notices of the agent workflows' runs (claude-error.mjs). Never throws.
export const AGENT_WORKFLOWS = ['factory-implement.yml', 'factory-rework.yml', 'factory-merge.yml', 'factory-plan.yml', 'factory-qa.yml',
  'factory-docs.yml', 'factory-brief.yml', 'factory-cleanup.yml', 'factory-external.yml', 'pm-daily.yml', 'qa-weekly.yml'];
// The roles as the owner knows them: every kind of work counts for the agent that does it.
const AGENT_OF = { developer: 'Developer', rework: 'Developer', resolver: 'Developer', planner: 'Developer', cleanup: 'Developer',
  'qa-browser': 'QA', 'qa-review': 'QA', audit: 'QA', outside: 'QA', review: 'Reviewer', writer: 'Docs', pm: 'PM', 'pm-ux': 'PM', 'pm-brief': 'PM' };
export function usageSince(since) {
  const roles = {};
  try {
    const day = since.toISOString().slice(0, 10);
    for (const file of AGENT_WORKFLOWS) {
      const runs = ghJson('api', `repos/${repo}/actions/workflows/${file}/runs?created=>=${day}&per_page=100`).workflow_runs
        .filter((r) => new Date(r.created_at) >= since && r.status === 'completed');
      for (const run of runs) {
        for (const job of ghJson('api', `repos/${repo}/actions/runs/${run.id}/jobs`).jobs) {
          if (job.conclusion === 'skipped') continue;
          for (const a of ghJson('api', `repos/${repo}/check-runs/${job.id}/annotations`)) {
            if (a.title !== 'Usage') continue;
            const u = JSON.parse(a.message);
            const r = roles[u.role] ||= { runs: 0, turns: 0, tokens: 0, cost: 0 };
            r.runs += 1; r.turns += u.turns; r.cost += u.cost;
            r.tokens += u.models.reduce((sum, m) => sum + m.in + m.cached + m.out, 0);
          }
        }
      }
    }
  } catch (error) {
    console.log(`::warning::Usage: ${error.message}`);
  }
  return roles;
}
export const dollars = (n) => (n >= 10 ? `$${Math.round(n)}` : `$${n.toFixed(1)}`);
export const usageTotal = (roles) => Object.values(roles).reduce((sum, r) => sum + r.cost, 0);
// Lines for a card: «Developer — $17» per agent, the most expensive first.
export function usageLines(roles) {
  const agents = {};
  for (const [role, r] of Object.entries(roles)) {
    const name = AGENT_OF[role] || role;
    agents[name] = (agents[name] || 0) + r.cost;
  }
  return Object.entries(agents).sort((a, b) => b[1] - a[1]).map(([name, cost]) => `${name} — ${dollars(cost)}`);
}
