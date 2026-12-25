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

// A structured message: a bold title, a muted subtitle, an optional paragraph, titled sections of bullet lines and
// a link at the end. Every value is escaped, so model text cannot break the HTML. Empty parts are left out.
export const esc = (text) => String(text ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const plain = (text) => String(text ?? '').replace(/\*\*|__|`/g, '').trim();
export function card({ title, subtitle, text, sections = [], link, note }) {
  const parts = [`<b>${esc(title)}</b>${subtitle ? `\n<i>${esc(subtitle)}</i>` : ''}`];
  if (plain(text)) parts.push(esc(plain(text)));
  for (const { title: heading, lines = [], numbered } of sections) {
    const items = lines.map(plain).filter(Boolean);
    if (items.length) parts.push(`${heading ? `<b>${esc(heading)}</b>\n` : ''}${items.map((line, i) => `${numbered ? `${i + 1}.` : '•'} ${esc(line)}`).join('\n')}`);
  }
  if (note) parts.push(esc(plain(note)));
  if (link) parts.push(`<a href="${esc(link[1])}">${esc(link[0])}</a>`);
  return { html: parts.join('\n\n').slice(0, 4000) };
}

export function send(text, buttons, { silent = !buttons } = {}) {
  if (!hasTelegram()) return console.log('::warning::Telegram secrets are not set, message skipped');
  return tg('sendMessage', {
    chat_id: owner,
    ...(typeof text === 'object' ? { text: text.html, parse_mode: 'HTML' } : { text }),
    disable_web_page_preview: true,
    // Only what waits for a decision makes a sound.
    disable_notification: silent,
    ...(buttons ? { reply_markup: { inline_keyboard: [buttons.map(([label, data]) => ({ text: label, callback_data: data }))] } } : {}),
  });
}

// Sends up to 10 local pictures as one album; each item is { file, caption }.
export async function sendPhotos(items) {
  if (!hasTelegram() || !items.length) return;
  const { readFile } = await import('node:fs/promises');
  const form = new FormData();
  form.append('chat_id', owner);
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
export const proposalButtons = (issue) => [['Сделать', `impl:${issue}`], ['Отклонить', `reject:${issue}`]];

// Why a proposal was rejected: label `rejected:<key>`, read by the PM and the weekly summary.
export const rejectReasons = { 'not-needed': 'не нужно', exists: 'уже есть', 'too-big': 'слишком большое', other: 'другое' };

// Bot messages about a brief start with this mark and the issue number; a reply to such a message is the owner's answer.
export const BRIEF_MARK = 'Бриф #';

// Russian title and summary of a proposal, kept by the publish step in a hidden block at the end of the issue body.
export const RU_MARK = 'factory-ru';
export const ruBlock = (title, summary) => `<!-- ${RU_MARK} ${JSON.stringify({ title, summary }).replace(/--/g, '\\u002d\\u002d')} -->`;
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
    return { issue: String(issue), title: ru.title || title, summary: ru.summary };
  } catch (error) {
    console.log(`::warning::Task of ${issue || `PR #${pr}`}: ${String(error.message).split('\n')[0]}`);
    return { issue: issue ? String(issue) : undefined };
  }
}
// «предложение #22 · PR #24» under a task's title.
export const taskNumbers = (issue, pr) => [issue && `предложение #${issue}`, pr && `PR #${pr}`].filter(Boolean).join(' · ');
