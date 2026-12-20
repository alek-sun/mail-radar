// Mail and activity statistics for the owl, kept for a year in little space: recent days one by one, older ones
// folded into weeks, every name list cut to its top entries. The model gets a short ready summary, not the raw data.

export const keepDays = 35;
export const keepWeekDays = 371;
const topSize = 10;

export const localDay = date => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const dayDate = key => new Date(`${key}T12:00:00`);
const shiftDay = (key, offset) => { const date = dayDate(key); date.setDate(date.getDate() + offset); return localDay(date); };
// A week is keyed by its Monday.
export function weekOf(key) {
  const date = dayDate(key);
  date.setDate(date.getDate() - (date.getDay() + 6) % 7);
  return localDay(date);
}

export function topEntries(map, size = topSize) {
  return Object.fromEntries(Object.entries(map || {}).sort((a, b) => b[1] - a[1]).slice(0, size));
}
// Unbounded name lists keep only their top; other maps (categories, actions, languages) are small and kept whole.
const trimmed = { senders: topSize, adShops: topSize, domains: topSize, words: 20 };
// Sums two buckets of the same shape: numbers add up, arrays add by position, maps add key by key, averages stay {sum, count}.
export function mergeBucket(target = {}, source = {}) {
  const out = { ...target };
  for (const [key, value] of Object.entries(source)) {
    if (typeof value === 'number') out[key] = (out[key] || 0) + value;
    else if (Array.isArray(value)) out[key] = value.map((item, index) => (out[key]?.[index] || 0) + item);
    else if (value && typeof value === 'object') {
      if ('sum' in value && 'count' in value) out[key] = { sum: (out[key]?.sum || 0) + value.sum, count: (out[key]?.count || 0) + value.count };
      else {
        const merged = mergeBucket(out[key], value);
        out[key] = trimmed[key] ? topEntries(merged, trimmed[key]) : merged;
      }
    }
  }
  return out;
}
// Days older than keepDays go into their week; weeks older than a year are dropped.
export function compact(store, today = localDay(new Date())) {
  store.days ??= {};
  store.weeks ??= {};
  const oldest = shiftDay(today, -(keepDays - 1));
  for (const key of Object.keys(store.days)) {
    if (key >= oldest) continue;
    const week = weekOf(key);
    store.weeks[week] = mergeBucket(store.weeks[week], store.days[key]);
    delete store.days[key];
  }
  const yearAgo = shiftDay(today, -keepWeekDays);
  for (const key of Object.keys(store.weeks)) if (key < yearAgo) delete store.weeks[key];
  return store;
}
// Buckets of a period: days inside it and folded weeks whose Monday falls inside it.
function bucketsIn(store, from, to) {
  const days = Object.entries(store?.days || {}).filter(([key]) => key >= from && key <= to);
  const weeks = Object.entries(store?.weeks || {}).filter(([key]) => key >= from && key <= to);
  return [...weeks, ...days];
}

