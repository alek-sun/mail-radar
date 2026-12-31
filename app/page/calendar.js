// First: the page starts in this order.
import { feedback, isAllowed, rateButtons, ratingsOn } from './ratings.js';
import { ratingOf } from '../feedback.js';
import { language, languages, tr, uiLocale } from '../i18n.js';
import { eventCountdown } from '../mail-helpers.js';
import { splitHiddenEvents, upcomingEvents } from '../calendar-events.js';
import { closeDayPopover, placeDayPopover, renderDayPopover } from './day-popover.js';
import { calendarMatch, calendarSync, calendarSyncHint, renderHiddenEvents, syncEventMenu } from './event-actions.js';
import { capitalize, eventKinds, isoDate, markBriefly, newEventAge, renderCalendarEvent } from './event-row.js';
import { customCategoryFor, customIds, isCustomCategory } from './filters.js';
import { categoryLabels, categoryOf, messageCategories, updateCurrentDateTime } from './header.js';
import { $, serverKnowsLanguage } from './language.js';
import { setRollingText } from './progress.js';
import { reducedMotion, shared } from './state.js';
import { todaySheet } from './today.js';

// «Этот день» (today only): Dutch and world holidays and a few facts (/api/day-facts), kept for the session.
// The first time the facts appear in an opened popover they play in: chips pop, lines slide in, years spin like a slot machine.
export const dayFactsCache = new Map();
function spinYear(element, year) {
  const target = String(year);
  element.textContent = target;
  if (reducedMotion.matches) return;
  const started = performance.now();
  const settle = index => 380 + index * 140;
  const frame = now => {
    const elapsed = now - started;
    element.textContent = [...target].map((digit, index) => (elapsed >= settle(index) ? digit : String(Math.floor(Math.random() * 10)))).join('');
    if (elapsed < settle(target.length - 1)) requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
function loadDayFacts(date, regenerate = false) {
  if (dayFactsCache.has(date) && !regenerate) return;
  dayFactsCache.set(date, { status: 'loading' });
  serverKnowsLanguage.then(() => fetch(`/api/day-facts?date=${date}${regenerate ? '&regenerate=1' : ''}`))
    .then(response => (response.ok ? response.json() : Promise.reject(new Error(String(response.status)))))
    .then(data => {
      dayFactsCache.set(date, { status: 'ok', data });
      // Without Wikipedia or the model the answer is partial: ask again a bit later.
      if (!data.complete) setTimeout(() => dayFactsCache.delete(date), 60_000);
    }, () => {
      dayFactsCache.set(date, { status: 'error' });
      setTimeout(() => dayFactsCache.delete(date), 30_000);
    })
    .finally(() => {
      // Swap only this block, so a time being edited in the popover stays as it is.
      const block = todaySheet?.dataset.date === date && todaySheet.querySelector('.day-facts');
      if (block) block.replaceWith(dayFactsBlock(date));
    });
}
// The server sends up to six facts; three are shown, the rest are spare. A rated one gives its place to the
// next spare one and stays away; with «Лайки и дизлайки» switched off only the rejected ones do.
const dayFactsShownAtOnce = 3;
let dayFactsOnPage = null; // the entry of the block on the page
function dayFactPlaces(entry) {
  const allowed = entry.data.facts.filter(fact => isAllowed({ source: 'day', text: fact.text }) && !(ratingsOn && ratingOf(feedback, 'day', fact.text)));
  const before = entry.places || allowed.slice(0, dayFactsShownAtOnce);
  const spare = allowed.filter(fact => !before.includes(fact));
  const places = before.map(fact => (allowed.includes(fact) ? fact : spare.shift())).filter(Boolean);
  entry.places = [...places, ...spare.slice(0, dayFactsShownAtOnce - places.length)];
  entry.hidden = (entry.data.hidden || 0) + entry.data.facts.length - allowed.length;
  return entry.places;
}
export function refreshDayFacts() {
  const block = todaySheet?.querySelector('.day-facts');
  const entry = dayFactsOnPage;
  if (!block || !entry) return;
  const { rendered } = entry;
  const places = dayFactPlaces(entry);
  if (places.length === rendered.length && places.every((fact, index) => fact === rendered[index])) return;
  // The focus stays on the same button of the same place.
  const focused = [...block.querySelectorAll('.day-fact')].findIndex(item => item.contains(document.activeElement));
  const button = document.activeElement.dataset?.rating;
  const next = dayFactsBlock(todaySheet.dataset.date, entry);
  block.replaceWith(next);
  if (focused < 0 || !button) return;
  const items = next.querySelectorAll('.day-fact');
  (items[Math.min(focused, items.length - 1)]?.querySelector(`[data-rating="${button}"]`) || next.querySelector('.day-facts-again')).focus();
}
export function dayFactsBlock(date, known = null) {
  if (!known) loadDayFacts(date);
  const entry = known || dayFactsCache.get(date);
  dayFactsOnPage = entry?.data ? entry : null;
  const section = document.createElement('section');
  section.className = 'day-facts';
  section.setAttribute('aria-label', 'Этот день');
  if (entry?.status === 'loading') {
    section.setAttribute('aria-busy', 'true');
    for (const width of ['92%', '76%', '84%']) {
      const line = document.createElement('span');
      line.className = 'skeleton-line';
      line.style.width = width;
      section.append(line);
    }
    return section;
  }
  const data = entry?.data;
  if (!data) {
    const note = document.createElement('p');
    note.className = 'day-facts-empty';
    note.textContent = 'Факты об этом дне не загрузились. Откройте день ещё раз чуть позже.';
    section.append(note);
    return section;
  }
  const animate = !shared.dayFactsShown;
  shared.dayFactsShown = true;
  if (animate) section.classList.add('is-playing');
  // The country of the interface language (i18n.js): its flag on its holidays and facts.
  const flags = Object.fromEntries(languages.map(item => [item.country.toLowerCase(), item.flag]));
  const holidayTitles = Object.fromEntries(languages.map(item => [item.country.toLowerCase(), `Праздник ${item.inCountry}`]));
  const holidays = [...(data.localHolidays || []).map(name => ({ name, country: data.country || '' })), ...data.holidays.map(name => ({ name, country: '' }))];
  if (holidays.length) {
    const list = document.createElement('div');
    list.className = 'day-holidays';
    for (const holiday of holidays) {
      const chip = document.createElement('span');
      chip.className = `day-holiday${holiday.country ? ' is-local' : ''}`;
      chip.textContent = `${flags[holiday.country] ? `${flags[holiday.country]} ` : '🎉 '}${holiday.name}`;
      chip.style.setProperty('--i', String(list.children.length));
      chip.title = holidayTitles[holiday.country] || 'Праздник в мире';
      list.append(chip);
    }
    section.append(list);
  }
  const facts = dayFactPlaces(entry);
  entry.rendered = facts;
  if (facts.length) {
    const list = document.createElement('ul');
    list.className = 'day-facts-list';
    for (const fact of facts) {
      const item = document.createElement('li');
      const country = fact.country || '';
      item.className = `day-fact${country ? ' is-local' : ''}`;
      const year = document.createElement('span');
      year.className = 'day-fact-year';
      if (fact.year && animate) setTimeout(() => spinYear(year, fact.year), 120 * (list.children.length + holidays.length));
      else year.textContent = fact.year ? String(fact.year) : '';
      item.style.setProperty('--i', String(list.children.length + holidays.length));
      // The fact opens a Google search for it (text and year) in a new tab.
      const text = document.createElement('a');
      text.className = 'day-fact-link';
      text.href = `https://www.google.com/search?q=${encodeURIComponent(`${fact.text} ${fact.year || ''}`.trim())}`;
      text.target = '_blank';
      text.rel = 'noreferrer noopener';
      text.title = 'Найти в Google';
      text.textContent = `${flags[country] ? `${flags[country]} ` : ''}${fact.text}`;
      const target = { source: 'day', text: fact.text, topic: fact.topic, lang: data.lang || language() };
      item.append(year, text, rateButtons(target, { snapshot: () => { const { places } = entry; return () => { entry.places = places; }; } }));
      list.append(item);
    }
    section.append(list);
  }
  const someHidden = facts.length < dayFactsShownAtOnce && entry.hidden > 0;
  // Wikipedia or the model did not answer: that is not the same as nothing found.
  const failed = !data.complete && !facts.length;
  if (someHidden || failed || (!holidays.length && !facts.length)) {
    const note = document.createElement('p');
    note.className = 'day-facts-empty';
    note.textContent = someHidden ? 'Остальные факты скрыты: нажмите «Перегенерировать».' : failed ? 'Факты об этом дне не загрузились. Откройте день ещё раз чуть позже.' : 'Ничего примечательного об этом дне не нашлось.';
    section.append(note);
  }
  // Other facts of the same day: the server asks the model again and keeps the new ones.
  const again = document.createElement('button');
  again.type = 'button';
  again.className = 'day-facts-again';
  again.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.3-5.6M20 4v5h-5"/></svg><span>Перегенерировать</span>';
  again.addEventListener('click', event => {
    event.stopPropagation();
    shared.dayFactsShown = false;
    loadDayFacts(date, true);
    section.replaceWith(dayFactsBlock(date));
  });
  section.append(again);
  return section;
}

function openDayPopover(date) {
  closeDayPopover();
  shared.dayPopover = document.createElement('div');
  shared.dayPopover.className = 'day-popover';
  shared.dayPopover.dataset.date = date;
  shared.dayPopover.setAttribute('role', 'dialog');
  shared.dayPopover.addEventListener('click', clickEvent => clickEvent.stopPropagation());
  document.body.append(shared.dayPopover);
  renderDayPopover();
}

document.addEventListener('click', () => { if (shared.dayPopover) closeDayPopover(); });
document.addEventListener('keydown', event => { if (event.key === 'Escape' && shared.dayPopover) closeDayPopover(); });
window.addEventListener('resize', placeDayPopover);
window.addEventListener('scroll', placeDayPopover, { passive: true });

// The divider before «Маркетинг» and «Архив» makes sense only when they share a row with other tabs.
new ResizeObserver(() => {
  const archive = document.querySelector('.marketing-tab');
  if (!archive) return;
  archive.classList.remove('is-line-start');
  const tabs = [...archive.parentElement.querySelectorAll('.category-tab:not([hidden])')];
  const previous = tabs.slice(0, tabs.indexOf(archive)).at(-1);
  archive.classList.toggle('is-line-start', Boolean(previous) && archive.offsetTop > previous.offsetTop + 4);
}).observe($('#category-tabs'));

// The calendar follows the open category; «Все» and «Архив» show every active mail.
function calendarFilterLabel() {
  if (messageCategories.includes(shared.activeCategory)) return categoryLabels[shared.activeCategory];
  return isCustomCategory(shared.activeCategory) ? customCategoryFor(shared.activeCategory)?.name || '' : '';
}

export function calendarMessages() {
  if (messageCategories.includes(shared.activeCategory)) return shared.allMessages.filter(item => categoryOf(item) === shared.activeCategory);
  if (isCustomCategory(shared.activeCategory)) {
    const ids = customIds(shared.activeCategory);
    return shared.allMessages.filter(item => ids.has(item.id));
  }
  return shared.allMessages;
}

export function renderCalendar() {
  updateCurrentDateTime();
  const eventsByDate = new Map();
  const { shown, hidden } = splitHiddenEvents(calendarMessages(), shared.hiddenEvents);
  for (const { mail, event } of shown) {
    if (!eventsByDate.has(event.date)) eventsByDate.set(event.date, []);
    eventsByDate.get(event.date).push({ ...event, mail, isNew: shared.newMessageIds.has(mail.id) });
  }
  const monthCount = shared.calendarExpanded ? 3 : 1;
  const months = Array.from({ length: monthCount }, (_, index) => new Date(shared.calendarMonth.getFullYear(), shared.calendarMonth.getMonth() + index, 1));
  const todayDate = isoDate(new Date());
  const monthKey = date => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-`;
  if (shared.selectedCalendarDate && !months.some(date => shared.selectedCalendarDate.startsWith(monthKey(date)))) shared.selectedCalendarDate = '';

  const monthName = (date, withYear) => new Intl.DateTimeFormat(uiLocale(), withYear ? { month: 'long', year: 'numeric' } : { month: 'long' }).format(date);
  const first = months[0];
  const last = months.at(-1);
  const calendarTitle = monthCount === 1 ? capitalize(monthName(first, true))
    : first.getFullYear() === last.getFullYear() ? `${capitalize(monthName(first))} – ${monthName(last, true)}`
    : `${capitalize(monthName(first, true))} – ${monthName(last, true)}`;
  setRollingText($('#calendar-title'), calendarTitle);
  // With a mouse the «Сегодня» button shows only while the first month is not the current one.
  $('#calendar-title').closest('.calendar-head').classList.toggle('is-other-month', !todayDate.startsWith(monthKey(first)));
  const container = $('#calendar-days');
  container.classList.toggle('is-multi', monthCount > 1);
  container.replaceChildren(...months.map(date => renderCalendarMonth(date, eventsByDate, todayDate)));
  renderCalendarEvents(eventsByDate, hidden, todayDate);
  syncEventMenu();
}

function renderCalendarMonth(monthStart, eventsByDate, todayDate) {
  const year = monthStart.getFullYear();
  const month = monthStart.getMonth();
  const block = document.createElement('section');
  block.className = 'calendar-month';
  const title = document.createElement('h3');
  title.className = 'calendar-month-title';
  title.textContent = capitalize(new Intl.DateTimeFormat(uiLocale(), { month: 'long', year: 'numeric' }).format(monthStart));
  const weekdays = document.createElement('div');
  weekdays.className = 'calendar-grid calendar-weekdays';
  weekdays.setAttribute('aria-hidden', 'true');
  weekdays.innerHTML = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'].map((name, index) => `<span class="calendar-weekday${index >= 5 ? ' weekend' : ''}">${name}</span>`).join('');
  const days = document.createElement('div');
  days.className = 'calendar-grid';
  block.append(title, weekdays, days);
  const offset = (new Date(year, month, 1).getDay() + 6) % 7;
  const count = new Date(year, month + 1, 0).getDate();
  const total = Math.ceil((offset + count) / 7) * 7;
  for (let index = 0; index < total; index++) {
    const day = index - offset + 1;
    const cell = document.createElement('div');
    cell.className = `calendar-cell${index % 7 >= 5 ? ' weekend' : ''}`;
    if (day < 1 || day > count) {
      cell.classList.add('outside');
      days.append(cell);
      continue;
    }
    const date = isoDate(new Date(year, month, day));
    const events = eventsByDate.get(date) || [];
    const newAge = Math.min(...events.map(newEventAge));
    const hasSoonEvents = events.length > 0 && Boolean(eventCountdown(date)?.soon);
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.date = date;
    const allInCalendar = events.length > 0 && calendarSync.status === 'ok' && events.every(item => calendarMatch(item.mail, item));
    button.className = `calendar-day${allInCalendar ? ' in-calendar' : ''}${events.length ? ' has-events' : ''}${hasSoonEvents ? ' soon-events' : ''}${date === todayDate ? ' today' : ''}${date === shared.selectedCalendarDate ? ' selected' : ''}`;
    button.textContent = String(day);
    markBriefly(button, 'is-new-flash', newAge, 1_500);
    button.setAttribute('aria-label', `${day}${date === todayDate ? tr(', сегодня') : ''}${events.length ? tr(`, событий: ${events.map(event => event.title).join(', ')}`) : ''}`);
    button.setAttribute('aria-pressed', String(date === shared.selectedCalendarDate));
    button.title = events.map(event => `${tr(eventKinds[event.kind] || 'Событие')}: ${event.title}`).join('\n');
    button.addEventListener('click', clickEvent => {
      clickEvent.stopPropagation();
      shared.selectedCalendarDate = shared.selectedCalendarDate === date ? '' : date;
      renderCalendar();
      if (shared.selectedCalendarDate && events.length) openDayPopover(date);
      else closeDayPopover();
    });
    cell.append(button);
    days.append(cell);
  }
  return block;
}

function renderCalendarEvents(eventsByDate, hidden, todayDate) {
  const detail = $('#calendar-events');
  detail.replaceChildren();
  const head = document.createElement('div');
  head.className = 'calendar-events-head';
  const heading = document.createElement('h3');
  head.append(heading);
  detail.append(head);
  const hint = calendarSyncHint();
  if (hint) detail.append(hint);
  let list;
  if (shared.selectedCalendarDate) {
    heading.textContent = capitalize(new Intl.DateTimeFormat(uiLocale(), { day: 'numeric', month: 'long', weekday: 'long' }).format(new Date(`${shared.selectedCalendarDate}T12:00:00`)));
    const showAll = document.createElement('button');
    showAll.type = 'button';
    showAll.className = 'link-button';
    showAll.textContent = 'Все ближайшие';
    showAll.addEventListener('click', () => { shared.selectedCalendarDate = ''; renderCalendar(); });
    head.append(showAll);
    list = eventsByDate.get(shared.selectedCalendarDate) || [];
  } else {
    heading.textContent = 'Ближайшие события';
    const filter = calendarFilterLabel();
    if (filter) {
      const chip = document.createElement('span');
      chip.className = 'calendar-filter';
      chip.textContent = filter;
      chip.title = 'Показаны события писем этой категории';
      heading.append(chip);
    }
    list = upcomingEvents([...eventsByDate.values()].flat(), todayDate);
  }
  if (!list.length) {
    const empty = document.createElement('p');
    empty.className = 'calendar-events-empty';
    empty.textContent = shared.selectedCalendarDate ? 'В этот день событий нет.'
      : calendarFilterLabel() ? `В категории «${calendarFilterLabel()}» ближайших событий нет.` : 'Ближайших событий из писем нет.';
    detail.append(empty);
  }
  for (const event of list) detail.append(renderCalendarEvent(event));
  const hiddenHere = hidden.filter(({ event }) => (shared.selectedCalendarDate ? event.date === shared.selectedCalendarDate : event.date >= todayDate))
    .sort((a, b) => a.event.date.localeCompare(b.event.date));
  if (hiddenHere.length) detail.append(renderHiddenEvents(hiddenHere));
}
