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