// Words of subjects and headlines: no service words, forms merged by their first letters, the shortest form shown.
const stopWords = new Set(`это этот эта эти того тому того такой такая также только очень может можно будет будут было были была есть нужно надо
более менее после перед через между около ваше ваша ваши вашего вашей ваших ваш свой своя свои всего всех весь вся всё
наша наши наш нашей который которая которые когда где куда если чтобы потому поэтому теперь сейчас сегодня завтра вчера
письмо письма письме писем сообщение сообщения уведомление уведомления новое новая новые новый
your with from that this have will about more than what when there their they them into just been were here only
also just like need please today ours yours some other http https www
voor naar maar niet zijn hebt heeft deze over door wordt worden jouw onze meer vandaag alle hier`.split(/\s+/));
export function wordsOf(text) {
  return (String(text || '').toLowerCase().replace(/ё/g, 'е').match(/[a-zа-я]{4,}/g) || []).filter(word => !stopWords.has(word));
}
// A rough stem: common endings cut, then the first letters.
const stemOf = word => {
  const cut = /[а-я]/.test(word) ? word.replace(/(ами|ями|ого|его|ому|ему|ов|ев|ей|ам|ям|ах|ях|ом|ем|ой|ий|ый|ая|ое|ые|ую|а|я|ы|и|у|ю|е|о|ь)$/, '') : word.replace(/(ing|ed|es|s|en)$/, '');
  return (cut.length >= 3 ? cut : word).slice(0, 7);
};
export function countWords(texts) {
  const stems = {};
  for (const text of texts) for (const word of new Set(wordsOf(text))) {
    const entry = stems[stemOf(word)] ??= { word, count: 0 };
    entry.count++;
    if (word.length < entry.word.length) entry.word = word;
  }
  return Object.fromEntries(Object.values(stems).map(entry => [entry.word, entry.count]));
}
export function langOf(text) {
  const value = String(text || '');
  if (/[а-яё]/i.test(value)) return 'ru';
  if (/\b(de|het|een|van|voor|naar|jouw|uw|niet|bij|wij|onze)\b/i.test(value) || /ij/i.test(value) && /\b(en|op|te)\b/i.test(value)) return 'nl';
  return /[a-z]/i.test(value) ? 'en' : 'other';
}
export const sizeOf = bytes => !bytes ? null : bytes < 15_000 ? 'short' : bytes < 80_000 ? 'medium' : 'long';
export const domainOf = email => (String(email || '').toLowerCase().match(/@([a-z0-9.-]+)$/)?.[1] || '').replace(/^(mail|email|e|news|info|noreply|no-reply)\./, '');

// Facts of all fetched mail of a day (also unimportant): languages, sizes, attachments, domains.
export function mailMetaOf(items) {
  const byDay = {};
  for (const item of items) {
    const date = new Date(item.date);
    if (Number.isNaN(date.getTime())) continue;
    const meta = byDay[localDay(date)] ??= { all: 0, attached: 0, langs: {}, sizes: {}, domains: {} };
    meta.all++;
    if (item.attach) meta.attached++;
    const lang = langOf(item.subject);
    meta.langs[lang] = (meta.langs[lang] || 0) + 1;
    const size = sizeOf(item.size);
    if (size) meta.sizes[size] = (meta.sizes[size] || 0) + 1;
    const domain = domainOf(item.senderEmail);
    if (domain) meta.domains[domain] = (meta.domains[domain] || 0) + 1;
  }
  for (const meta of Object.values(byDay)) meta.domains = topEntries(meta.domains);
  return byDay;
}

const sumOf = (buckets, pick) => buckets.reduce((total, [, bucket]) => total + (pick(bucket) || 0), 0);
const mergedOf = (buckets, pick) => { const map = {}; for (const [, bucket] of buckets) for (const [key, value] of Object.entries(pick(bucket) || {})) map[key] = (map[key] || 0) + value; return map; };
const averageOf = (buckets, pick) => { let sum = 0, count = 0; for (const [, bucket] of buckets) { sum += pick(bucket)?.sum || 0; count += pick(bucket)?.count || 0; } return count ? sum / count : null; };
const topList = (map, size = 5) => Object.entries(map).sort((a, b) => b[1] - a[1]).slice(0, size);
const hoursOf = (buckets, pick) => buckets.reduce((hours, [, bucket]) => (pick(bucket) || []).map((value, hour) => hours[hour] + value), new Array(24).fill(0));
const peak = hours => hours.map((value, hour) => [hour, value]).filter(([, value]) => value).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([hour]) => hour);
const share = (part, whole) => whole ? Math.round(100 * part / whole) : null;
const change = (now, before) => before ? Math.round(100 * (now - before) / before) : null;

const categoryNames = { security: 'безопасность', appointments: 'события', finance: 'финансы', other: 'остальное' };
const langNames = { ru: 'русский', en: 'английский', nl: 'нидерландский', other: 'другие' };
const sizeNames = { short: 'короткие', medium: 'средние', long: 'длинные' };
export const activityLabels = { visit: 'заходы', 'check-manual': 'проверки вручную', check: 'проверки почты', archive: 'в архив', trash: 'в корзину', untrash: 'из корзины', restore: 'из архива', 'archive-read': '«Архивировать прочитанные»', 'read-toggle': 'отметки прочитанности', unsubscribe: 'отписки', 'trash-many': 'реклама пачкой в корзину', details: 'открыты подробности', attachment: 'открыты вложения', 'calendar-add': 'события в календарь', 'calendar-event-delete': 'события удалены', search: 'поиски', tab: 'вкладки', link: 'ссылки из писем', sheet: '«Этот день»', 'owl-click': 'клики по сове', 'mouse-click': 'клики по мышке', wave: 'волны по полосе', shortcut: 'горячие клавиши', theme: 'смена темы', style: 'смена стиля', 'calendar-click': 'клики по календарю' };

