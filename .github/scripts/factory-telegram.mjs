// Reads Telegram button presses and acts on them. Only presses by the owner (TELEGRAM_CHAT_ID) count:
// anyone can find the bot and press a button in a forwarded message.
import { repo, owner, tg, gh, ghJson, rejectReasons, BRIEF_MARK } from './telegram.mjs';

const isBot = (author) => author?.is_bot && author.login === 'app/github-actions';

const runDocs = () => {
  gh('workflow', 'run', 'factory-docs.yml', '--repo', repo, '-f', 'reason=telegram');
  return '▶ Docs запущен: обновлю документы, скриншоты и гайды агентов и пришлю итог.';
};

// Effort from the QA review in the issue body; an L proposal gets a plan before any code.
const effortOf = (body) => String(body || '').match(/effort: \*\*([SML])\*\*/)?.[1];
const hasPlan = (n) => ghJson('issue', 'view', n, '--repo', repo, '--json', 'comments').comments
  .some((c) => c.author?.login === 'github-actions' && c.body.startsWith('## Implementation plan'));

// A task for the PM: factory-brief.yml opens a brief issue and asks questions or writes requirements.
const NEW_TASK = 'Новая задача для PM';
const runBrief = (fields) => {
  gh('workflow', 'run', 'factory-brief.yml', '--repo', repo, ...Object.entries(fields).flatMap(([k, v]) => ['-f', `${k}=${v}`]));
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

const runPm = () => {
  gh('workflow', 'run', 'pm-daily.yml', '--repo', repo);
  return '▶ PM запущен: два новых предложения придут минут через 3–5.';
};

// Returns the note for the pressed message, or { note, buttons } when the message gets new buttons.
async function handle(action, number, extra) {
  const n = String(number);
  if (action === 'pm') return runPm();
  if (action === 'brief' || action === 'briefclose') {
    if (!isBrief(n)) return `${BRIEF_MARK}${n} уже закрыт.`;
    if (action === 'briefclose') {
      gh('issue', 'close', n, '--repo', repo, '--reason', 'not planned', '--comment', 'Cancelled by the owner.');
      return '✖ Бриф отменён.';
    }
    runBrief({ issue: n, decide: 'true' });
    return '▶ PM выбирает разумное по открытым вопросам и пишет требования.';
  }
  if (action === 'why') {
    if (!rejectReasons[extra]) return 'Неизвестная причина.';
    const issue = ghJson('issue', 'view', n, '--repo', repo, '--json', 'labels,author');
    if (!isBot(issue.author) || !issue.labels.some((l) => l.name === 'rejected')) return `#${n}: не отклонённое предложение фабрики.`;
    const label = `rejected:${extra}`;
    gh('label', 'create', label, '--repo', repo, '--color', 'cccccc', '--description', `Rejected: ${extra}`, '--force');
    const old = issue.labels.map((l) => l.name).filter((name) => name.startsWith('rejected:') && name !== label);
    gh('issue', 'edit', n, '--repo', repo, '--add-label', label, ...old.flatMap((name) => ['--remove-label', name]));
    return `Причина: ${rejectReasons[extra]}.`;
  }
  if (action === 'impl' || action === 'reject' || action === 'plan' || action === 'replan') {
    const issue = ghJson('issue', 'view', n, '--repo', repo, '--json', 'state,labels,author,body');
    const labels = issue.labels.map((l) => l.name);
    if (!isBot(issue.author) || !labels.includes('feature-proposal')) return `#${n}: не предложение фабрики.`;
    if (issue.state !== 'OPEN') return `#${n}: issue уже закрыта.`;
    if (action === 'reject') {
      gh('issue', 'edit', n, '--repo', repo, '--add-label', 'rejected', '--remove-label', 'accepted');
      gh('issue', 'close', n, '--repo', repo, '--reason', 'not planned');
      // The reason is a label the PM reads in .factory/proposals.json and the weekly summary counts.
      return { note: '✖ Отклонено. Почему?', buttons: Object.entries(rejectReasons).map(([key, label]) => [label, `why:${n}:${key}`]) };
    }
    if (action === 'plan' || action === 'replan') {
      if (!labels.includes('accepted') || labels.includes('plan-approved')) return `#${n}: план здесь не нужен.`;
      if (action === 'replan') {
        gh('workflow', 'run', 'factory-plan.yml', '--repo', repo, '-f', `issue=${n}`);
        return '▶ Developer пишет план заново.';
      }
      if (!hasPlan(n)) return `#${n}: плана в issue нет.`;
      gh('label', 'create', 'plan-approved', '--repo', repo, '--color', '0e8a16', '--description', 'The owner approved the plan', '--force');
      gh('issue', 'edit', n, '--repo', repo, '--add-label', 'plan-approved');
      gh('workflow', 'run', 'factory-implement.yml', '--repo', repo, '-f', `issue=${n}`);
      return '▶ План одобрен, реализация по нему запущена, пришлю PR.';
    }
    if (labels.includes('accepted')) return `#${n}: уже в работе (чтобы запустить заново, сними метку accepted).`;
    gh('issue', 'edit', n, '--repo', repo, '--add-label', 'accepted');
    if (effortOf(issue.body) === 'L') {
      gh('workflow', 'run', 'factory-plan.yml', '--repo', repo, '-f', `issue=${n}`);
      return '▶ Задача большая: Developer сначала пишет план, пришлю его на одобрение.';
    }
    gh('workflow', 'run', 'factory-implement.yml', '--repo', repo, '-f', `issue=${n}`);
    return '▶ Реализация запущена, пришлю PR.';
  }
  if (action === 'merge' || action === 'resolve' || action === 'rework' || action === 'close') {
    const pr = ghJson('pr', 'view', n, '--repo', repo, '--json', 'state,headRefName,author');
    if (!isBot(pr.author) || !pr.headRefName.startsWith('factory/')) return `PR #${n}: не PR фабрики.`;
    if (pr.state !== 'OPEN') return `PR #${n}: уже ${pr.state === 'MERGED' ? 'влит' : 'закрыт'}.`;
    if (action === 'close') {
      gh('pr', 'close', n, '--repo', repo, '--delete-branch', '--comment', 'Rejected from Telegram.');
      return '✖ PR закрыт.';
    }
    // factory-rework.yml itself refuses a third round.
    if (action === 'rework') {
      gh('workflow', 'run', 'factory-rework.yml', '--repo', repo, '-f', `pr=${n}`);
      return '▶ Developer дорабатывает по замечаниям QA, затем QA проверит заново.';
    }
    // Merging and resolving run in factory-merge.yml: the branch is first updated with master and checked again.
    gh('workflow', 'run', 'factory-merge.yml', '--repo', repo, '-f', `pr=${n}`, '-f', `action=${action}`);
    return action === 'merge' ? '⏳ Обновляю с master, проверяю и вливаю.' : '▶ Агент разбирает конфликт, пришлю итог.';
  }
  return 'Неизвестная кнопка.';
}

// The bot's command menu (/pm); repeating it is harmless and keeps it in place.
await tg('setMyCommands', { commands: [
  { command: 'task', description: 'Задача для PM: продумать и составить требования' },
  { command: 'pm', description: 'Запустить PM: два новых предложения' },
  { command: 'docs', description: 'Обновить документы, скриншоты и гайды агентов' },
] }).catch(() => {});
const updates = await tg('getUpdates', { timeout: 0, allowed_updates: ['callback_query', 'message'] });
// Commands typed to the bot: /pm runs the PM now, /docs the Docs worker; anything else from the owner gets the list of commands.
for (const { message } of updates) {
  if (!message || String(message.from?.id) !== owner) continue;
  const text = String(message.text || '').trim();
  const command = text.split(/[\s@]/)[0];
  const replyTo = message.reply_to_message?.from?.is_bot ? String(message.reply_to_message.text || '') : '';
  const briefNumber = replyTo.match(new RegExp(`${BRIEF_MARK}(\\d+)`))?.[1];
  const task = command === '/task' ? text.replace(/^\/task(@\S+)?\s*/, '') : replyTo.startsWith(NEW_TASK) ? text : null;
  let note;
  try {
    if (task === '') {
      // Telegram opens the reply field by itself: the task is simply typed as the answer.
      await tg('sendMessage', { chat_id: message.chat.id, text: `${NEW_TASK}: опиши, что нужно, ответом на это сообщение.`, reply_markup: { force_reply: true, input_field_placeholder: 'Что нужно сделать' } });
      continue;
    }
    note = task ? (runBrief({ task }), '▶ PM изучает задачу: пришлёт вопросы или готовые требования.')
      : briefNumber && !text.startsWith('/') ? answerBrief(briefNumber, text)
      : command === '/pm' ? runPm() : command === '/docs' ? runDocs()
      : 'Команды:\n/task — задача для PM: продумает и составит требования\n/pm — запустить PM сейчас (два новых предложения)\n/docs — обновить документы, скриншоты и гайды агентов\n\nНа вопросы PM отвечай ответом (reply) на его сообщение.';
  } catch (error) {
    note = `Не получилось: ${String(error.message).split('\n')[0].slice(0, 150)}`;
  }
  console.log(`${message.from.id} ${task !== null ? '/task' : briefNumber ? `answer to brief #${briefNumber}` : command}: ${note}`);
  await tg('sendMessage', { chat_id: message.chat.id, text: note });
}
for (const { callback_query: query } of updates) {
  if (!query) continue;
  const mine = String(query.from.id) === owner;
  const [action, number, extra] = String(query.data || '').split(':');
  let note;
  let buttons;
  try {
    const result = mine ? await handle(action, Number(number), extra) : null;
    ({ note, buttons } = typeof result === 'object' && result ? result : { note: result });
  } catch (error) {
    note = `Не получилось: ${String(error.message).split('\n')[0].slice(0, 150)}`;
  }
  console.log(`${query.from.id} ${query.data}: ${note ?? 'ignored (not the owner)'}`);
  // An old press can no longer be answered; the edited message is what matters.
  await tg('answerCallbackQuery', { callback_query_id: query.id, text: note ?? '' }).catch(() => {});
  if (mine && query.message) {
    await tg('editMessageText', {
      chat_id: query.message.chat.id,
      message_id: query.message.message_id,
      text: `${query.message.text}\n\n${note}`,
      // The original bold titles and links are kept: the note is appended after them, so their offsets stay valid.
      ...(query.message.entities ? { entities: query.message.entities } : {}),
      disable_web_page_preview: true,
      // Without reply_markup Telegram removes the old buttons, so a decision cannot be pressed twice.
      ...(buttons ? { reply_markup: { inline_keyboard: [buttons.map(([label, data]) => ({ text: label, callback_data: data }))] } } : {}),
    }).catch((error) => console.log(`::warning::${error.message}`));
  }
}
// Confirm the handled updates so the next poll does not see them again.
if (updates.length) await tg('getUpdates', { offset: updates.at(-1).update_id + 1, timeout: 0 });
