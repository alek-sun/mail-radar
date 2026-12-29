// Reads Telegram button presses and acts on them: once, or with LISTEN_UNTIL (epoch seconds) until that moment, so that
// a press is answered in a second or two. Only presses by the owner (TELEGRAM_CHAT_ID) count:
// anyone can find the bot and press a button in a forwarded message.
import { repo, owner, tg, gh, ghJson, rejectReasons, BRIEF_MARK, card, send, shorten, proposalButtons, replyTarget, addOwnerNote, parseTg, saveTg, inlineKeyboard, amsterdamTime, usageSince, usageLines, usageTotal, dollars, askButton, lookButtons, taskOf, taskNumbers } from './telegram.mjs';
import { requestGist } from './factory-gist.mjs';
import { collect, STATUS_MARK } from './factory-status.mjs';
import { pinStatus } from './factory-pin.mjs';
import { pausedUntil, pause, resume } from './factory-pause.mjs';
import { outsideOf, outsideSubtitle, viewOutside, refusal, markOutside, shaOf, outsideCard, outsideButtons, reviewButton, leaveButtons, notesOf, addNotes, takenPr } from './factory-outside.mjs';
import { tasks, enqueue, dequeue, needsPlan, missingBase, waitNote, start, nextTask, queueButtons, cardOf, track, untrack } from './factory-queue.mjs';
import { autoCard, setAuto, undoList, undoRange, stopped } from './factory-auto.mjs';

// gh prints the URL of the run it started; the pressed message links to it. During the pause on a Claude usage limit
// the start waits in the queue instead (factory-pause.mjs), and the press gets a note about it.
let lastRunUrl;
let deferred = [];
const WORKFLOW_RU = { 'factory-implement.yml': 'реализация', 'factory-plan.yml': 'план', 'factory-rework.yml': 'доработка', 'factory-merge.yml': 'слияние',
  'factory-docs.yml': 'Docs', 'factory-brief.yml': 'бриф', 'pm-daily.yml': 'PM', 'factory-external.yml': 'чужой PR' };