// One period of mail in a few short fields.
export function mailPeriod(store, from, to) {
  const buckets = bucketsIn(store, from, to);
  if (!buckets.length) return null;
  const important = sumOf(buckets, bucket => (bucket.important || 0) + (bucket.archived || 0));
  const all = sumOf(buckets, bucket => bucket.meta?.all);
  const hours = hoursOf(buckets, bucket => bucket.hours);
  const named = (map, names) => Object.fromEntries(topList(map, 6).map(([key, value]) => [names[key] || key, value]));
  return {
    дней_с_данными: buckets.reduce((total, [key]) => total + (store.weeks?.[key] && !store.days?.[key] ? 7 : 1), 0),
    всего_писем: all || null, важных: important, рекламы: sumOf(buckets, bucket => bucket.ads), событий: sumOf(buckets, bucket => bucket.events),
    в_архиве: sumOf(buckets, bucket => bucket.archived), с_вложениями: sumOf(buckets, bucket => bucket.meta?.attached) || null,
    новых_отправителей: sumOf(buckets, bucket => bucket.newSenders) || null,
    категории: named(mergedOf(buckets, bucket => bucket.categories), categoryNames),
    отправители: topList(mergedOf(buckets, bucket => bucket.senders), 4).map(([name]) => name),
    домены: topList(mergedOf(buckets, bucket => bucket.meta?.domains), 4).map(([name]) => name),
    реклама_от: topList(mergedOf(buckets, bucket => bucket.adShops), 3).map(([name]) => name),
    языки: named(mergedOf(buckets, bucket => bucket.meta?.langs), langNames),
    длина: named(mergedOf(buckets, bucket => bucket.meta?.sizes), sizeNames),
    слова: topList(mergedOf(buckets, bucket => bucket.words), 8).map(([word]) => word),
    часы_пик: peak(hours), ночью_0_5: hours.slice(0, 5).reduce((a, b) => a + b, 0),
    самый_почтовый_день_недели: busiestWeekday(Object.entries(store.days || {}).filter(([key]) => key >= from && key <= to))
  };
}
// Only single days know their weekday; folded weeks do not.
const weekdayNames = ['воскресенье', 'понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота'];
function busiestWeekday(days) {
  const counts = new Array(7).fill(0);
  for (const [key, bucket] of days) counts[dayDate(key).getDay()] += (bucket.important || 0) + (bucket.archived || 0);
  const max = Math.max(...counts);
  return max ? weekdayNames[counts.indexOf(max)] : null;
}
export function activityPeriod(store, from, to) {
  const buckets = bucketsIn(store, from, to);
  if (!buckets.length) return null;
  const counts = mergedOf(buckets, bucket => bucket.counts);
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const visits = counts.visit || 0;
  const minutes = Math.round(sumOf(buckets, bucket => bucket.secs) / 60);
  const firstAction = averageOf(buckets, bucket => bucket.firstAction);
  const toZero = averageOf(buckets, bucket => bucket.toZero);
  const actions = total - visits - (counts.check || 0);
  return {
    дней_с_заходами: buckets.filter(([, bucket]) => bucket.counts?.visit).length, заходов: visits, минут_на_странице: minutes || null,
    минут_за_заход: visits && minutes ? +(minutes / visits).toFixed(1) : null,
    секунд_до_первого_действия: firstAction == null ? null : Math.round(firstAction),
    минут_до_разбора_новых: toZero == null ? null : Math.round(toZero / 60),
    действия: Object.fromEntries(topList(counts, 8).filter(([type]) => !['visit', 'check'].includes(type)).map(([type, value]) => [activityLabels[type] || type, value])),
    доля_горячих_клавиш: share(counts.shortcut || 0, actions), проверок_автоматических: (counts.check || 0) - (counts['check-manual'] || 0),
    вкладки: Object.fromEntries(topList(mergedOf(buckets, bucket => bucket.tabs), 3)),
    часы_пик: peak(hoursOf(buckets, bucket => bucket.hours))
  };
}

