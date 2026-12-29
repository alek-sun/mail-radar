const monthNames = new Map([
  ['января', 1], ['январь', 1], ['февраля', 2], ['февраль', 2], ['марта', 3], ['март', 3],
  ['апреля', 4], ['апрель', 4], ['мая', 5], ['май', 5], ['июня', 6], ['июнь', 6],
  ['июля', 7], ['июль', 7], ['августа', 8], ['август', 8], ['сентября', 9], ['сентябрь', 9],
  ['октября', 10], ['октябрь', 10], ['ноября', 11], ['ноябрь', 11], ['декабря', 12], ['декабрь', 12]
]);

const monthPattern = [...monthNames.keys()].sort((a, b) => b.length - a.length).join('|');

function toIsoDate(year, month, day) {
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return '';
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function upcomingYearlessDate(day, month, emailDate) {
  const referenceDate = /^\d{4}-\d{2}-\d{2}/.exec(String(emailDate || ''))?.[0];
  const referenceYear = referenceDate ? Number(referenceDate.slice(0, 4)) : new Date().getFullYear();
  let year = referenceYear;
  let result = toIsoDate(year, month, day);
  if (result && referenceDate && result < referenceDate) result = toIsoDate(++year, month, day);
  return result;
}

function parseHeadlineDate(headline, emailDate) {
  const match = String(headline || '').match(new RegExp(`(?:^|[^\\p{L}\\d])(\\d{1,2})\\s+(${monthPattern})(?:\\s+(\\d{4})(?:\\s*г(?:ода)?)?)?`, 'iu'));
  if (!match) return null;
  const day = Number(match[1]);
  const month = monthNames.get(match[2].toLocaleLowerCase('ru-RU'));
  const date = match[3] ? toIsoDate(Number(match[3]), month, day) : upcomingYearlessDate(day, month, emailDate);
  return date ? { date, day, month } : null;
}

function weekdayFromTitle(title) {
  const text = String(title || '').toLocaleLowerCase('ru-RU');
  const weekdays = [
    /понедельн/, /вторник/, /сред/, /четверг/, /пятниц/, /суббот/, /воскрес/
  ];
  return weekdays.findIndex(pattern => pattern.test(text));
}

function nextWeekdayOnOrAfter(dateValue, weekday) {
  const [year, month, day] = dateValue.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  const utcWeekday = (weekday + 1) % 7;
  const offset = (utcWeekday - date.getUTCDay() + 7) % 7;
  date.setUTCDate(date.getUTCDate() + offset);
  return toIsoDate(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
}

export function normalizeCalendarEvents(events, { emailDate, headline } = {}) {
  const headlineDate = parseHeadlineDate(headline, emailDate);
  if (!headlineDate || !Array.isArray(events)) return events || [];

  return events.map(event => {
    if (!event || typeof event.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(event.date)) return event;
    const [, eventMonth, eventDay] = event.date.split('-').map(Number);
    const weekday = weekdayFromTitle(event.title);
    if (weekday >= 0 && eventMonth === headlineDate.month) {
      return { ...event, date: nextWeekdayOnOrAfter(headlineDate.date, weekday) };
    }
    if (eventDay === headlineDate.day) return { ...event, date: headlineDate.date };
    return event;
  });
}

export function normalizeSummaryDateYear(summary, { emailDate, headline } = {}) {
  const headlineDate = parseHeadlineDate(headline, emailDate);
  if (!headlineDate || typeof summary !== 'string') return summary || '';
  const year = Number(headlineDate.date.slice(0, 4));
  const expression = new RegExp(`(^|[^\\p{L}\\d])(\\d{1,2})\\s+(${monthPattern})\\s+(\\d{4})(?=\\s*(?:года|г\\.?))`, 'giu');
  return summary.replace(expression, (full, prefix, dayText, monthText, yearText) => {
    const month = monthNames.get(monthText.toLocaleLowerCase('ru-RU'));
    if (Number(dayText) !== headlineDate.day || month !== headlineDate.month || Number(yearText) === year) return full;
    return full.replace(yearText, String(year));
  });
}

export function calendarEventKey(event) {
  return JSON.stringify([event.date, event.title, event.kind, event.location || '']);
}

export function filterExcludedEvents(events, excludedKeys = []) {
  const excluded = new Set(excludedKeys);
  return (events || []).filter(event => !excluded.has(calendarEventKey(event)));
}

export function restoreExcludedEvents(events, excludedKeys = []) {
  const restored = [...(events || [])];
  const knownKeys = new Set(restored.map(calendarEventKey));
  for (const key of excludedKeys) {
    let values;
    try { values = JSON.parse(key); }
    catch { continue; }
    if (!Array.isArray(values) || values.length !== 4) continue;
    const [date, title, kind, location] = values;
    const event = { date, title, kind, location };
    if (typeof date !== 'string' || typeof title !== 'string' || !['appointment', 'meeting', 'reminder', 'deadline'].includes(kind)) continue;
    const eventKey = calendarEventKey(event);
    if (knownKeys.has(eventKey)) continue;
    knownKeys.add(eventKey);
    restored.push(event);
  }
  return restored;
}

// Events hidden from the page's calendar («Скрыть из календаря»): { [letter id]: [[key, …], …] }, one list of keys per
// hidden event. After a language change the event's new key joins the old one: a letter in the trash keeps its old titles
// and must come back with the event still hidden. The functions return a new object, or the same one if nothing changes.
const hiddenOf = (marks, id) => (Object.hasOwn(marks, id) ? marks[id] : []);

export function isHiddenEvent(marks, id, event) {
  const key = calendarEventKey(event);
  return hiddenOf(marks, id).some(keys => keys.includes(key));
}

export function hideEvent(marks, id, event) {
  return isHiddenEvent(marks, id, event) ? marks : { ...marks, [id]: [...hiddenOf(marks, id), [calendarEventKey(event)]] };
}

export function showEvent(marks, id, event) {
  if (!isHiddenEvent(marks, id, event)) return marks;
  const key = calendarEventKey(event);
  const { [id]: own, ...rest } = marks;
  const left = own.filter(keys => !keys.includes(key));
  return left.length ? { ...rest, [id]: left } : rest;
}

// `before` and `after` are the same events in the same order, so equal titles are not mixed up.
export function carryHiddenEvents(marks, id, before, after) {
  const own = hiddenOf(marks, id);
  const next = own.map(keys => {
    const added = (before || []).flatMap((event, index) => (after?.[index] && keys.includes(calendarEventKey(event)) ? [calendarEventKey(after[index])] : []));
    return [...new Set([...keys, ...added])];
  });
  return next.some((keys, index) => keys.length !== own[index].length) ? { ...marks, [id]: next } : marks;
}

// A mark goes once the letter is known nowhere and the event is over. Until then it stays: a shorter period drops letters
// that a longer one brings back.
export function pruneHiddenEvents(marks, knownIds, today) {
  const isAhead = key => { try { return JSON.parse(key)[0] >= today; } catch { return false; } };
  const entries = Object.entries(marks);
  const left = entries.map(([id, own]) => [id, knownIds.has(id) ? own : own.filter(keys => keys.some(isAhead))]).filter(([, own]) => own.length);
  return left.length === entries.length && left.every(([id, own]) => own.length === marks[id].length) ? marks : Object.fromEntries(left);
}

// The events of the letters as { mail, event }, apart: what the calendar shows and what is hidden from it.
export function splitHiddenEvents(mails, marks) {
  const shown = [];
  const hidden = [];
  for (const mail of mails) for (const event of mail.events || []) (isHiddenEvent(marks, mail.id, event) ? hidden : shown).push({ mail, event });
  return { shown, hidden };
}

export function upcomingEvents(events, today, limit = 8) {
  return events.filter(event => event.date >= today).sort((a, b) => a.date.localeCompare(b.date)).slice(0, limit);
}