const dispatch = (...args) => {
  if (pausedUntil()) {
    const number = args.join(' ').match(/(?:issue|pr|brief)=(\d+)/)?.[1];
    deferred.push({ dispatch: args, name: `${WORKFLOW_RU[args[0]] || args[0]}${number ? ` #${number}` : ''}` });
    return '';
  }
  const out = gh('workflow', 'run', ...args);
  lastRunUrl = out.match(/https:\/\/\S+\/actions\/runs\/\d+/)?.[0];
  return out;
};
// The note for a press or command whose start went to the queue.
async function flushDeferred(note) {
  if (!deferred.length) return note;
  await pause(deferred);
  deferred = [];
  return `⏸ Лимит Claude: запущу после ≈${amsterdamTime(pausedUntil() || new Date())}, когда он сбросится.`;
}
const clock = () => new Date().toLocaleTimeString('ru-RU', { timeZone: 'Europe/Amsterdam', hour: '2-digit', minute: '2-digit' });
// Buttons under the input field: they send these words, which work like the commands.
const KEYBOARD = { keyboard: [[{ text: 'Задача' }, { text: 'Статус' }, { text: 'Список' }]], resize_keyboard: true, is_persistent: true };
const WORDS = { 'Задача': '/task', 'Статус': '/status', 'Список': '/list' };
const HELP = 'Напиши, что нужно, — предложу сделать это задачей для PM. Ответ (reply) на моё сообщение — уточнение или доработка.\n\n/status — что решить и что в работе\n/list — решения по одному, с кнопками\n/task — задача для PM\n/ideas — новые предложения\n/pr 12 — чужой PR\n/auto — авторежим или ручной, откат\n\nРедко: /docs — обновить документы, /gist — копии PRIVACY.md и TERMS.md, /usage — расход агентов.';

// /list: what waits for the owner's decision, one message with one item at a time and «‹ 2 из 6 ›» under its buttons. The
// queue and the deferred proposals are lists of their own, opened by the buttons in its last row.
// The buttons carry the place and the key of the item they open: after a decision the list is shorter, the key still fits.
const gitHub = (label, path) => [label, `https://github.com/${repo}/${path}`];
const listItems = (s) => ({ main: [
  ...s.prs.map((p) => ({ key: `pr${p.number}`, card: { title: p.title, subtitle: `предложение #${p.issue} · PR #${p.number} · ждёт слияния`, link: gitHub('PR в GitHub', `pull/${p.number}`) },
    buttons: [[['Влить в master', `merge:${p.number}`], ...(p.ready ? [] : [['Доработать', `rework:${p.number}`]]), ['Отклонить', `close:${p.number}`]], lookButtons(p.number)] })),
  ...s.plans.map((p) => ({ key: `plan${p.number}`, card: { title: p.title, subtitle: `предложение #${p.number} · план ждёт одобрения`, link: gitHub('План в GitHub', `issues/${p.number}`) },
    buttons: [[['Одобрить план', `plan:${p.number}`], ['Отклонить', `reject:${p.number}`]]] })),
  ...s.briefs.map((b) => ({ key: `brief${b.number}`, card: { title: b.title, subtitle: `${BRIEF_MARK}${b.number} · ответь на вопросы PM ответом на его сообщение`, link: gitHub('Бриф в GitHub', `issues/${b.number}`) },
    buttons: [[['На усмотрение PM', `brief:${b.number}`], ['Отменить бриф', `briefclose:${b.number}`]]] })),
  ...s.outside.map((p) => ({ key: `out${p.number}`, card: outsideCard(p, notesOf(p.number)), buttons: outsideButtons(p) })),
  ...s.proposals.map((p) => ({ key: `idea${p.number}`, card: { title: p.title, subtitle: `#${p.number}`, text: shorten(p.summary, 140), link: gitHub('GitHub', `issues/${p.number}`) },
    buttons: [proposalButtons(p.number)] })),
], queue: [
  ...s.queue.map((p, i) => ({ key: `queue${p.number}`, card: { title: p.title, subtitle: `#${p.number} · 🕒 ${i + 1}-я в очереди${i === 0 && s.queueWaits ? ` · ${s.queueWaits}` : ''}`, link: gitHub('GitHub', `issues/${p.number}`) },
    buttons: queueButtons(p.number, p.plan) })),
], later: [
  ...s.deferred.map((p) => ({ key: `later${p.number}`, card: { title: p.title, subtitle: `#${p.number} · ⏸ отложено`, text: shorten(p.summary, 140), link: gitHub('GitHub', `issues/${p.number}`) },
    buttons: [[['Сделать', `impl:${p.number}`], ['Отклонить', `reject:${p.number}`]]] })),
] });
// What waits is read once while the owner turns the pages; any other press or message drops it.
let listed;
const waitingItems = () => {
  if (!listed || Date.now() - listed.at > 45000) listed = { at: Date.now(), items: listItems(collect()) };
  return listed.items;
};
const EMPTY = { main: '✅ Ничего не ждёт решения', queue: 'Очередь пуста', later: 'Отложенного нет' };
// The page with the item `key`, or, when it is no longer there, the one now at its place. The key also names the list:
// «queue…» and «later…» are the queue and the deferred proposals, anything else is what waits for a decision.
function listPage(key, place = 0) {
  const lists = waitingItems();
  const name = /^(queue|later)/.exec(key || '')?.[0] || 'main';
  const items = lists[name];
  const others = [['main', '‹ К решениям'], ['queue', `🕒 Очередь: ${lists.queue.length}`], ['later', `⏸ Отложенное: ${lists.later.length}`]]
    .filter(([other]) => other !== name && lists[other].length).map(([other, label]) => [label, `list:0:${other}`]);
  const more = others.length ? [others] : [];
  if (!items.length) return { message: card({ title: EMPTY[name] }), buttons: more };
  const found = items.findIndex((item) => item.key === key);
  const at = found >= 0 ? found : Math.max(0, Math.min(place, items.length - 1));
  const to = (i, label) => [label, `list:${i}:${items[i].key}`];
  const pages = [...(at > 0 ? [to(at - 1, '‹')] : []), to(at, `${at + 1} из ${items.length}`), ...(at < items.length - 1 ? [to(at + 1, '›')] : [])];
  return { message: card(items[at].card), buttons: [...items[at].buttons, ...(items.length > 1 ? [pages] : []), ...more] };
}
async function sendList(key) {
  const { message, buttons } = listPage(key);
  await send(message, buttons.length ? buttons : null, { silent: true });
  return null;
}
// The rows of a message that turn the pages of a list or open another one; empty when it is not a list.
const pagesOf = (message) => (message?.reply_markup?.inline_keyboard || []).filter((row) => row.some((b) => b.callback_data?.startsWith('list:')));

const isBot = (author) => author?.is_bot && author.login === 'app/github-actions';

const runDocs = () => {
  dispatch('factory-docs.yml', '--repo', repo, '-f', 'reason=telegram');
  return '▶ Docs запущен: обновлю документы, скриншоты и гайды агентов и пришлю итог.';
};

// «/pr 12»: a card of another person's PR, also of a skipped one or a draft; «/pr» shows those that wait.
async function sendOutside(n) {
  if (!n) {
    const first = waitingItems().main.find((item) => item.key.startsWith('out'));
    return first ? sendList(first.key) : 'Чужих PR, которые ждут решения, нет. Конкретный — «/pr 12».';
  }
  const p = viewOutside(n);
  if (refusal(p)) return refusal(p);
  markOutside(n, { skip: undefined });
  const known = collect().outside.find((x) => x.number === p.number);
  await send(card(outsideCard(known || p, notesOf(n))), outsideButtons(known || p), { silent: true });
  return null;
}
// The owner's words about an outside PR: kept until «Взять в фабрику»; once it is in the factory they start a rework there.
function noteOutside(n, text) {
  const taken = takenPr(n);
  if (taken) return askRework(String(taken), text);
  const p = viewOutside(n);
  if (refusal(p)) return refusal(p);
  addNotes(n, text);
  const known = collect().outside.find((x) => x.number === p.number);
  return { note: `📝 Записал к PR #${n}. Developer сделает это после «Взять в фабрику», QA проверит. Автору я это не пересылаю.`, buttons: outsideButtons(known || p) };
}

// The task is in the queue: starts it if nothing is ahead of it, otherwise says its place and what it waits for.
const queued = (n, issue) => {
  const base = missingBase(issue);
  if (base?.dropped) {
    gh('issue', 'edit', n, '--repo', repo, '--remove-label', 'accepted');
    dequeue(n);
    return { note: `Задача опирается на #${base.number}, а та закрыта без реализации.`, buttons: proposalButtons(n) };
  }
  const plan = needsPlan(issue);
  const note = waitNote(n, base, plan);
  if (!note) {
    lastRunUrl = start(n, plan);
    return plan ? '▶ Задача большая: Developer сначала пишет план, пришлю его на одобрение.' : '▶ Реализация запущена, пришлю PR.';
  }
  return { note, buttons: queueButtons(n, plan) };
};
const hasPlan = (n) => ghJson('issue', 'view', n, '--repo', repo, '--json', 'comments').comments
  .some((c) => c.author?.login === 'github-actions' && c.body.startsWith('## Implementation plan'));

// A task for the PM: factory-brief.yml opens a brief issue and asks questions or writes requirements.
const NEW_TASK = 'Новая задача для PM';
const runBrief = (fields) => {
  dispatch('factory-brief.yml', '--repo', repo, ...Object.entries(fields).flatMap(([k, v]) => ['-f', `${k}=${v}`]));
};
const isBrief = (n) => {
  const issue = ghJson('issue', 'view', n, '--repo', repo, '--json', 'state,labels,author');
  return isBot(issue.author) && issue.state === 'OPEN' && issue.labels.some((l) => l.name === 'brief');
};
// The owner's answer goes to the brief issue as a comment of the bot: the PM reads only the bot's comments.
const answerBrief = (n, text) => {
  if (!isBrief(n)) return `${BRIEF_MARK}${n} уже закрыт.`;
  gh('issue', 'comment', n, '--repo', repo, '--body', `## Owner's answer\n\n${text}`);
  runBrief({ issue: n });
  return `▶ Ответ записан в ${BRIEF_MARK}${n}, PM продолжает.`;
};

// The owner's request goes to the PR as a comment of the bot (the Developer reads only the bot's comments), then a
// rework round follows it; such rounds are not limited.
const askRework = (n, text) => {
  const pr = ghJson('pr', 'view', n, '--repo', repo, '--json', 'state,headRefName,author');
  if (!isBot(pr.author) || !pr.headRefName.startsWith('factory/')) return `PR #${n}: не PR фабрики.`;
  if (pr.state !== 'OPEN') return `PR #${n} уже ${pr.state === 'MERGED' ? 'влит' : 'закрыт'}.`;
  gh('pr', 'comment', n, '--repo', repo, '--body', `## Owner's request\n\n${text}`);
  dispatch('factory-rework.yml', '--repo', repo, '-f', `pr=${n}`, '-f', 'request=true');
  return `▶ Developer дорабатывает PR #${n} по твоему комментарию, потом QA проверит заново.`;
};

// The owner's reply to a proposal: a note for the Developer, and the buttons that fit the proposal's stage.
const addNote = (n, text) => {
  const issue = ghJson('issue', 'view', n, '--repo', repo, '--json', 'state,labels,author,body');
  const labels = issue.labels.map((l) => l.name);
  if (!isBot(issue.author) || !labels.includes('feature-proposal')) return `#${n}: не предложение фабрики.`;
  if (issue.state !== 'OPEN') return `Предложение #${n} уже закрыто, уточнение не записано.`;
  const queuedNow = tasks().includes(Number(n));
  const accepted = labels.includes('accepted');
  if (accepted && !queuedNow) {
    const pr = ghJson('pr', 'list', '--repo', repo, '--state', 'open', '--head', `factory/issue-${n}`, '--json', 'number')[0];
    if (pr) return askRework(String(pr.number), text);
    const running = ['in_progress', 'queued'].flatMap((status) => ghJson('api', `repos/${repo}/actions/runs?status=${status}&per_page=30`).workflow_runs)
      .some((r) => new RegExp(`^(Implement|Plan for) proposal #${n}$`).test(r.display_title));
    if (running) return `Developer уже работает над #${n} и этого не увидит. Не записал: ответь так же на его результат, когда он придёт.`;
  }
  addOwnerNote(n, text);
  const saved = `📝 Уточнение записано в #${n}, Developer его учтёт.`;
  if (queuedNow) return { note: saved, buttons: queueButtons(n, needsPlan(issue)) };
  if (!accepted) return { note: saved, buttons: proposalButtons(n) };
  if (hasPlan(n) && !labels.includes('plan-approved')) return { note: `${saved} План написан без него.`, buttons: [['Сделать план заново', `replan:${n}`], ['Одобрить план', `plan:${n}`]] };
  return { note: saved, buttons: [['Повторить', `retry:${n}`], ['Отложить', `later:${n}`], ['Отклонить', `reject:${n}`]] };
};

// Plain text: a question under it, so that the text stays in the chat and the button finds it in the replied message.
const TASK_OFFER = 'Сделать это задачей для PM?';
const offerTask = (message) => tg('sendMessage', { chat_id: message.chat.id, disable_notification: true,
  text: `${TASK_OFFER}\nЗадача будет видна всем на GitHub: личного в ней быть не должно.${message.photo ? '\nКартинку я не передаю, только подпись.' : ''}`,
  reply_parameters: { message_id: message.message_id },
  reply_markup: inlineKeyboard([['Да, это задача', 'newtask:1'], ['Нет', 'newtask:0']]) });

// /ideas asks how to look for ideas; its buttons do the same as /pm and /pmux.
const askIdeas = () => ({ note: '💡 PM найдёт три новых предложения. Где искать?', buttons: [['По коду · 5 мин', 'pm:0'], ['В интерфейсе · до часа', 'pm:1']] });
// /pm proposes from the code alone; /pmux first walks through the interface on demo mail (UX review).
const runPm = (ux = false) => {
  dispatch('pm-daily.yml', '--repo', repo, ...(ux ? ['-f', 'ux=true'] : []));
  return ux ? '▶ PM проходит по интерфейсу на демо-письмах: три предложения и все замечания придут минут через 30–60.'
    : '▶ PM запущен: три новых предложения придут минут через 3–5.';
};

// What the agents used today and in the last 7 days, by role (from the runs' «Usage» notices).
async function sendUsage() {
  const now = new Date();
  const today = new Date(now.toLocaleDateString('en-CA', { timeZone: 'Europe/Amsterdam' }) + 'T00:00:00+01:00');
  const until = pausedUntil();
  const section = (name, usage) => ({ title: `${name}: ≈${dollars(usageTotal(usage))}`, lines: usageLines(usage) });
  await send(card({
    title: '💰 Расход агентов',
    subtitle: until ? `⏸ пауза по лимиту до ≈${amsterdamTime(until)}` : 'по ценам API, с подписки столько не списывают',
    sections: [section('Сегодня', usageSince(today)), section('7 дней', usageSince(new Date(now - 7 * 864e5)))],
  }), null, { silent: true });
  return null;
}

async function sendStatus() {
  await pinStatus({ move: true });
  return null;
}

// Returns the note for the pressed message, or { note, buttons } when the message gets new buttons.
async function handle(action, number, extra, message) {
  const n = String(number);
  if (action === 'newtask') {
    if (n !== '1') return 'Хорошо, не задача.';
    const source = message?.reply_to_message;
    const text = String(source?.text || source?.caption || '').trim();
    if (!text) return 'Исходное сообщение удалено: напиши задачу ещё раз.';
    runBrief({ task: text });
    return '▶ PM изучает задачу: пришлёт вопросы или готовые требования.';
  }
  if (action === 'cards') {
    const item = waitingItems().main.find(({ key }) => (n === '0' ? key.startsWith('idea') : key === `pr${n}` || key === `out${n}`));
    if (!item) return n === '0' ? 'Нерешённых предложений нет.' : `PR #${n} уже не ждёт решения.`;
    await sendList(item.key);
    return '👇 Прислал ниже.';
  }
  if (action === 'gist') return requestGist();
  if (['ext', 'take', 'extskip', 'extcloseyes'].includes(action)) {
    const pr = viewOutside(n);
    if (refusal(pr)) return refusal(pr);
    if (action === 'ext') {
      dispatch('factory-external.yml', '--repo', repo, '-f', 'action=review', '-f', `pr=${n}`, '-f', `sha=${shaOf(pr.headRefOid)}`);
      return '▶ Агент читает изменения, тесты идут отдельно без доступа к секретам. Пришлю отчёт.';
    }
    if (action === 'take') {
      if (!/^\d+$/.test(extra || '')) return { note: 'Сначала проверка.', buttons: [reviewButton(n)] };
      dispatch('factory-external.yml', '--repo', repo, '-f', 'action=take', '-f', `pr=${n}`, '-f', `run=${extra}`);
      return '▶ Переношу в ветку фабрики: Developer доделает, QA проверит, пришлю итог.';
    }
    if (action === 'extskip') {
      markOutside(n, { skip: true });
      return `⏸ Пропущено: PR остаётся открытым. Вернуться — /pr ${n}.`;
    }
    gh('pr', 'close', n, '--repo', repo, '--comment', 'Thank you for the contribution. It will not be merged into Mail Radar, so this pull request is closed.');
    return '✖ PR закрыт, автору написан короткий комментарий.';
  }
  if (action === 'auto') return n === '2' ? undoList() : setAuto(n === '1');
  if (action === 'undo' || action === 'undoyes') {
    if (n === '0') return 'Ничего не откатываю.';
    const list = undoRange(n, extra);
    if (!list.length) return 'Это уже откачено или список устарел: /auto.';
    if (action === 'undo') {
      return { note: `Откатить из master: ${list.map((p) => `«${p.title}»`).join(', ')}?`, buttons: [[`⚠️ Да, откатить: ${list.length}`, `undoyes:${n}:${extra}`], ['Не надо', 'undo:0']] };
    }
    // Needs no agent, so it does not wait for the Claude limit.
    lastRunUrl = gh('workflow', 'run', 'factory-rollback.yml', '--repo', repo, '-f', `prs=${list.map((p) => p.number).join(' ')}`).match(/https:\/\/\S+\/actions\/runs\/\d+/)?.[0];
    return '↩ Откатываю и проверяю тесты, пришлю итог.';
  }
  if (action === 'pm') return runPm(n === '1');
  if (action === 'qa') {
    const pr = ghJson('pr', 'view', n, '--repo', repo, '--json', 'state');
    if (pr.state !== 'OPEN') return `PR #${n} уже закрыт.`;
    dispatch('factory-qa.yml', '--repo', repo, '-f', `pr=${n}`);
    return `▶ QA снова проверяет PR #${n} в браузере, итог придёт сюда же.`;
  }
  if (action === 'resume') {
    const started = await resume({ force: true });
    return started ? `▶ Запущено снова: ${started.length}` : 'Паузы уже нет.';
  }
  if (action === 'rerun') {
    const run = ghJson('run', 'view', n, '--repo', repo, '--json', 'status,conclusion,name,url');
    if (run.status !== 'completed') return '⏳ Этот запуск уже идёт.';
    if (run.conclusion === 'success') return '✅ Этот запуск уже прошёл.';
    // Docs commits straight to master: re-running its failed publish job replays the old diff and hits the same
    // conflict, so a new run starts on the current master with the same reason.
    const { path: workflow, display_title: title } = ghJson('api', `repos/${repo}/actions/runs/${n}`);
    if (workflow.endsWith('/factory-docs.yml')) {
      const reason = title.replace(/^Docs\s*/, '');
      dispatch('factory-docs.yml', '--repo', repo, ...(reason && reason !== 'on schedule' ? ['-f', `reason=${reason}`] : []));
      return `▶ Docs запущен заново на свежем master${reason && reason !== 'on schedule' ? `: ${reason}` : ''}.`;
    }
    gh('run', 'rerun', n, '--failed', '--repo', repo);
    lastRunUrl = run.url;
    return `▶ Перезапущено: ${run.name}`;
  }
  if (action === 'brief' || action === 'briefclose') {
    if (!isBrief(n)) return `${BRIEF_MARK}${n} уже закрыт.`;
    if (action === 'briefclose') {
      gh('issue', 'close', n, '--repo', repo, '--reason', 'not planned', '--comment', 'Cancelled by the owner.');
      return '✖ Бриф отменён.';
    }
    runBrief({ issue: n, decide: 'true' });
    return '▶ PM выбирает разумное по открытым вопросам и пишет требования.';
  }
  if (action === 'stop') {
    const run = ghJson('api', `repos/${repo}/actions/runs/${n}`);
    // By the file: a run-name replaces run.name in the API.
    if (!/\/factory-[\w-]+\.yml$/.test(String(run.path).split('@')[0])) return 'Это не запуск фабрики.';
    if (run.status === 'completed') return 'Запуск уже закончился.';
    // Before the cancel: its report must not promise a repeat.
    try { stopped(run.display_title); } catch (error) { console.log(`::warning::Auto mode: ${String(error.message).split('\n')[0]}`); }
    gh('run', 'cancel', n, '--repo', repo);
    return '⏹ Останавливаю запуск: ветка и PR остаются как есть, задачу можно запустить снова.';
  }
  if (action === 'reopen') {
    const issue = ghJson('issue', 'view', n, '--repo', repo, '--json', 'labels,author,state');
    if (!isBot(issue.author) || !issue.labels.some((l) => l.name === 'feature-proposal')) return `#${n}: не предложение фабрики.`;
    const drop = issue.labels.map((l) => l.name).filter((name) => name === 'rejected' || name.startsWith('rejected:'));
    if (issue.state !== 'OPEN') gh('issue', 'reopen', n, '--repo', repo);
    if (drop.length) gh('issue', 'edit', n, '--repo', repo, ...drop.flatMap((name) => ['--remove-label', name]));
    return { note: '↩ Предложение снова открыто.', buttons: proposalButtons(n) };
  }
  if (action === 'why') {
    if (!rejectReasons[extra]) return 'Неизвестная причина.';
    const issue = ghJson('issue', 'view', n, '--repo', repo, '--json', 'labels,author');
    if (!isBot(issue.author) || !issue.labels.some((l) => l.name === 'rejected')) return `#${n}: не отклонённое предложение фабрики.`;
    const label = `rejected:${extra}`;
    gh('label', 'create', label, '--repo', repo, '--color', 'cccccc', '--description', `Rejected: ${extra}`, '--force');
    const old = issue.labels.map((l) => l.name).filter((name) => name.startsWith('rejected:') && name !== label);
    gh('issue', 'edit', n, '--repo', repo, '--add-label', label, ...old.flatMap((name) => ['--remove-label', name]));
    return { note: `Причина: ${rejectReasons[extra]}.`, buttons: [['Вернуть', `reopen:${n}`]] };
  }
  if (action === 'impl' || action === 'reject' || action === 'plan' || action === 'replan' || action === 'later' || action === 'retry'
    || action === 'qfirst' || action === 'qnow' || action === 'qdrop') {
    const issue = ghJson('issue', 'view', n, '--repo', repo, '--json', 'state,labels,author,body');
    const labels = issue.labels.map((l) => l.name);
    if (!isBot(issue.author) || !labels.includes('feature-proposal')) return `#${n}: не предложение фабрики.`;
    if (issue.state !== 'OPEN') return `#${n}: issue уже закрыта.`;
    if (action.startsWith('q')) {
      if (!tasks().includes(Number(n))) return `#${n}: уже не в очереди.`;
      if (action === 'qdrop') {
        gh('issue', 'edit', n, '--repo', repo, '--remove-label', 'accepted');
        dequeue(n);
        return { note: '↩ Убрано из очереди.', buttons: proposalButtons(n) };
      }
      if (action === 'qfirst') {
        enqueue(n, { first: true });
        return queued(n, issue);
      }
      const base = missingBase(issue);
      if (base) return { note: `Пока нельзя: задача опирается на #${base.number}, он ещё не влит.`, buttons: queueButtons(n, needsPlan(issue)) };
      if (needsPlan(issue)) return { note: 'Вне очереди нельзя: задаче сначала нужен план, он пишется в свою очередь.', buttons: queueButtons(n, true) };
      dispatch('factory-implement.yml', '--repo', repo, '-f', `issue=${n}`);
      dequeue(n);
      return '▶ Реализация запущена вне очереди, пришлю PR. Если он разойдётся с другим PR, конфликт разберёт Developer при слиянии.';
    }
    if (action === 'reject' || action === 'later') dequeue(n);
    if (action === 'reject') {
      gh('issue', 'edit', n, '--repo', repo, '--add-label', 'rejected', '--remove-label', 'accepted');
      gh('issue', 'close', n, '--repo', repo, '--reason', 'not planned');
      // The reason is a label the PM reads in .factory/proposals.json and the weekly summary counts.
      return { note: '✖ Отклонено. Почему?', buttons: [Object.entries(rejectReasons).map(([key, label]) => [label, `why:${n}:${key}`]), [['Вернуть', `reopen:${n}`]]] };
    }
    if (action === 'plan' || action === 'replan') {
      if (!labels.includes('accepted') || labels.includes('plan-approved')) return `#${n}: план здесь не нужен.`;
      if (action === 'replan') {
        if (!needsPlan(issue)) return `#${n}: план здесь не нужен.`;
        enqueue(n, { first: true });
        return queued(n, issue);
      }
      if (!hasPlan(n)) return `#${n}: плана в issue нет.`;
      gh('label', 'create', 'plan-approved', '--repo', repo, '--color', '0e8a16', '--description', 'The owner approved the plan', '--force');
      gh('issue', 'edit', n, '--repo', repo, '--add-label', 'plan-approved');
      enqueue(n);
      return queued(n, issue);
    }
    if (action === 'later') {
      gh('label', 'create', 'deferred', '--repo', repo, '--color', 'bfd4f2', '--description', 'Postponed by the owner', '--force');
      gh('issue', 'edit', n, '--repo', repo, '--add-label', 'deferred', ...(labels.includes('accepted') ? ['--remove-label', 'accepted'] : []));
      return '⏸ Отложено. Вернуться к нему — /list, кнопка «Отложенное».';
    }
    const place = tasks().indexOf(Number(n)) + 1;
    if (place && action !== 'retry') return { note: `#${n}: уже в очереди, ${place}-я.`, buttons: queueButtons(n, needsPlan(issue)) };
    if (labels.includes('accepted') && action !== 'retry') return `#${n}: уже в работе. Если реализация закончилась ничем, под её итогом есть «Повторить».`;
    gh('issue', 'edit', n, '--repo', repo, '--add-label', 'accepted', ...(labels.includes('deferred') ? ['--remove-label', 'deferred'] : []),
      // Taken by the owner: the auto mode does not merge it.
      ...(action === 'impl' && labels.includes('auto') ? ['--remove-label', 'auto'] : []));
    // «Повторить» keeps its turn: the task goes to the front.
    enqueue(n, { first: action === 'retry' });
    return queued(n, issue);
  }
  if (action === 'merge' || action === 'resolve' || action === 'rework' || action === 'closeyes' || action === 'preview') {
    const pr = ghJson('pr', 'view', n, '--repo', repo, '--json', 'state,headRefName,author');
    if (!isBot(pr.author) || !pr.headRefName.startsWith('factory/')) return `PR #${n}: не PR фабрики.`;
    if (pr.state !== 'OPEN') return `PR #${n}: уже ${pr.state === 'MERGED' ? 'влит' : 'закрыт'}.`;
    if (action === 'closeyes') {
      gh('pr', 'close', n, '--repo', repo, '--delete-branch', '--comment', 'Rejected from Telegram.');
      // Without this the task stays «accepted» with no PR: hidden from /list and refused by «Сделать».
      const issue = pr.headRefName.match(/^factory\/issue-(\d+)$/)?.[1];
      if (!issue) return '✖ PR закрыт.';
      // Taken from another person: their PR stays open until the owner decides on it too.
      const outside = outsideOf(ghJson('issue', 'view', issue, '--repo', repo, '--json', 'body').body);
      if (outside) {
        gh('issue', 'close', issue, '--repo', repo, '--reason', 'not planned');
        return { note: `✖ PR фабрики закрыт. Исходный PR #${outside.pr} ещё открыт.`, buttons: [[reviewButton(outside.pr, 'Проверить снова')], leaveButtons(outside.pr)] };
      }
      gh('issue', 'edit', issue, '--repo', repo, '--remove-label', 'accepted');
      return { note: `✖ PR закрыт. Что с предложением #${issue}?`, buttons: [[['Сделать заново', `impl:${issue}`], ['Отложить', `later:${issue}`]], [['Отклонить совсем', `reject:${issue}`]]] };
    }
    // The Mac's launchd agent (mac/factory-preview.mjs) opens PRs with this label in a sandbox and removes the label after.
    if (action === 'preview') {
      gh('label', 'create', 'preview', '--repo', repo, '--color', 'd4c5f9', '--description', 'Open on the owner\'s Mac for a check', '--force');
      gh('pr', 'edit', n, '--repo', repo, '--add-label', 'preview');
      return { note: '🖥 Открою на Mac в течение минуты, если он включён. Закроешь окно — превью уберётся. Увидишь проблему — жми «✍️ Что не так».', buttons: [[['Влить в master', `merge:${n}`], ['Отклонить', `close:${n}`]], [askButton(n)]] };
    }
    if (action === 'rework') {
      dispatch('factory-rework.yml', '--repo', repo, '-f', `pr=${n}`);
      return '▶ Developer дорабатывает по замечаниям QA, затем QA проверит заново.';
    }
    // Merging and resolving run in factory-merge.yml: the branch is first updated with master and checked again.
    dispatch('factory-merge.yml', '--repo', repo, '-f', `pr=${n}`, '-f', `action=${action}`);
    const next = action === 'merge' && nextTask();
    return action === 'merge' ? `⏳ Обновляю с master, проверяю и вливаю.${next ? ` Дальше по очереди: ${next}.` : ''}` : '▶ Агент разбирает конфликт, пришлю итог.';
  }
  return 'Неизвестная кнопка.';
}

const listenUntil = Number(process.env.LISTEN_UNTIL || 0) * 1000;
// The menu and the profile are set by the first, short pass of each poll.
if (!listenUntil) await setProfile();
async function setProfile() {
  // The bot's command menu; /docs, /gist, /usage, /pm and /pmux still work when typed. Repeating it is harmless and keeps it in place.
  await tg('setMyCommands', { commands: [
    { command: 'status', description: 'Что решить и что в работе' },
    { command: 'list', description: 'Решения по одному, с кнопками' },
    { command: 'task', description: 'Задача для PM' },
    { command: 'ideas', description: 'Новые предложения от PM' },
    { command: 'pr', description: 'Чужие PR: проверить и взять' },
    { command: 'auto', description: 'Авторежим или ручной, откат' },
  ] }).catch(() => {});
  // The bot's name and texts in its profile and in an empty chat; set only when they differ, so polls stay cheap.
  const PROFILE = {
    name: 'Фабрика Mail Radar',
    short_description: 'Агенты Claude делают Mail Radar, ты решаешь кнопками: задачи, предложения, проверки, слияния.',
    description: 'Здесь агенты Claude присылают предложения и готовые изменения Mail Radar, а ты решаешь кнопками.\n\n📊 /status — что решить и что в работе\n📋 /list — решения по одному\n🧭 /task или просто текст — задача для PM\n💡 /ideas — новые предложения\n\nОтвет на моё сообщение — уточнение или доработка.',
  };
  for (const [field, value] of Object.entries(PROFILE)) {
    const method = field === 'name' ? 'Name' : field === 'short_description' ? 'ShortDescription' : 'Description';
    const current = await tg(`getMy${method}`).catch(() => ({}));
    if (current[field] !== value) await tg(`setMy${method}`, { [field]: value }).catch((error) => console.log(`::warning::${method}: ${error.message}`));
  }
  // Commands typed to the bot: /pm runs the PM now, /docs the Docs worker; anything else from the owner gets the list of commands.
}

async function onMessage(message) {
  listed = null;
  // «… pinned a message» after /status says nothing new.
  if (message.pinned_message && message.from?.is_bot) return void await tg('deleteMessage', { chat_id: message.chat.id, message_id: message.message_id }).catch(() => {});
  if (String(message.from?.id) !== owner) return;
  const typed = String(message.text || message.caption || '').trim();
  if (!typed) {
    // The other pictures of an album have no caption, and service messages (a pin) have nothing to answer.
    const what = message.voice || message.audio || message.video_note ? 'Голосовые я не понимаю: надиктуй текст через микрофон на клавиатуре.'
      : message.photo && !message.media_group_id ? 'Картинки я не читаю: опиши словами, что нужно.'
      : message.sticker || message.document || message.video ? 'Понимаю только текст: опиши словами, что нужно.' : null;
    if (what) await tg('sendMessage', { chat_id: message.chat.id, text: what, disable_notification: true });
    return;
  }
  const text = WORDS[typed] || typed;
  const command = text.split(/[\s@]/)[0];
  const replyTo = message.reply_to_message?.from?.is_bot ? String(message.reply_to_message.text || '') : '';
  // A reply to a message about a PR: the owner's own request for a rework.
  const { brief: briefNumber, pr: prNumber, issue: issueNumber, outside: outsideNumber } = replyTarget(replyTo);
  const task = command === '/task' ? text.replace(/^\/task(@\S+)?\s*/, '') : replyTo.startsWith(NEW_TASK) ? text : null;
  let note;
  let buttons;
  try {
    if (task === '') {
      // Telegram opens the reply field by itself: the task is simply typed as the answer.
      await tg('sendMessage', { chat_id: message.chat.id, text: `${NEW_TASK}: опиши, что нужно, ответом на это сообщение.`, reply_markup: { force_reply: true, input_field_placeholder: 'Что нужно сделать' } });
      return;
    }
    const result = task ? (runBrief({ task }), '▶ PM изучает задачу: пришлёт вопросы или готовые требования.')
      : briefNumber && !text.startsWith('/') ? answerBrief(briefNumber, text)
      : prNumber && !text.startsWith('/') ? askRework(prNumber, text)
      : issueNumber && !text.startsWith('/') ? addNote(issueNumber, text)
      : outsideNumber && !text.startsWith('/') ? noteOutside(outsideNumber, text)
      : command === '/pr' ? await sendOutside(text.match(/^\/pr(?:@\S+)?\s+#?(\d+)/)?.[1])
      : command === '/ideas' ? askIdeas() : command === '/pm' ? runPm() : command === '/pmux' ? runPm(true) : command === '/docs' ? runDocs()
      : command === '/gist' ? requestGist()
      : command === '/auto' ? autoCard()
      : command === '/status' ? await sendStatus()
      : command === '/list' ? await sendList()
      : command === '/usage' ? await sendUsage()
      : text.startsWith('/') ? HELP
      : (await offerTask(message), null);
    ({ note, buttons } = typeof result === 'object' && result ? result : { note: result });
  } catch (error) {
    note = `Не получилось: ${String(error.message).split('\n')[0].slice(0, 150)}`;
  }
  note = await flushDeferred(note);
  // The run's log is public: the owner's words are not printed.
  console.log(`${message.from.id} ${task !== null ? '/task' : briefNumber ? `answer to brief #${briefNumber}` : command.startsWith('/') ? command : 'text'}: ${note}`);
  if (note) await tg('sendMessage', { chat_id: message.chat.id, text: note, disable_notification: true, ...(note === HELP ? { reply_markup: KEYBOARD } : buttons ? { reply_markup: inlineKeyboard(buttons) } : {}) });
}
async function turnPage(query, place, key) {
  // The answer first: reading what waits takes a few seconds.
  await tg('answerCallbackQuery', { callback_query_id: query.id }).catch(() => {});
  const page = listPage(key, place);
  await tg('editMessageText', { chat_id: query.message.chat.id, message_id: query.message.message_id, parse_mode: 'HTML', disable_web_page_preview: true,
    text: page.message.html, ...(page.buttons.length ? { reply_markup: inlineKeyboard(page.buttons) } : {}) })
    .catch((error) => { if (!/not modified/.test(error.message)) throw error; });
}
// Rejecting a PR deletes its branch for good (another person's PR gets a public comment), so «Отклонить» first turns into
// the button that does it; the rest stays.
async function confirmClose(query, number, outside = false) {
  await tg('answerCallbackQuery', { callback_query_id: query.id, text: outside ? 'PR закроется, автор получит комментарий. Чтобы подтвердить, нажми ещё раз.' : 'Ветка с кодом удалится насовсем. Чтобы подтвердить, нажми ещё раз.' }).catch(() => {});
  const pages = pagesOf(query.message);
  const rows = (query.message.reply_markup?.inline_keyboard || [])
    .map((row) => (pages.includes(row) ? row : row.filter((b) => b.callback_data !== query.data))).filter((row) => row.length);
  await tg('editMessageReplyMarkup', { chat_id: query.message.chat.id, message_id: query.message.message_id,
    reply_markup: { inline_keyboard: [...rows.filter((row) => !pages.includes(row)), ...inlineKeyboard([[`⚠️ Точно отклонить PR #${number}`, `${outside ? 'extcloseyes' : 'closeyes'}:${number}`]]).inline_keyboard, ...pages] } });
}
// «Что не так»: opens the reply field under a message that names the PR; the answer goes to askRework. The pressed message
// keeps its buttons: the owner may change their mind.
async function askWhatIsWrong(query, number) {
  await tg('answerCallbackQuery', { callback_query_id: query.id }).catch(() => {});
  const say = (text, more) => tg('sendMessage', { chat_id: query.message.chat.id, text, disable_notification: true, ...more });
  try {
    const { state } = ghJson('pr', 'view', number, '--repo', repo, '--json', 'state');
    if (state !== 'OPEN') return await say(`PR #${number} уже ${state === 'MERGED' ? 'влит' : 'закрыт'}.`);
    const { issue, title } = taskOf({ pr: number });
    // replyTarget() finds the PR by these two lines.
    await say(`✍️ Что не так${title ? `: ${title}` : ` · PR #${number}`}\n${taskNumbers(issue, number)}\n\nОпиши ответом на это сообщение, что исправить: Developer доработает, QA проверит заново. PR виден всем: личного не пиши.`,
      { reply_parameters: { message_id: query.message.message_id, allow_sending_without_reply: true }, reply_markup: { force_reply: true, input_field_placeholder: 'Что исправить' } });
  } catch (error) {
    await say(`Не получилось: ${String(error.message).split('\n')[0].slice(0, 150)}`).catch(() => {});
  }
}
// «Добавить доработки» under an outside PR: the same, but the answer goes to noteOutside.
async function askNotes(query, number) {
  const taken = takenPr(number);
  if (taken) return askWhatIsWrong(query, String(taken));
  await tg('answerCallbackQuery', { callback_query_id: query.id }).catch(() => {});
  const p = viewOutside(number);
  const no = refusal(p);
  // replyTarget() finds the PR by the second line.
  await tg('sendMessage', { chat_id: query.message.chat.id, disable_notification: true,
    text: no || `✍️ Доработки: ${shorten(p.title, 120)}\n${outsideSubtitle(p)}\n\nОпиши ответом на это сообщение, что изменить: Developer сделает это после «Взять в фабрику». Текст виден всем на GitHub: личного не пиши.`,
    ...(no ? {} : { reply_parameters: { message_id: query.message.message_id, allow_sending_without_reply: true }, reply_markup: { force_reply: true, input_field_placeholder: 'Что изменить' } }) });
}
async function onPress(query) {
  const mine = String(query.from.id) === owner;
  const [action, number, extra] = String(query.data || '').split(':');
  if (mine && query.message && action === 'list') return turnPage(query, Number(number), extra);
  if (mine && query.message && action === 'close') return confirmClose(query, number);
  if (mine && query.message && action === 'extclose') return confirmClose(query, number, true);
  if (mine && query.message && action === 'extask') return askNotes(query, number);
  if (mine && query.message && action === 'ask') return askWhatIsWrong(query, number);
  listed = null;
  let note;
  let buttons;
  lastRunUrl = undefined;
  try {
    const result = mine ? await handle(action, Number(number), extra, query.message) : null;
    ({ note, buttons } = typeof result === 'object' && result ? result : { note: result });
    note = await flushDeferred(note);
  } catch (error) {
    note = `Не получилось: ${String(error.message).split('\n')[0].slice(0, 150)}`;
  }
  console.log(`${query.from.id} ${query.data}: ${note ?? 'ignored (not the owner)'}`);
  // A proposal sent before threads existed: the pressed message becomes the start of its thread.
  const pages = pagesOf(query.message);
  if (mine && query.message && !pages.length && ['impl', 'plan', 'replan'].includes(action)) {
    try {
      const { body } = ghJson('issue', 'view', String(number), '--repo', repo, '--json', 'body');
      if (!parseTg(body).root) saveTg(number, { root: query.message.message_id });
    } catch (error) { console.log(`::warning::Thread of #${number}: ${error.message}`); }
  }
  // An old press can no longer be answered; the edited message is what matters.
  await tg('answerCallbackQuery', { callback_query_id: query.id, text: (note ?? '').slice(0, 200) }).catch(() => {});
  // The status keeps its text and its other buttons: the result comes as a message, and only the pressed button goes away
  // (the next refresh of the pin rebuilds them all).
  if (mine && String(query.message?.text || '').includes(STATUS_MARK)) {
    if (action === 'cards') return;
    await send(`${number === '0' ? '' : `#${number}: `}${note}`, buttons, { silent: true });
    const rows = (query.message.reply_markup?.inline_keyboard || []).filter((row) => row.every((b) => b.callback_data !== query.data));
    await tg('editMessageReplyMarkup', { chat_id: query.message.chat.id, message_id: query.message.message_id, reply_markup: { inline_keyboard: rows } })
      .catch((error) => console.log(`::warning::${error.message}`));
    return;
  }
  if (mine && query.message) {
    // «⏳ 13:47 · note · запуск»: when the press was taken, what happened, and a link to the started run.
    // In a message about a queued task the new note replaces the old one.
    const known = cardOf(query.message.message_id);
    const base = known || { text: query.message.text, entities: query.message.entities || [] };
    const head = `${base.text}\n\n⏳ ${clock()} · ${note}`;
    const link = lastRunUrl ? ' · запуск' : '';
    const entities = [...base.entities,
      ...(lastRunUrl ? [{ type: 'text_link', offset: head.length + 3, length: 'запуск'.length, url: lastRunUrl }] : [])];
    await tg('editMessageText', {
      chat_id: query.message.chat.id,
      message_id: query.message.message_id,
      text: head + link,
      // The original bold titles and links are kept: the note is appended after them, so their offsets stay valid.
      ...(entities.length ? { entities } : {}),
      disable_web_page_preview: true,
      // Without reply_markup Telegram removes the old buttons, so a decision cannot be pressed twice.
      // A list keeps its pages, so the next item is one press away.
      ...(buttons || pages.length ? { reply_markup: { inline_keyboard: [...(buttons ? inlineKeyboard(buttons).inline_keyboard : []), ...pages] } } : {}),
    }).catch((error) => console.log(`::warning::${error.message}`));
    // A list shows other tasks later, so the queue does not keep its text current.
    if (!pages.length && /^(impl|retry|plan|replan|q\w+)$/.test(action) && tasks().includes(Number(number))) track({ task: Number(number), id: query.message.message_id, ...base, note });
    else if (known) untrack(known.id);
  }
}
// Each update is confirmed before it is handled: a press lost to a crash can be repeated, a task run twice cannot be undone.
do {
  // Telegram holds the request until something comes or the timeout ends.
  const timeout = Math.max(0, Math.min(25, Math.floor((listenUntil - Date.now()) / 1000)));
  const updates = await tg('getUpdates', { timeout, allowed_updates: ['callback_query', 'message'] });
  for (const update of updates) {
    await tg('getUpdates', { offset: update.update_id + 1, limit: 1, timeout: 0 });
    try {
      if (update.message) await onMessage(update.message);
      else if (update.callback_query) await onPress(update.callback_query);
    } catch (error) { console.log(`::warning::Update ${update.update_id}: ${error.message}`); }
  }
} while (listenUntil - Date.now() > 1000);
