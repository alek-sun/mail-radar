// Чистые функции интерфейса без DOM: их использует app.js и проверяет mail-helpers.test.js.

const dayMs = 86_400_000;

export function plural(count, one, few, many) {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

function startOfLocalDay(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function parseIsoDay(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ''));
  return match ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])) : null;
}

// Сколько календарных дней от сегодняшнего дня до даты события (YYYY-MM-DD). Прошедшие — отрицательные.
export function daysUntil(isoDay, now = new Date()) {
  const date = parseIsoDay(isoDay);
  if (!date) return null;
  return Math.round((date - startOfLocalDay(now)) / dayMs);
}

// «сегодня», «завтра», «через N дней». События дают только дату, поэтому «ближе 48 часов» — это сегодня и завтра.
export function eventCountdown(isoDay, now = new Date()) {
  const days = daysUntil(isoDay, now);
  if (days === null || days < 0) return null;
  const label = days === 0 ? 'сегодня' : days === 1 ? 'завтра' : `через ${days} ${plural(days, 'день', 'дня', 'дней')}`;
  return { days, label, soon: days <= 1 };
}

export function nearestUpcomingEvent(events, now = new Date()) {
  let nearest = null;
  for (const event of events || []) {
    const days = daysUntil(event?.date, now);
    if (days === null || days < 0) continue;
    if (!nearest || event.date < nearest.date) nearest = event;
  }
  return nearest;
}

// Время вида «10:00» или «9:30» в названии события. Точку не принимаем: «12.01» обычно дата.
export function extractEventTime(text) {
  const match = /(?:^|[^\d:])([01]?\d|2[0-3]):([0-5]\d)(?![\d:])/.exec(String(text || ''));
  return match ? { hours: Number(match[1]), minutes: Number(match[2]) } : null;
}

function compactDate(date) {
  return `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, '0')}${String(date.getDate()).padStart(2, '0')}`;
}

function compactDateTime(date) {
  return `${compactDate(date)}T${String(date.getHours()).padStart(2, '0')}${String(date.getMinutes()).padStart(2, '0')}00`;
}

// Ссылка, которая открывает Google Календарь с заполненным событием.
// Без времени — событие на весь день; со временем из названия — интервал на 1 час в часовом поясе календаря.
export function googleCalendarUrl(event, { details = '' } = {}) {
  const day = parseIsoDay(event?.date);
  if (!day || !event?.title) return '';
  const time = extractEventTime(event.title);
  let dates;
  if (time) {
    const start = new Date(day.getFullYear(), day.getMonth(), day.getDate(), time.hours, time.minutes);
    const end = new Date(start.getTime() + 60 * 60 * 1000);
    dates = `${compactDateTime(start)}/${compactDateTime(end)}`;
  } else {
    const next = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1);
    dates = `${compactDate(day)}/${compactDate(next)}`;
  }
  const params = [
    ['action', 'TEMPLATE'],
    ['text', event.title],
    ['dates', dates],
    ['details', details],
    ['location', event.location || '']
  ].filter(([key, value]) => value || key === 'action' || key === 'text' || key === 'dates');
  return `https://calendar.google.com/calendar/render?${params.map(([key, value]) => `${key}=${encodeURIComponent(value)}`).join('&')}`;
}

export const dayGroupLabels = { today: 'Сегодня', yesterday: 'Вчера', earlier: 'Ранее' };

export function dayGroupOf(value, now = new Date()) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'earlier';
  const days = Math.round((startOfLocalDay(now) - startOfLocalDay(date)) / dayMs);
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  return 'earlier';
}

// Разбивает уже отсортированный список на группы по дням, сохраняя порядок.
export function groupByDay(items, now = new Date()) {
  const groups = [];
  for (const item of items) {
    const key = dayGroupOf(item.date, now);
    const last = groups.at(-1);
    if (last?.key === key) last.items.push(item);
    else groups.push({ key, label: dayGroupLabels[key], items: [item] });
  }
  return groups;
}

// Unread mail is pinned to the top section; it leaves only when the pin set is rebuilt after a mail check.
export function updatePinnedNew(pinned, items, { reset = false, knownIds = null } = {}) {
  const unread = items.filter(item => item.isRead !== true).map(item => item.id);
  if (reset || !pinned) return new Set(unread);
  const present = new Set(items.map(item => item.id));
  const arrived = unread.filter(id => !knownIds || !knownIds.has(id));
  return new Set([...[...pinned].filter(id => present.has(id)), ...arrived]);
}

export function normalizeSearch(value) {
  return String(value || '').toLocaleLowerCase('ru-RU').replaceAll('ё', 'е').replace(/\s+/g, ' ').trim();
}

// Все слова запроса должны встретиться в отправителе, теме, заголовке или саммари.
export function matchesSearch(item, query) {
  const words = normalizeSearch(query).split(' ').filter(Boolean);
  if (!words.length) return true;
  const haystack = normalizeSearch([item.senderName, item.subject, item.headline, item.summary].join(' '));
  return words.every(word => haystack.includes(word));
}

