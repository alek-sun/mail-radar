// Keeps one pinned message in the owner's chat with the factory status, refreshed by every Telegram poll; /status moves it
// to the end of the chat. The pinned message itself is the only state: Telegram returns it with getChat.
import { pathToFileURL } from 'node:url';
import { owner, tg, hasTelegram, inlineKeyboard } from './telegram.mjs';
import { collect, statusCard, statusButtons, STATUS_MARK, LEGACY_TITLE } from './factory-status.mjs';

// `move`: a new message takes the place of the pinned one, so the chat never holds a stale copy.
export async function pinStatus({ move = false } = {}) {
  const status = collect();
  const { html } = statusCard(status);
  const buttons = statusButtons(status);
  const message = { chat_id: owner, text: html, parse_mode: 'HTML', disable_web_page_preview: true, ...(buttons ? { reply_markup: inlineKeyboard(buttons) } : {}) };
  const pinned = (await tg('getChat', { chat_id: owner })).pinned_message;
  const text = String(pinned?.text || '');
  const old = pinned?.from?.is_bot && (text.includes(STATUS_MARK) || text.startsWith(LEGACY_TITLE)) ? pinned.message_id : null;
  if (old && !move) {
    // Telegram refuses an edit that changes nothing; the time line changes every minute anyway.
    await tg('editMessageText', { ...message, message_id: old }).catch((error) => { if (!/not modified/.test(error.message)) throw error; });
    return;
  }
  const sent = await tg('sendMessage', { ...message, disable_notification: true });
  await tg('pinChatMessage', { chat_id: owner, message_id: sent.message_id, disable_notification: true });
  if (!old) return;
  try { await tg('deleteMessage', { chat_id: owner, message_id: old }); } catch {
    // Telegram does not let a bot delete a message older than 48 hours: that one only loses its text and buttons.
    for (const [method, more] of [['unpinChatMessage', {}], ['editMessageText', { text: '⬇️ Статус переехал ниже.' }]]) {
      await tg(method, { chat_id: owner, message_id: old, ...more }).catch((error) => console.log(`::warning::Old status: ${error.message}`));
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href && hasTelegram()) await pinStatus();
