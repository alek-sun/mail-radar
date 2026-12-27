// Keeps one pinned message in the owner's chat with the factory status, refreshed by every Telegram poll.
// The pinned message itself is the only state: Telegram returns it with getChat.
import { owner, tg, hasTelegram, inlineKeyboard } from './telegram.mjs';
import { collect, statusCard, statusButtons, STATUS_MARK, LEGACY_TITLE } from './factory-status.mjs';

if (!hasTelegram()) process.exit(0);
const status = collect();
const { html } = statusCard(status);
const buttons = statusButtons(status);
const markup = buttons ? { reply_markup: inlineKeyboard(buttons) } : {};
const chat = await tg('getChat', { chat_id: owner });
const pinned = chat.pinned_message;
const text = String(pinned?.text || '');
if (pinned?.from?.is_bot && (text.includes(STATUS_MARK) || text.startsWith(LEGACY_TITLE))) {
  // Telegram refuses an edit that changes nothing; the time line changes every minute anyway.
  await tg('editMessageText', { chat_id: owner, message_id: pinned.message_id, text: html, parse_mode: 'HTML', disable_web_page_preview: true, ...markup })
    .catch((error) => { if (!/not modified/.test(error.message)) throw error; });
} else {
  const message = await tg('sendMessage', { chat_id: owner, text: html, parse_mode: 'HTML', disable_notification: true, ...markup });
  await tg('pinChatMessage', { chat_id: owner, message_id: message.message_id, disable_notification: true });
}