// «в 16:35», «завтра в 09:00» или «20 дек. в 09:00».
export function formatNextRefresh(timestamp, now = new Date()) {
  if (!timestamp || timestamp <= now.getTime()) return '';
  const date = new Date(timestamp);
  const time = new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit' }).format(date);
  const days = Math.round((startOfLocalDay(date) - startOfLocalDay(now)) / dayMs);
  if (days === 0) return `в ${time}`;
  if (days === 1) return `завтра в ${time}`;
  return `${new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short' }).format(date)} в ${time}`;
}

// Splits text into plain parts and links (http/https, www., e-mail); trailing punctuation stays outside the link.
export function linkifyParts(text) {
  const source = String(text || '');
  const pattern = /\b(?:https?:\/\/|www\.)[^\s<>"«»]+|[\w.+-]+@[\w-]+(?:\.[\w-]+)+/gi;
  const parts = [];
  let last = 0;
  for (const match of source.matchAll(pattern)) {
    let raw = match[0];
    const trailing = raw.match(/[.,;:!?)\]'’”]+$/);
    if (trailing && !(trailing[0].startsWith(')') && raw.includes('('))) raw = raw.slice(0, raw.length - trailing[0].length);
    if (!raw) continue;
    if (match.index > last) parts.push({ text: source.slice(last, match.index) });
    const isEmail = !/^(?:https?:\/\/|www\.)/i.test(raw);
    const href = isEmail ? `mailto:${raw}` : /^www\./i.test(raw) ? `https://${raw}` : raw;
    let label = raw;
    if (!isEmail) {
      const short = raw.replace(/^https?:\/\//i, '').replace(/^www\./i, '');
      label = short.length > 42 ? `${short.slice(0, 40)}…` : short;
    }
    parts.push({ href, label, title: raw });
    last = match.index + raw.length;
  }
  if (last < source.length) parts.push({ text: source.slice(last) });
  return parts;
}

// Generic event words say nothing about which event it is, so they are ignored when other words exist.
const genericEventWords = new Set(['запись', 'записи', 'встреча', 'встречи', 'занятие', 'занятия', 'урок', 'событие', 'дедлайн', 'срок', 'appointment', 'meeting', 'event', 'deadline', 'reminder', 'напоминание']);
const titleStopWords = new Set(['для', 'или', 'при', 'это', 'the', 'and', 'with', 'from', 'van', 'het', 'een', 'voor']);
function titleStems(text) {
  const words = normalizeSearch(text).replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(word => word.length >= 3 && !titleStopWords.has(word));
  const specific = words.filter(word => !genericEventWords.has(word));
  return new Set((specific.length ? specific : words).map(word => word.slice(0, 5)));
}

// Finds a Google Calendar event for an event from mail: same day, similar title, and the same start time
// when the mail title names one.
export function matchCalendarEvent(event, calendarEvents) {
  const day = event?.date;
  if (!day) return null;
  const time = extractEventTime(event.title);
  const mine = titleStems(event.title);
  if (!mine.size) return null;
  for (const item of calendarEvents || []) {
    const startDay = item.start?.date || String(item.start?.dateTime || '').slice(0, 10);
    const endDay = item.end?.date || String(item.end?.dateTime || '').slice(0, 10) || startDay;
    const sameDay = item.start?.date ? startDay <= day && day < endDay : startDay <= day && day <= endDay;
    if (!sameDay) continue;
    if (time && item.start?.dateTime && item.start.dateTime.slice(11, 16) !== `${String(time.hours).padStart(2, '0')}:${String(time.minutes).padStart(2, '0')}`) continue;
    const theirs = titleStems(item.summary || '');
    if (!theirs.size) continue;
    const shared = [...mine].filter(stem => theirs.has(stem)).length;
    const smaller = Math.min(mine.size, theirs.size);
    if (shared >= (smaller <= 2 ? 1 : Math.ceil(smaller / 2))) return item;
  }
  return null;
}

// List-Unsubscribe (RFC 2369) with the one-click flag (RFC 8058): the best way to leave a mailing.
// One-click https first, then a mailto address, then a page the user confirms in the browser.
export function parseListUnsubscribe(header, postHeader = '') {
  const entries = [...String(header || '').matchAll(/<\s*([^>\s]+)\s*>/g)].map(match => match[1]);
  const https = entries.find(entry => /^https:\/\//i.test(entry));
  const mailto = entries.find(entry => /^mailto:/i.test(entry));
  if (https && /list-unsubscribe=one-click/i.test(String(postHeader || ''))) return { method: 'one-click', url: https };
  if (mailto) {
    const [address, query = ''] = mailto.slice(7).split('?');
    const params = new URLSearchParams(query);
    return { method: 'mailto', to: decodeURIComponent(address), subject: params.get('subject') || 'unsubscribe', body: params.get('body') || 'unsubscribe' };
  }
  if (https) return { method: 'link', url: https };
  return null;
}
