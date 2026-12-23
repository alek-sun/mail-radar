// Telegram Bot API and gh helpers shared by the factory scripts.
import { execFileSync } from 'node:child_process';

export const repo = process.env.GITHUB_REPOSITORY;
export const owner = process.env.TELEGRAM_CHAT_ID;

export const hasTelegram = () => Boolean(process.env.TELEGRAM_BOT_TOKEN && owner);

export async function tg(method, payload = {}) {
  const res = await fetch(`https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/${method}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!data.ok) throw new Error(`Telegram ${method}: ${data.description || res.status}`);
  return data.result;
}

export function send(text, buttons) {
  if (!hasTelegram()) return console.log('::warning::Telegram secrets are not set, message skipped');
  return tg('sendMessage', {
    chat_id: owner,
    text,
    disable_web_page_preview: true,
    ...(buttons ? { reply_markup: { inline_keyboard: [buttons.map(([label, data]) => ({ text: label, callback_data: data }))] } } : {}),
  });
}

export const gh = (...args) => execFileSync('gh', args, { encoding: 'utf8' }).trim();
export const ghJson = (...args) => JSON.parse(gh(...args));

// Buttons under a proposal: implement it in the cloud or reject it.
export const proposalButtons = (issue) => [['Сделать', `impl:${issue}`], ['Отклонить', `reject:${issue}`]];