// Records, streaks and changes counted here, so the model only has to put them into words.
function highlights(mail, activity, today) {
  const out = {};
  const days = Object.entries(mail?.days || {});
  const best = days.sort((a, b) => ((b[1].important || 0) + (b[1].archived || 0)) - ((a[1].important || 0) + (a[1].archived || 0)))[0];
  if (best) out.самый_почтовый_день_за_месяц = { дата: best[0], важных: (best[1].important || 0) + (best[1].archived || 0) };
  const weeks = Object.entries(mail?.weeks || {});
  const bestWeek = weeks.sort((a, b) => ((b[1].important || 0) + (b[1].archived || 0)) - ((a[1].important || 0) + (a[1].archived || 0)))[0];
  if (bestWeek) out.рекордная_неделя_года = { с: bestWeek[0], важных: (bestWeek[1].important || 0) + (bestWeek[1].archived || 0) };
  let streak = 0;
  for (let offset = 0; activity?.days?.[shiftDay(today, -offset)]?.counts?.visit; offset++) streak++;
  out.дней_подряд_с_заходами = streak;
  // Words of this week that were not among the year's words before it.
  const weekStart = shiftDay(today, -6);
  const before = new Set(Object.keys(mergedOf(bucketsIn(mail, shiftDay(today, -keepWeekDays), shiftDay(weekStart, -1)), bucket => bucket.words)));
  out.новые_слова_недели = topList(mergedOf(bucketsIn(mail, weekStart, today), bucket => bucket.words), 12).map(([word]) => word).filter(word => !before.has(word)).slice(0, 5);
  return out;
}
// Average hours from a letter's arrival to what was done with it, and seconds a check takes.
function reactionOf(reaction = {}) {
  const hours = key => reaction[key]?.count ? +(reaction[key].sum / reaction[key].count).toFixed(1) : null;
  return { часов_до_архива: hours('archive'), часов_до_корзины: hours('trash'), часов_до_подробностей: hours('details'), длительность_одной_проверки_почты_в_секундах: reaction['check-ms']?.count ? Math.round(reaction['check-ms'].sum / reaction['check-ms'].count / 1000) : null };
}
export function statsForModel(stats, now = new Date()) {
  const today = localDay(now);
  const day = offset => shiftDay(today, -offset);
  const mail = (from, to) => mailPeriod(stats, from, to);
  const activity = (from, to) => activityPeriod(stats.activity, from, to);
  const week = mail(day(6), day(0));
  const weekBefore = mail(day(13), day(7));
  return {
    сегодня: today,
    статистика_ведётся_с: [...Object.keys(stats.weeks || {}), ...Object.keys(stats.days || {})].sort()[0] || today,
    почта: { неделя: week, прошлая_неделя: weekBefore, месяц: mail(day(29), day(0)), прошлый_месяц: mail(day(59), day(30)), квартал: mail(day(89), day(0)), год: mail(day(364), day(0)) },
    изменения_за_неделю_в_процентах: week && weekBefore ? { важных: change(week.важных, weekBefore.важных), рекламы: change(week.рекламы, weekBefore.рекламы), событий: change(week.событий, weekBefore.событий) } : null,
    ты_на_сайте: { неделя: activity(day(6), day(0)), прошлая_неделя: activity(day(13), day(7)), месяц: activity(day(29), day(0)), год: activity(day(364), day(0)), скорость: reactionOf(stats.activity?.reaction) },
    заметное: highlights(stats, stats.activity, today)
  };
}
// Drops empty fields, so the summary stays short for the model.
export function prune(value) {
  if (Array.isArray(value)) return value.length ? value : undefined;
  if (value && typeof value === 'object') {
    const out = {};
    for (const [key, item] of Object.entries(value)) { const pruned = prune(item); if (pruned !== undefined) out[key] = pruned; }
    return Object.keys(out).length ? out : undefined;
  }
  return value === null || value === '' ? undefined : value;
}
