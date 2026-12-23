// Reads Telegram button presses and acts on them. Only presses by the owner (TELEGRAM_CHAT_ID) count:
// anyone can find the bot and press a button in a forwarded message.
import { repo, owner, tg, gh, ghJson } from './telegram.mjs';

const isBot = (author) => author?.is_bot && author.login === 'app/github-actions';

const runDocs = () => {
  gh('workflow', 'run', 'factory-docs.yml', '--repo', repo, '-f', 'reason=telegram');
  return '▶ Docs запущен: обновлю документы, скриншоты и гайды агентов и пришлю итог.';
};

const runPm = () => {
  gh('workflow', 'run', 'pm-daily.yml', '--repo', repo);
  return '▶ PM запущен: два новых предложения придут минут через 3–5.';
};

async function handle(action, number) {
  const n = String(number);
  if (action === 'pm') return runPm();
  if (action === 'impl' || action === 'reject') {
    const issue = ghJson('issue', 'view', n, '--repo', repo, '--json', 'state,labels,author');
    const labels = issue.labels.map((l) => l.name);
    if (!isBot(issue.author) || !labels.includes('feature-proposal')) return `#${n}: не предложение фабрики.`;
    if (issue.state !== 'OPEN') return `#${n}: issue уже закрыта.`;
    if (action === 'reject') {
      gh('issue', 'edit', n, '--repo', repo, '--add-label', 'rejected', '--remove-label', 'accepted');
      gh('issue', 'close', n, '--repo', repo, '--reason', 'not planned');
      return '✖ Отклонено.';
    }
    if (labels.includes('accepted')) return `#${n}: уже в работе (чтобы запустить заново, сними метку accepted).`;
    gh('issue', 'edit', n, '--repo', repo, '--add-label', 'accepted');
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
  { command: 'pm', description: 'Запустить PM: два новых предложения' },
  { command: 'docs', description: 'Обновить документы, скриншоты и гайды агентов' },
] }).catch(() => {});
const updates = await tg('getUpdates', { timeout: 0, allowed_updates: ['callback_query', 'message'] });
// Commands typed to the bot: /pm runs the PM now, /docs the Docs worker; anything else from the owner gets the list of commands.
for (const { message } of updates) {
  if (!message || String(message.from?.id) !== owner) continue;
  const command = String(message.text || '').trim().split(/[\s@]/)[0];
  let note;
  try {
    note = command === '/pm' ? runPm() : command === '/docs' ? runDocs()
      : 'Команды:\n/pm — запустить PM сейчас (два новых предложения)\n/docs — обновить документы, скриншоты и гайды агентов';
  } catch (error) {
    note = `Не получилось: ${String(error.message).split('\n')[0].slice(0, 150)}`;
  }
  console.log(`${message.from.id} ${command}: ${note}`);
  await tg('sendMessage', { chat_id: message.chat.id, text: note });
}
for (const { callback_query: query } of updates) {
  if (!query) continue;
  const mine = String(query.from.id) === owner;
  const [action, number] = String(query.data || '').split(':');
  let note;
  try {
    note = mine ? await handle(action, Number(number)) : null;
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
      disable_web_page_preview: true,
    }).catch((error) => console.log(`::warning::${error.message}`));
  }
}
// Confirm the handled updates so the next poll does not see them again.
if (updates.length) await tg('getUpdates', { offset: updates.at(-1).update_id + 1, timeout: 0 });
