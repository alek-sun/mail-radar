import { language, plural, uiLocale } from './i18n.js';
// Чистые функции интерфейса без DOM: их использует страница (page/) и проверяет mail-helpers.test.js.

const dayMs = 86_400_000;

export { plural } from './i18n.js';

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
// Без времени — событие на весь день; со временем (`time`, «10:30», или из названия) — интервал на 1 час в часовом поясе календаря.
export function googleCalendarUrl(event, { details = '', time: knownTime = '' } = {}) {
  const day = parseIsoDay(event?.date);
  if (!day || !event?.title) return '';
  const time = extractEventTime(knownTime) || extractEventTime(event.title);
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

// Offers whose last day is today or tomorrow: by last day, those of one day in the order of the list (newest first).
export function endingSoon(items, now = new Date()) {
  return items.filter(item => eventCountdown(item.until, now)?.soon).sort((a, b) => a.until.localeCompare(b.until));
}

// Unread mail is pinned to the top section; it leaves only when the pin set is rebuilt after a mail check.
export function updatePinnedNew(pinned, items, { reset = false, knownIds = null } = {}) {
  const unread = items.filter(item => item.isRead !== true).map(item => item.id);
  if (reset || !pinned) return new Set(unread);
  const present = new Set(items.map(item => item.id));
  const arrived = unread.filter(id => !knownIds || !knownIds.has(id));
  return new Set([...[...pinned].filter(id => present.has(id)), ...arrived]);
}

const foldSearch = text => text.toLocaleLowerCase('ru-RU').replaceAll('ё', 'е');
export function normalizeSearch(value) {
  return foldSearch(String(value || '')).replace(/\s+/g, ' ').trim();
}
const searchWords = query => normalizeSearch(query).split(' ').filter(Boolean);

// The words that are looked for in the sender's address too: from three characters, or «nl» would match every .nl mailbox.
const fitsAddress = word => word.length >= 3;
export const addressQuery = query => searchWords(query).filter(fitsAddress).join(' ');

// Все слова запроса должны встретиться в отправителе, его адресе, теме, заголовке или саммари.
export function matchesSearch(item, query) {
  const words = searchWords(query);
  if (!words.length) return true;
  const haystack = normalizeSearch([item.senderName, item.subject, item.headline, item.summary].join(' '));
  const address = normalizeSearch(item.senderEmail);
  return words.every(word => haystack.includes(word) || (fitsAddress(word) && address.includes(word)));
}

// Where the words of the query stand in a text, compared like matchesSearch() does: [start, end] pairs in the text as it
// is written, in order, overlapping ones joined.
export function searchRanges(text, query) {
  const source = String(text || '');
  const folded = foldSearch(source);
  const found = [];
  for (const word of searchWords(query)) {
    for (let at = folded.indexOf(word); at >= 0; at = folded.indexOf(word, at + word.length)) found.push([at, at + word.length]);
  }
  // A lower-case letter may be longer («İ» becomes two characters): then the places are counted back letter by letter.
  if (found.length && folded.length !== source.length) {
    const places = [];
    let at = 0;
    for (const letter of source) {
      for (let left = foldSearch(letter).length; left > 0; left--) places.push([at, at + letter.length]);
      at += letter.length;
    }
    for (const range of found) range.splice(0, 2, places[range[0]][0], places[range[1] - 1][1]);
  }
  const joined = [];
  for (const [start, end] of found.sort((a, b) => a[0] - b[0])) {
    const last = joined.at(-1);
    if (last && start <= last[1]) last[1] = Math.max(last[1], end);
    else joined.push([start, end]);
  }
  return joined;
}

// Whether a word of the query stands in the subject and in none of the texts the card shows.
export function foundOnlyInSubject(subject, shownTexts, query) {
  const hidden = normalizeSearch(subject);
  const shown = normalizeSearch(shownTexts.join(' '));
  return searchWords(query).some(word => hidden.includes(word) && !shown.includes(word));
}
// The same for the sender's address.
export const foundOnlyInAddress = (address, shownTexts, query) => foundOnlyInSubject(address, shownTexts, addressQuery(query));

// «Ждут ответа»: the letter can be answered (`canReply`), is not answered yet and not marked «Ответ не нужен».
export const awaitsReply = item => Boolean(item.canReply && !item.replied && !item.replyDismissed);
// The mark itself shows only where it means something: an answer takes precedence over it.
export const replyNotNeeded = item => Boolean(item.canReply && !item.replied && item.replyDismissed);

// The sender's name as the list compares it: two senders with the very same name count as one.
export const senderOf = item => String(item.senderName || '').replace(/\s+/g, ' ').trim();

// A sender's address as muted senders are compared: the exact address, letter case aside.
export const cleanAddress = value => String(value || '').trim().toLowerCase();
// Muted senders ([{ email }]) as a test «this letter stays out of the lists». A security letter always shows, and so does
// one whose address is unknown. `cache` (id → { senderEmail, category }) fills in for letters saved without these.
export function mutedFilter(senders, cache = {}) {
  const muted = new Set((senders || []).map(sender => cleanAddress(sender?.email)).filter(Boolean));
  return item => {
    const address = cleanAddress(item.senderEmail || cache[item.id]?.senderEmail);
    if (!address || !muted.has(address)) return false;
    // An offer in «Маркетинг» has no category on the page, whatever the model first took it for.
    return Boolean(item.marketing) || (item.category || cache[item.id]?.category) !== 'security';
  };
}

// The filters above the list together: the search, «Ждут ответа», «Неотправленный ответ» and one sender (an empty one
// filters nothing). `unsent` is a Set of the letters with a saved reply; only a letter that can be answered shows it.
export function filterMail(items, { query = '', replyOnly = false, unsent = null, sender = '' } = {}) {
  return items.filter(item => (!sender || senderOf(item) === sender) && matchesSearch(item, query) && (!replyOnly || awaitsReply(item))
    && (!unsent || (item.canReply && unsent.has(item.id))));
}

// Where else the query finds letters: [{ key, count }] for the other tabs ([{ key, items }]). The count is what the tab
// shows after the switch; a tab whose matches are all in the open one already (`open`) is left out.
export function searchElsewhere(query, open, tabs, { replyOnly = false, unsent = null } = {}) {
  if (!normalizeSearch(query)) return [];
  const find = items => filterMail(items, { query, replyOnly, unsent });
  const shown = new Set(find(open).map(item => item.id));
  return tabs.map(({ key, items }) => ({ key, found: find(items) }))
    .filter(({ found }) => found.some(item => !shown.has(item.id)))
    .map(({ key, found }) => ({ key, count: found.length }));
}

// «в 16:35», «завтра в 09:00» или «20 дек. в 09:00».
export function formatNextRefresh(timestamp, now = new Date()) {
  if (!timestamp || timestamp <= now.getTime()) return '';
  const date = new Date(timestamp);
  const time = new Intl.DateTimeFormat(uiLocale(), { hour: '2-digit', minute: '2-digit' }).format(date);
  const days = Math.round((startOfLocalDay(date) - startOfLocalDay(now)) / dayMs);
  if (days === 0) return `в ${time}`;
  if (days === 1) return `завтра в ${time}`;
  return `${new Intl.DateTimeFormat(uiLocale(), { day: 'numeric', month: 'short' }).format(date)} в ${time}`;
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

const sameTitle = text => normalizeSearch(normalizeSearch(text).replace(/[^\p{L}\p{N}\s]/gu, ' '));

// Finds a Google Calendar event for an event from mail: same day, similar title, and the same start time
// when the mail title names one.
// `exact`: the whole title has to be the same. Only such an entry may be removed together with the letter.
export function matchCalendarEvent(event, calendarEvents, { exact = false } = {}) {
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
    if (exact) {
      if (sameTitle(item.summary) === sameTitle(event.title)) return item;
      continue;
    }
    const theirs = titleStems(item.summary || '');
    if (!theirs.size) continue;
    const shared = [...mine].filter(stem => theirs.has(stem)).length;
    const smaller = Math.min(mine.size, theirs.size);
    if (shared >= (smaller <= 2 ? 1 : Math.ceil(smaller / 2))) return item;
  }
  return null;
}

// The calendar entries that take time, cut to what the page needs for the overlap warning. All-day, cancelled and «free»
// entries and declined invitations are left out.
export function busyEvents(calendarEvents) {
  return (calendarEvents || [])
    .filter(item => item.start?.dateTime && item.end?.dateTime && item.status !== 'cancelled' && item.transparency !== 'transparent'
      && !(item.attendees || []).some(guest => guest.self && guest.responseStatus === 'declined'))
    .map(item => ({ id: item.id, title: item.summary || '', start: item.start.dateTime, end: item.end.dateTime }));
}

// Busy entries that overlap a new one-hour event at this local date and time, earliest first; touching ends are not an
// overlap. Outside the `covered` range the calendar was not read, so nothing is known and nothing is reported.
export function calendarOverlaps({ date, time } = {}, busy, covered) {
  const day = parseIsoDay(date);
  const clock = /^(\d{2}):(\d{2})$/.exec(String(time || ''));
  if (!day || !clock || !covered) return [];
  const start = new Date(day.getFullYear(), day.getMonth(), day.getDate(), Number(clock[1]), Number(clock[2])).getTime();
  const end = start + 60 * 60 * 1000;
  if (!(start >= Date.parse(covered.from) && end <= Date.parse(covered.to))) return [];
  return (busy || []).filter(item => Date.parse(item.start) < end && Date.parse(item.end) > start)
    .sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
}

// «10:00–11:00» in local time; an entry that runs into another day gets its dates: «24 дек., 23:00 – 25 дек., 01:00».
export function busyTimeText({ start, end }) {
  const from = new Date(start);
  const to = new Date(end);
  const sameDay = startOfLocalDay(from).getTime() === startOfLocalDay(new Date(to.getTime() - 1)).getTime();
  const format = new Intl.DateTimeFormat(uiLocale(), { hour: '2-digit', minute: '2-digit', ...(sameDay ? {} : { day: 'numeric', month: 'short' }) });
  return `${format.format(from)}${sameDay ? '–' : ' – '}${format.format(to)}`;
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

// Whether a request comes from another site, by its Origin header: the server refuses it. The page itself opens on either
// of the two local hosts; a request without the header is allowed.
export function isForeignOrigin(origin, port) {
  return Boolean(origin) && origin !== `http://localhost:${port}` && origin !== `http://127.0.0.1:${port}`;
}

// Whether a request was sent to another name than this computer's. A site can point its own domain at 127.0.0.1 (DNS
// rebinding) and then read the answers as its own, without an Origin header.
export function isForeignHost(host, port) {
  return host !== `localhost:${port}` && host !== `127.0.0.1:${port}`;
}

// A date without its day number, for a line where the day rolls on its own: `mark` is what sticks to the day («.» in
// German), `month` is the rest as the language writes it («декабря», «de diciembre», «December 2024»); `short` shortens the month.
export function dayAndMonth(date, { withYear = false, short = false, locale = uiLocale() } = {}) {
  const parts = new Intl.DateTimeFormat(locale, { day: 'numeric', month: short ? 'short' : 'long',...(withYear ? { year: 'numeric' } : {}) }).formatToParts(date);
  const rest = parts.slice(parts.findIndex(part => part.type === 'day') + 1).map(part => part.value).join('');
  const [mark] = rest.match(/^\S*/);
  return { mark, month: rest.slice(mark.length).trim() };
}

// Fun facts about the mail for the owl's speech bubble, in the owl's calm, slightly grumpy and ironic voice (she grumbles about the mail and the world, never at the user; gender-neutral): counted on the page from the loaded lists, nothing leaves the computer.
const factWeekdays = ['в воскресенье', 'в понедельник', 'во вторник', 'в среду', 'в четверг', 'в пятницу', 'в субботу'];
// «в мае»: the Russian month name takes its case ending; other languages keep the name as Intl gives it.
const monthIn = date => {
  const name = new Intl.DateTimeFormat(uiLocale(), { month: 'long' }).format(date);
  return language() === 'ru' ? name.replace(/ь$/, 'е').replace(/й$/, 'е').replace(/т$/, 'те') : name;
};
export function mailFacts({ messages = [], archived = [], marketing = [], categoryLabels = {} } = {}, now = new Date()) {
  const facts = [];
  const all = [...messages, ...archived];
  const letters = count => `${count} ${plural(count, 'письмо', 'письма', 'писем')}`;
  const bySender = new Map();
  for (const item of all) if (item.senderName) bySender.set(item.senderName, (bySender.get(item.senderName) || 0) + 1);
  const [topSender, topCount] = [...bySender].sort((a, b) => b[1] - a[1])[0] || [];
  if (topCount >= 2) facts.push(`Чаще всех тебе пишет ${topSender} — ${letters(topCount)}. Ишь, какой настойчивый!`);
  const unread = messages.filter(item => item.isRead === false).length;
  if (messages.length) facts.push(unread ? `Непрочитанных ${unread}. Не горит, я покараулю.` : 'Всё прочитано. Можно и чаю попить, пока не остыл.');
  const read = messages.filter(item => item.isRead).length;
  if (messages.length >= 5) facts.push(`Прочитано ${Math.round(read / messages.length * 100)} % важных писем. Остальные подождут, никуда не денутся.`);
  const upcoming = messages.flatMap(item => (item.events || []).map(event => ({ event, countdown: eventCountdown(event.date, now) }))).filter(entry => entry.countdown);
  const week = upcoming.filter(entry => entry.countdown.days <= 7).sort((a, b) => a.countdown.days - b.countdown.days);
  if (week.length) facts.push(`${week.length} ${plural(week.length, 'событие', 'события', 'событий')} на неделе, ближайшее — «${week[0].event.title}» ${week[0].countdown.label}. Я напомню, если что.`);
  const dated = all.map(item => ({ item, date: new Date(item.date) })).filter(entry => !Number.isNaN(entry.date.getTime()));
  if (dated.length >= 3) {
    const minutes = entry => entry.date.getHours() * 60 + entry.date.getMinutes();
    const time = entry => `${String(entry.date.getHours()).padStart(2, '0')}:${String(entry.date.getMinutes()).padStart(2, '0')}`;
    // Morning is 04:00–08:00; night is 22:00–04:00, counted past midnight so 00:02 is later than 23:30.
    const early = dated.filter(entry => minutes(entry) >= 4 * 60 && minutes(entry) < 8 * 60).sort((a, b) => minutes(a) - minutes(b))[0];
    const nightMinutes = entry => (minutes(entry) < 4 * 60 ? minutes(entry) + 24 * 60 : minutes(entry));
    const late = dated.filter(entry => nightMinutes(entry) >= 22 * 60).sort((a, b) => nightMinutes(b) - nightMinutes(a))[0];
    if (early) facts.push(`В ${time(early)} письмо прислал ${early.item.senderName || 'кто-то'}. Ни свет ни заря — и не спится же людям!`);
    if (late) facts.push(`В ${time(late)} ночи пришло письмо${late.item.senderName ? ` от ${late.item.senderName}` : ''}. Вот это я понимаю — совиный режим.`);
    const days = new Array(7).fill(0);
    for (const entry of dated) days[entry.date.getDay()]++;
    const busiest = days.indexOf(Math.max(...days));
    if (days[busiest] >= 3) facts.push(`Больше всего писем приходит ${factWeekdays[busiest]}. Ох и денёк, все разом пишут.`);
  }
  const byCategory = new Map();
  for (const item of messages) if (item.category && categoryLabels[item.category]) byCategory.set(item.category, (byCategory.get(item.category) || 0) + 1);
  const [topCategory, categoryCount] = [...byCategory].sort((a, b) => b[1] - a[1])[0] || [];
  if (categoryCount >= 2) facts.push(`Больше всего писем в «${categoryLabels[topCategory]}» — ${categoryCount}. Вот уж где жизнь кипит.`);
  if (archived.length >= 3) facts.push(`В архиве уже ${letters(archived.length)}. Полка трещит, но держится.`);
  // More facts: the record day, weekends, today, senders, daily average, streak, the oldest unread letter, the busiest event month, night owls.
  const dayKey = date => `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (dated.length >= 3) {
    const perDay = new Map();
    for (const entry of dated) perDay.set(dayKey(entry.date), { date: entry.date, count: (perDay.get(dayKey(entry.date))?.count || 0) + 1 });
    const record = [...perDay.values()].sort((a, b) => b.count - a.count)[0];
    if (record.count >= 3) facts.push(`${new Intl.DateTimeFormat(uiLocale(), { day: 'numeric', month: 'long' }).format(record.date)} пришло ${letters(record.count)} за день. Я тогда глаз не сомкнула!`);
    const weekend = dated.filter(entry => entry.date.getDay() === 0 || entry.date.getDay() === 6).length;
    if (weekend >= 2) facts.push(`В выходные пришло ${letters(weekend)}. И отдохнуть-то людям некогда…`);
    const first = Math.min(...dated.map(entry => entry.date.getTime()));
    const spanDays = Math.max(1, Math.round((now - first) / 86_400_000));
    const average = dated.length / spanDays;
    if (spanDays >= 3) facts.push(average >= 1 ? `В среднем ${average.toFixed(1).replace('.', ',')} важного письма в день. Раньше письма шли неделями — а теперь вон сколько.` : `Важное письмо раз в ${Math.round(1 / average)} ${plural(Math.round(1 / average), 'день', 'дня', 'дней')}. Спокойно у тебя, хорошо.`);
    let streak = 0;
    for (let day = new Date(startOfToday); perDay.has(dayKey(day)); day.setDate(day.getDate() - 1)) streak++;
    if (streak >= 3) facts.push(`Письма идут ${streak} ${plural(streak, 'день', 'дня', 'дней')} подряд. Почтальону бы отдохнуть, бедному.`);
    const night = dated.filter(entry => entry.date.getHours() < 4).length;
    if (night >= 2) facts.push(`${letters(night)} пришли глубокой ночью. Не одна я, выходит, полуночница.`);
  }
  const today = all.filter(item => new Date(item.date) >= startOfToday).length;
  facts.push(today ? `Сегодня пришло ${letters(today)}. Разберёмся, не впервой.` : 'Сегодня тишина, ни одного важного письма. Даже подозрительно.');
  const senders = new Set(all.map(item => item.senderName).filter(Boolean)).size;
  if (senders >= 3) facts.push(`Писем от ${senders} ${plural(senders, 'разного отправителя', 'разных отправителей', 'разных отправителей')}. Целая толпа.`);
  const oldestUnread = messages.filter(item => item.isRead === false).map(item => new Date(item.date)).filter(date => !Number.isNaN(date.getTime())).sort((a, b) => a - b)[0];
  if (oldestUnread) {
    const days = Math.floor((startOfToday - new Date(oldestUnread.getFullYear(), oldestUnread.getMonth(), oldestUnread.getDate())) / 86_400_000);
    if (days >= 2) facts.push(`Одно письмо ждёт уже ${days} ${plural(days, 'день', 'дня', 'дней')}. Загляни, как будет минутка.`);
  }
  const eventMonths = new Map();
  for (const entry of upcoming) { const date = new Date(`${entry.event.date}T12:00:00`); const key = `${date.getFullYear()}-${date.getMonth()}`; eventMonths.set(key, { date, count: (eventMonths.get(key)?.count || 0) + 1 }); }
  const busyMonth = [...eventMonths.values()].sort((a, b) => b.count - a.count)[0];
  if (busyMonth?.count >= 2) facts.push(`Больше всего событий ${monthIn(busyMonth.date)}: ${busyMonth.count}. Ничего, всё успеем.`);
  if (marketing.length) {
    // Ads only by count and by who sends them: the owl does not read them.
    const brands = [...new Set(marketing.map(item => item.senderName).filter(Boolean))].slice(0, 3);
    facts.push(`Рекламщики прислали ${marketing.length} ${plural(marketing.length, 'предложение', 'предложения', 'предложений')}${brands.length ? `, больше всего от ${brands.join(', ')}` : ''}. Ишь, торгаши! Сыра бы лучше прислали.`);
  }
  return facts;
}

// Plain numbers about the mail, for the model to turn into the owl's observations (exact counts, no wording).
const statWeekdays = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
export function mailStats({ messages = [], archived = [], marketing = [], categoryLabels = {} } = {}, now = new Date()) {
  const all = [...messages, ...archived];
  const dated = all.map(item => ({ item, date: new Date(item.date) })).filter(entry => !Number.isNaN(entry.date.getTime()));
  const count = (list, key) => { const map = new Map(); for (const item of list) { const value = key(item); if (value) map.set(value, (map.get(value) || 0) + 1); } return [...map].sort((a, b) => b[1] - a[1]); };
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const perDay = count(dated, entry => entry.date.toISOString().slice(0, 10));
  const weekdays = Object.fromEntries(statWeekdays.map(day => [day, 0]));
  for (const entry of dated) weekdays[statWeekdays[entry.date.getDay()]]++;
  const upcoming = messages.flatMap(item => (item.events || []).map(event => ({ event, countdown: eventCountdown(event.date, now) }))).filter(entry => entry.countdown && entry.countdown.days <= 7).sort((a, b) => a.countdown.days - b.countdown.days);
  const first = dated.length ? Math.min(...dated.map(entry => entry.date.getTime())) : now.getTime();
  return {
    период_дней: Math.max(1, Math.round((now - first) / 86_400_000)),
    важных_писем: messages.length,
    непрочитанных: messages.filter(item => item.isRead === false).length,
    в_архиве: archived.length,
    пришло_сегодня: dated.filter(entry => entry.date >= startOfToday).length,
    разных_отправителей: new Set(all.map(item => item.senderName).filter(Boolean)).size,
    частые_отправители: count(all, item => item.senderName).slice(0, 3).map(([name, letters]) => ({ имя: name, писем: letters })),
    по_дням_недели: weekdays,
    рекордный_день: perDay[0] ? { дата: perDay[0][0], писем: perDay[0][1] } : null,
    ночных_с_0_до_4: dated.filter(entry => entry.date.getHours() < 4).length,
    ранних_с_4_до_8: dated.filter(entry => entry.date.getHours() >= 4 && entry.date.getHours() < 8).length,
    в_выходные: dated.filter(entry => entry.date.getDay() === 0 || entry.date.getDay() === 6).length,
    по_категориям: Object.fromEntries(count(messages, item => categoryLabels[item.category]).slice(0, 5)),
    событий_на_неделе: upcoming.length,
    ближайшее_событие: upcoming[0] ? { название: upcoming[0].event.title, когда: upcoming[0].countdown.label } : null,
    рекламных_писем: marketing.length,
    рекламу_шлют: count(marketing, item => item.senderName).slice(0, 3).map(([name]) => name)
  };
}

// The language of a letter in Latin script, by its most common short words; '' when unsure or when it is mostly Cyrillic.
// A check on the model, which sometimes names Russian (the language of its prompt) for a foreign letter.
const languageWords = {
  английский: 'the and you your for with is are this that have we our to of please',
  нидерландский: 'het een niet uw wij voor van met en de je dat zijn wordt bij naar graag',
  немецкий: 'der die das und ist nicht sie ihre ihr wir für mit ein eine zu bitte auf',
  французский: 'le les des vous votre nous est pour avec une et dans sur merci pas',
  испанский: 'el los las su para con una por que es está usted gracias del y',
  итальянский: 'il gli della per con una che è sono grazie di del non e',
  португальский: 'os uma para com você não seu sua obrigado do da em é e',
  польский: 'się nie jest na do w z dla proszę oraz że pan pani dziękujemy'
};
export function latinLetterLanguage(text, { sure = false } = {}) {
  const value = String(text || '').replace(/https?:\/\/\S+|\S+@\S+/g, ' ').toLowerCase();
  if ((value.match(/[а-яё]/g) || []).length >= (value.match(/[a-z]/g) || []).length) return '';
  const words = value.match(/\p{L}+/gu) || [];
  const scores = Object.entries(languageWords).map(([name, list]) => {
    const common = new Set(list.split(' '));
    return { name, score: words.filter(word => common.has(word)).length };
  }).sort((a, b) => b.score - a.score);
  // «Sure»: enough common words, and twice as many as in any other language.
  if (sure && (scores[0].score < 3 || scores[0].score < scores[1].score * 2)) return '';
  return scores[0].score >= 2 && scores[0].score > scores[1].score ? scores[0].name : '';
}

// Whether the user has already answered a letter, by the messages of its Gmail thread (`format=metadata`): a sent message
// newer than the letter, addressed to its sender. Drafts, automatic answers and forwards to somebody else do not count.
export function answeredInThread(messages, letterId) {
  const value = (message, name) => message.payload?.headers?.find(item => item.name.toLowerCase() === name)?.value || '';
  const addresses = text => text.toLowerCase().match(/[^\s<>,;:"()]+@[^\s<>,;:"()]+/g) || [];
  const has = (message, label) => (message.labelIds || []).includes(label);
  const letter = (messages || []).find(message => message.id === letterId);
  if (!letter) return false;
  const senders = new Set(addresses(`${value(letter, 'from')}, ${value(letter, 'reply-to')}`));
  return messages.some(message => message.id !== letterId
    && has(message, 'SENT') && !has(message, 'DRAFT')
    && Number(message.internalDate) > Number(letter.internalDate)
    && (value(message, 'auto-submitted') || 'no').toLowerCase() === 'no' && !/bulk|junk|auto/i.test(value(message, 'precedence'))
    // A test letter to oneself is «sent» too: the next one in the same thread is an answer only if it says so.
    && (!has(letter, 'SENT') || Boolean(value(message, 'in-reply-to')))
    && addresses(`${value(message, 'to')}, ${value(message, 'cc')}`).some(address => senders.has(address)));
}

// The language a reply is written in, next to the letter's: a clear mismatch only. An unclear text counts as written in
// the letter's language, so there is no false warning; «другой» is Latin text in a reply to a Cyrillic letter.
const cyrillicLanguages = new Set(['русский', 'украинский', 'белорусский', 'болгарский', 'сербский', 'македонский']);
export function replyTextLanguage(text, letterLanguage = 'русский') {
  const value = String(text || '').replace(/https?:\/\/\S+|\S+@\S+/g, ' ').toLowerCase();
  const cyrillic = (value.match(/[\u0400-\u04ff]/g) || []).length;
  const latin = (value.match(/[a-z]/g) || []).length;
  if (cyrillic + latin < 3) return letterLanguage;
  if (cyrillic >= latin) {
    if (/ў/.test(value)) return 'белорусский';
    if (/[іїєґ]/.test(value)) return 'украинский';
    if (/[ыэё]/.test(value) && letterLanguage !== 'белорусский') return 'русский';
    return cyrillicLanguages.has(letterLanguage) ? letterLanguage : 'русский';
  }
  return latinLetterLanguage(text, { sure: true }) || (cyrillicLanguages.has(letterLanguage) ? 'другой' : letterLanguage);
}
// Whether a text of the model is clearly not in the interface language (`model` in i18n.js: «русский», «английский»…).
// Names of people, companies and films stay in their own script, so only words that start small are counted.
export function isOtherLanguage(text, language) {
  const value = String(text || '');
  const count = pattern => (value.match(pattern) || []).length;
  if (language === 'русский') return /[a-z]/i.test(value) && count(/[а-яё]+/gi) <= count(/(?<!\p{L})[a-z]{2,}/gu);
  if (count(/[а-яё]+/gi) > count(/[a-zà-ÿ]+/gi)) return true;
  const written = latinLetterLanguage(value, { sure: true });
  return Boolean(written) && written !== language;
}
// «на английском», «на другом языке»; names that do not decline that way are quoted.
// Whole phrases, so each is one interface text the page can translate.
const inLanguages = { русский: 'на русском', английский: 'на английском', нидерландский: 'на нидерландском', немецкий: 'на немецком', французский: 'на французском', испанский: 'на испанском', итальянский: 'на итальянском', португальский: 'на португальском', польский: 'на польском', украинский: 'на украинском', другой: 'на другом языке' };
const toLanguages = { русский: 'на русский', английский: 'на английский', нидерландский: 'на нидерландский', немецкий: 'на немецкий', французский: 'на французский', испанский: 'на испанский', итальянский: 'на итальянский', португальский: 'на португальский', польский: 'на польский', украинский: 'на украинский' };
export const inLanguage = name => inLanguages[name] || `на языке «${name}»`;
export const toLanguage = name => toLanguages[name] || `на язык «${name}»`;

// Unsent replies in the browser, one entry per account and letter. `store` is localStorage; it may be missing, full or
// blocked, so nothing here throws. An entry that is broken or older than 14 days is removed when it is met.
const replyDraftPrefix = 'mailRadar.replyDraft.';
const replyDraftKey = (account, id) => `${replyDraftPrefix}${account}.${id}`;
const replyDraftMs = 14 * dayMs;
export function readReplyDraft(store, account, id, now = Date.now()) {
  const key = replyDraftKey(account, id);
  try {
    const raw = store.getItem(key);
    if (raw === null) return null;
    let saved = null;
    try { saved = JSON.parse(raw); } catch { }
    const string = value => typeof value === 'string' ? value : '';
    if (string(saved?.text).trim() && now - saved.savedAt < replyDraftMs) {
      const language = string(saved.language) || 'русский';
      return { text: saved.text, shown: string(saved.shown) || language, language, to: string(saved.to), subject: string(saved.subject), place: string(saved.place) || 'list', replied: saved.replied === true, savedAt: saved.savedAt };
    }
    store.removeItem(key);
  } catch { }
  return null;
}
// `place` and `replied`: where the letter is («list», «archive», «trash») and whether it is answered, at the time of saving.
export function saveReplyDraft(store, account, id, { text, shown, language, to, subject, place, replied }, savedAt = Date.now()) {
  try { store.setItem(replyDraftKey(account, id), JSON.stringify({ text, shown, language, to, subject, place, replied, savedAt })); return true; }
  catch { return false; }
}
export function removeReplyDraft(store, account, id) {
  try { store.removeItem(replyDraftKey(account, id)); } catch { }
}
export function savedReplyDrafts(store, now = Date.now()) {
  const keys = [];
  try { for (let index = 0; index < store.length; index++) keys.push(store.key(index)); } catch { }
  return keys.filter(key => key?.startsWith(replyDraftPrefix)).flatMap(key => {
    const [account, ...rest] = key.slice(replyDraftPrefix.length).split('.');
    const id = rest.join('.');
    const saved = readReplyDraft(store, account, id, now);
    return saved ? [{ account, id, saved }] : [];
  });
}
// Archived, trashed or answered since the reply was saved. A letter the page does not list now says nothing.
const replyPlaces = ['list', 'archive', 'trash'];
const replyDraftOutdated = (saved, letter) => replyPlaces.indexOf(letter.place) > replyPlaces.indexOf(saved.place) || (letter.replied && !saved.replied);
// Removes the outdated replies of one account and puts them back when the letter has returned («Отменить»): `removed`
// (id → saved) remembers them while the page is open. `letterOf(id)` gives { place, replied } or null.
export function settleReplyDrafts(store, account, removed, letterOf, now = Date.now()) {
  for (const { account: owner, id, saved } of savedReplyDrafts(store, now)) {
    const letter = owner === account && letterOf(id);
    if (!letter || !replyDraftOutdated(saved, letter)) continue;
    removed.set(id, saved);
    removeReplyDraft(store, account, id);
  }
  for (const [id, saved] of removed) {
    const letter = letterOf(id);
    if (!letter || replyDraftOutdated(saved, letter)) continue;
    removed.delete(id);
    if (!readReplyDraft(store, account, id, now)) saveReplyDraft(store, account, id, saved, saved.savedAt);
  }
}

// The model likes to end an owl fact with a stiff conclusion («…, что свидетельствует о …») and «составляет»:
// the tail is cut and «составляет» becomes a dash, so the fact reads like speech.
const stiffTail = /,?\s+(?:что|и это|это)\s+(?:[а-яё]+\s+){0,2}(?:свидетельств|говор|указыва|показыва|отража|дела|помога|подч[её]ркива|означа|превращ|демонстрир|намека|выда|приводит|увеличи|позволя)[^.!?]*/i;
const stiffClause = /,\s+(?:показывая|превратив|превращая|указывая|отражая|демонстрируя|делая|подч[её]ркивая|свидетельствуя)\s[^.!?]*/i;
export function plainFact(text) {
  let fact = String(text).trim().replace(stiffTail, '').replace(stiffClause, '').replace(/\s+составля(?:ет|ют)\s+/gi, ' — ').trim();
  if (fact && !/[.!?…]$/.test(fact)) fact += '.';
  return fact;
}

// Active time on the page («Почта на этой неделе»). What one report may hold; the server checks the same limits.
export const mailTimeLimits = { intervalMs: 10 * 60_000, perReport: 60, ageMs: 24 * 60 * 60_000 };
// Each input opens a window or extends it; the window ends 2 minutes after the last input, however late that is noticed
// (sleep, a throttled timer). Times are Date.now() values.
export function createActiveTime({ idleMs = 120_000 } = {}) {
  const { intervalMs, perReport, ageMs } = mailTimeLimits;
  let open = null; // { from: start of the part not taken yet, last: the last input }
  let unsent = [];
  // A part that continues the previous one makes it longer, so a long time without the server stays a short list.
  // The previous one is replaced, not changed: if it is being sent right now, confirm() must not drop the longer one.
  const keep = (from, to) => {
    if (to <= from) return;
    const previous = unsent.at(-1);
    if (previous?.to === from && to - previous.from <= intervalMs) {
      unsent = [...unsent.slice(0, -1), { from: previous.from, to }];
      return;
    }
    for (let start = from; start < to; start += intervalMs) unsent.push({ from: start, to: Math.min(start + intervalMs, to) });
  };
  const cut = now => {
    if (!open) return;
    const to = Math.min(now, open.last + idleMs);
    keep(open.from, to);
    // The clock may have been set back: then the window goes on from the new time.
    open = to === now ? { from: now, last: Math.min(open.last, now) } : null;
  };
  return {
    touch(now) {
      if (open && (now < open.last || now > open.last + idleMs)) cut(now);
      open ??= { from: now, last: now };
      open.last = now;
    },
    // Takes the time up to now into the unsent list; the window stays open.
    flush(now) {
      cut(now);
      unsent = unsent.filter(item => item.from >= now - ageMs);
    },
    // The page is hidden or closed.
    close(now) {
      cut(now);
      open = null;
    },
    // The newest first: a page that is being closed may manage only one report.
    batch: () => unsent.slice(-perReport),
    confirm(sent) { unsent = unsent.filter(item => !sent.includes(item)); }
  };
}

// What stands in place of the list while there is nothing to list: 'failed' (the first load), 'setup' (no OAuth keys),
// 'connect' (no Gmail); '' is the ordinary list. Without a connection the list waits for the saved letters, unless there
// is no account at all: then there are none.
export function startState({ status, failure = '', messagesLoaded = false, letters = 0 }) {
  if (failure) return 'failed';
  if (!status || status.connected || letters) return '';
  if (!messagesLoaded && status.accounts?.length) return '';
  return status.configured ? 'connect' : 'setup';
}

// The checklist that gets the local model ready, from /api/ollama or /api/status; null when all is fine or not known yet.
// A step is 'done', 'todo' (its turn now), 'busy' or 'wait' (after the step before it).
export function modelChecklist(status) {
  if (typeof status?.modelReady !== 'boolean' || (status.available && status.modelReady)) return null;
  const { available, pull } = status;
  const installed = Boolean(available || status.installed !== false);
  return {
    installed: installed ? 'done' : 'todo',
    running: available ? 'done' : !installed ? 'wait' : status.starting ? 'busy' : 'todo',
    model: !available ? 'wait' : pull?.active ? 'busy' : 'todo',
    // Never 100 while something is still coming.
    percent: pull?.active && pull.total ? Math.min(99, Math.floor(pull.completed / pull.total * 100)) : 0
  };
}

// One Gmail address in one form: case, dots and «googlemail.com» make no difference there.
export function gmailKey(email) {
  const [name, domain = ''] = String(email || '').trim().toLowerCase().split('@');
  return /^(?:gmail|googlemail)\.com$/.test(domain) ? `${name.replace(/\./g, '')}@gmail.com` : `${name}@${domain}`;
}

// The client file of Google Cloud («Download JSON») for step 6 of the guide: { clientId, clientSecret }, or { problem }:
// 'file' (something else), 'desktop' (a client of another type), 'redirect' (this page's address is not in it).
export function parseGoogleClient(text, redirectUri) {
  let data;
  try { data = JSON.parse(text); } catch { return { problem: 'file' }; }
  if (data?.installed) return { problem: 'desktop' };
  const { client_id: clientId, client_secret: clientSecret, redirect_uris: addresses } = data?.web || {};
  if (typeof clientId !== 'string' || !clientId.endsWith('.apps.googleusercontent.com') || typeof clientSecret !== 'string' || !clientSecret) return { problem: 'file' };
  if (redirectUri && !(Array.isArray(addresses) && addresses.includes(redirectUri))) return { problem: 'redirect' };
  return { clientId, clientSecret };
}

// The step of the Google key guide that fixes an error of Google; 0 when the text says nothing about one.
export function googleSetupStep(error) {
  const text = String(error || '');
  if (/has not been used|is disabled|accessNotConfigured|SERVICE_DISABLED/i.test(text)) return 2;
  if (/org_internal/i.test(text)) return 3;
  if (/redirect_uri|deleted_client/i.test(text)) return 5;
  if (/invalid_client|unauthorized_client|client secret/i.test(text)) return 6;
  if (/access_denied|invalid_grant|insufficient.{0,20}scope/i.test(text)) return 7;
  return 0;
}

// index.html with the removed built-in tabs hidden from the first paint; the other tabs are shown.
export const hideCategoryTabs = (html, hidden) => html.replace(/(<button class="category-tab" id="category-tab-([a-z]+)")(?: hidden)?/g,
  (match, tab, category) => tab + (hidden.includes(category) ? ' hidden' : ''));

// A one-time code (signing in, confirming) in the subject or Gmail's excerpt, for «Скопировать код» on the card. Only next
// to clear words in the interface languages: «code is 123456», «Код: 1234», «123456 is your … code». Better none than a wrong
// one: order numbers, years, amounts and two different candidates give ''.
const signInCodeMs = 24 * 60 * 60_000;
const wholeWords = (...parts) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${parts.map(part => part.source).join('|')})(?![\\p{L}\\p{N}])`, 'giu');
// Always a one-time code.
const sureCodeWords = wholeWords(
  /(?:verification|security|sign[ -]?in|log[ -]?in|authentication|authori[sz]ation|one[ -]time|single[ -]use|2fa|two[ -]factor)(?: (?:verification|security|sign[ -]?in|log[ -]?in))? (?:pass)?code/u,
  /one[ -]time (?:password|pin)|passcode|otp/u,
  /(?:одноразов|проверочн)\p{L}+ (?:код|парол)\p{L}{0,2}|код\p{L}{0,2} (?:для )?(?:подтверждения|проверки|безопасности|входа|авторизации|верификации)/u,
  /(?:verifizierungs|sicherheits|einmal|anmelde|login)-?code|einmal(?:passwort|kennwort)/u,
  /(?:verificatie|beveiligings|inlog|login)-?code|eenmalige? (?:code|wachtwoord)/u,
  /code (?:de (?:v[ée]rification|s[ée]curit[ée]|connexion)|à usage unique)|mot de passe à usage unique/u,
  /c[óo]digo de (?:verificaci[óo]n|seguridad|inicio de sesi[óo]n|un solo uso)|contraseña de un solo uso/u
);
// A plain «code» can be another kind of code: not in a letter about discounts or bookings, and not with these words around it.
const plainCodeWords = wholeWords(/(?:confirmation |access |bestätigungs|zugangs|bevestigings|toegangs)?code|код(?:а|ом|у|е)?|c[óo]digo/u);
const otherCodeBefore = /(?<!\p{L})(?:promo|discount|coupon|gift|voucher|zip|postal|post|error|qr|country|area|source|tracking|order|product|item|bar|dress|referral|invite|invitation|pick-?up|collection|sort|swift|status|промо|штрих|почтов\p{L}+)[ -]?$/iu;
const otherCodeAfter = /^ (?:promo|postal|de (?:r[ée]duction|descuento|r[ée]servation|reserva|suivi|retrait|recogida|pa[íi]s)|d['’]erreur|de error|скидки|купона|ошибки|товара|заказа|страны|города|получения|выдачи|бронирования)/iu;
const otherCodeLetter = /\d ?%|promo|discount|coupon|voucher|gift card|booking|reservation|flight|itinerary|hotel|промо|скидк|купон|брони|рейс|rabatt|gutschein|buchung|flug|korting|boeking|reservering|vlucht|réduction|réservation|descuento|cupón|reserva|vuelo/iu;
// What another number belongs to: «order 48213», «Rechnung: 48213», «№ 48213».
const numberOwners = /(?:[#№]|(?<![\p{L}\p{N}])(?:order|invoice|receipt|card|ending(?: in| with)?|ticket|case|number|no|nr|num|ref|reference|phone|tel|call|customer|booking|reservation|flight|room|parcel|shipment|tracking|transaction|zip|version|year|amount|total|bestellung|bestellnummer|auftrag|rechnung|karte|kundennummer|nummer|sendung|telefon|betrag|bestelling|bestelnummer|factuur|kaart|klantnummer|pakket|telefoon|bedrag|pedido|factura|tarjeta|n[úu]mero|tel[ée]fono|referencia|importe|env[íi]o|commande|facture|carte|num[ée]ro|t[ée]l[ée]phone|r[ée]f[ée]rence|montant|colis|заказ\p{L}*|сч[её]т\p{L}*|карт\p{L}*|номер\p{L}*|телефон\p{L}*|договор\p{L}*|заявк\p{L}*|накладн\p{L}*|посылк\p{L}*|сумм\p{L}*|брон\p{L}*|рейс\p{L}*|обращени\p{L}*|тел))/u;
const ownerInside = new RegExp(`${numberOwners.source}(?![\\p{L}\\p{N}])`, 'iu');
// «account 48213» is a number of its own, «sign in to your account: 482913» is not.
const ownerJustBefore = new RegExp(`(?:${numberOwners.source}[ .:–—-]*|${/(?<!\p{L})(?:account|id|konto|rekening|compte|cuenta|аккаунт\p{L}*) /u.source})["'«“(]*$`, 'iu');
// 4–8 digits, «123 456», «123-456», «G-123456», or 5–8 capitals and digits together; not a part of something longer.
const codeToken = /(?<![\p{L}\p{N}_.,/+*#№$€£₽-]|\d )(?:(?:G|FB)-)?(\d{3}[ -]\d{3}|\d{4,8}|(?=[A-Z]*\d)(?=\d*[A-Z])[A-Z\d]{5,8})(?![\p{L}\p{N}_/%*$€£₽@]|[.,:-][\p{L}\p{N}]| \d{3})/gu;
const isAmount = /^ ?(?:[%$€£₽]|(?:usd|eur|euros?|gbp|rub|dollars?|руб\p{L}*|евро|р)(?!\p{L}))/iu;
// Between the word and the number: nothing, punctuation, or words ending in «:» or «is».
const joinsCode = /^(?:(?![.!?] ).){0,60}?(?:[:=–—]|(?<!\p{L})(?:is|are|ist|lautet|est|es|это))[ "'«“(]*$|^[ :=–—"'«“(-]*$/iu;
const codeOwnSentence = /^[^.!?\d]{0,80}(?:[.!?] )?$/u;
const startsCode = /(?:^|[\p{P}|>]|(?<!\p{L})(?:use|enter|type|введите|используйте|verwenden sie|nutze|gib|gebruik|utilisez|saisissez|entrez|usa|introduce)) ?["'«“(]*$/iu;
const belongsToCode = /^["'»”)]* ?(?:is|as|ist|als|est|comme|es|como|это|как|your|ваш\p{L}*|тво\p{L}*|dein\p{L}*|ihr\p{L}*|votre|ton|su|tu|je|jouw|uw|[–—:-]) (?:(?![.!?] )[^\d,]){0,50}$/iu;

function codesIn(value, plainAllowed) {
  // Gmail escapes the excerpt: «&#8217;» must not read as a number.
  const text = String(value || '').replace(/&#?\w+;/g, ' ').replace(/[\u00ad\u034f\u200b-\u200f\u2060\ufeff]/g, '').replace(/\s+/g, ' ').trim();
  const wordsOf = list => [...text.matchAll(list)].map(match => ({ start: match.index, end: match.index + match[0].length }));
  const plain = !plainAllowed ? [] : wordsOf(plainCodeWords).filter(word => !otherCodeBefore.test(text.slice(0, word.start)) && !otherCodeAfter.test(text.slice(word.end)));
  const words = [...wordsOf(sureCodeWords), ...plain];
  if (!words.length) return [];
  const found = [];
  let last = null;
  for (const match of text.matchAll(codeToken)) {
    const code = match[1].replace(/[ -]/g, '');
    const before = text.slice(0, match.index);
    const after = text.slice(match.index + match[0].length);
    if (/^(?:19|20)\d\d$/.test(code) || isAmount.test(after) || ownerJustBefore.test(before)) continue;
    // «Your code: 1111 or 2222»: the second one counts too.
    const listed = last !== null && /^ ?(?:[,/]|or|and|или|и|oder|und|of|en|ou|et|o|y)? ?$/iu.test(text.slice(last, match.index));
    if (listed || words.some(word => {
      if (word.end <= match.index) {
        const gap = text.slice(word.end, match.index);
        // Six digits are a one-time code even after a few more words or as the next sentence.
        return joinsCode.test(gap) || (/^\d{6}$/.test(code) && codeOwnSentence.test(gap) && !ownerInside.test(gap));
      }
      const end = match.index + match[0].length;
      return word.start >= end && startsCode.test(before) && belongsToCode.test(text.slice(end, word.start));
    })) {
      found.push(code);
      last = text.length - after.length;
    }
  }
  return found;
}

export function signInCode({ subject = '', snippet = '', date = '' } = {}, now = Date.now()) {
  if (!(now - Date.parse(date) < signInCodeMs)) return '';
  const plainAllowed = !otherCodeLetter.test(`${subject} ${snippet}`);
  const codes = new Set([subject, snippet].flatMap(text => codesIn(text, plainAllowed)));
  return codes.size === 1 ? [...codes][0] : '';
}

// Account numbers in the text of a letter, for «Скопировать IBAN» in the details: the length of the country and the mod-97
// checksum must fit. It says the number is written without a mistake, not whose account it is.
const ibanLengths = Object.fromEntries((
  'AD24 AE23 AL28 AT20 AZ28 BA20 BE16 BG22 BH22 BI27 BR29 BY28 CH21 CR22 CY28 CZ24 DE22 DJ27 DK18 DO28 EE20 EG29 ES24 FI18 FK18 FO18 FR27 '
  + 'GB22 GE22 GI23 GL18 GR27 GT28 HN28 HR21 HU28 IE22 IL23 IQ23 IS26 IT27 JO30 KW30 KZ20 LB28 LC32 LI21 LT20 LU20 LV21 LY25 MC27 MD24 ME22 MK19 '
  + 'MN20 MR27 MT31 MU30 NI28 NL18 NO15 OM23 PK24 PL28 PS29 PT25 QA29 RO24 RS22 RU33 SA24 SC31 SD18 SE24 SI19 SK24 SM27 SO23 ST25 SV28 TL23 TN24 '
  + 'TR26 UA29 VA22 VG24 XK20 YE30').split(' ').map(entry => [entry.slice(0, 2), Number(entry.slice(2))]));
const ibanChecksum = iban => BigInt([...iban.slice(4), ...iban.slice(0, 4)].map(char => parseInt(char, 36)).join('')) % 97n === 1n;

export function findIbans(value, limit = 2) {
  const text = String(value || '').replace(/&#?\w+;/g, ' ').replace(/[\u00ad\u034f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, '').replace(/\r\n?/g, '\n');
  const found = new Set();
  let end = 0;
  for (const start of text.matchAll(/(?<![\p{L}\p{N}])([A-Z]{2})(?!00|01|99)\d{2}/gu)) {
    const length = ibanLengths[start[1]];
    if (!length || start.index < end) continue;
    // Between the characters: spaces, one line break or a hyphen. After the last one the word must end.
    const rest = new RegExp(`(?:(?:-|[^\\S\\n]*(?:\\n[^\\S\\n]*)?)[A-Z\\d]){${length - 4}}(?![\\p{L}\\p{N}])`, 'uy');
    rest.lastIndex = start.index + 4;
    const match = rest.exec(text);
    if (!match) continue;
    const iban = start[0] + match[0].replace(/[^A-Z\d]/g, '');
    // Every country has more digits than this: words in capitals after «NL10» are not an account.
    if (iban.replace(/\D/g, '').length < 10 || !ibanChecksum(iban)) continue;
    found.add(iban);
    end = rest.lastIndex;
    if (found.size === limit) break;
  }
  return [...found];
}

// Cmd+Z goes by the letter: where Z is on an English keyboard, a French one has W (Cmd+W closes the tab), a German one Y.
// A layout without Latin letters (Russian «я») goes by the place of the key.
export function isUndoKey({ key = '', code = '', metaKey, ctrlKey, altKey, shiftKey }) {
  if (!metaKey || ctrlKey || altKey || shiftKey) return false;
  return key.toLowerCase() === 'z' || (code === 'KeyZ' && /^\p{L}$/u.test(key) && !/\p{Script=Latin}/u.test(key));
}

// «2 ч 40 мин», «2 ч», «40 мин».
export function formatMinutes(minutes) {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (!hours) return `${rest} мин`;
  return rest ? `${hours} ч ${rest} мин` : `${hours} ч`;
}
