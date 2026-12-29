// First: the page starts in this order.
import { archiveMail, findCard, trashMail } from './moves.js';
import { sentences, tr, uiLocale } from '../i18n.js';
import { busyTimeText, calendarOverlaps, extractEventTime, googleCalendarUrl } from '../mail-helpers.js';
import { calendarEventKey, isHiddenEvent } from '../calendar-events.js';
import { gmailUrl } from './accounts.js';
import { renderCalendar } from './calendar.js';
import { api } from './connection.js';
import { closeDayPopover, placeDayPopover, renderDayPopover } from './day-popover.js';
import { expandedIds, fillDetails } from './details.js';
import { escapeText } from './event-row.js';
import { $ } from './language.js';
import { setMessage, showToast } from './notices.js';
import { shared } from './state.js';

// «Скрыть из календаря»: one event leaves the grid, the list and the day popover. The letter, Gmail and Google Calendar
// stay as they are, so it can always come back: «Отменить» or «Скрытые события» under the list.
export const hideEventIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12s3.3-6 9-6 9 6 9 6-3.3 6-9 6-9-6-9-6Z"/><circle cx="12" cy="12" r="2.6"/><path d="M4.5 19.5l15-15"/></svg>';
export const eventRowKey = (mail, event) => `${mail.id}|${calendarEventKey(event)}`;
const findEventRow = key => [...document.querySelectorAll('#calendar-events .calendar-event')].find(row => row.dataset.eventKey === key);
export function setHiddenEvents(marks) {
  const changed = JSON.stringify(marks) !== JSON.stringify(shared.hiddenEvents);
  shared.hiddenEvents = marks;
  return changed;
}
// Draws the calendar again after a change of the marks; a form open on another event stays, with what was typed in it.
// The open details follow in place, row by row: they keep the focus and their own form.
export function redrawCalendar() {
  for (const row of document.querySelectorAll('.details-event')) row.dispatchEvent(new Event('hiddenchange'));
  const form = document.querySelector('#calendar-events .calendar-form');
  const key = form?.closest('.calendar-event')?.dataset.eventKey;
  const focused = form?.contains(document.activeElement) ? document.activeElement : null;
  renderCalendar();
  if (!key) return;
  findEventRow(key)?.querySelector('.calendar-event-body').append(form);
  if (form.isConnected) focused?.focus({ preventScroll: true });
}
// One request at a time: each answer carries all the marks, and a late one would bring back older ones.
let hiddenEventsQueue = Promise.resolve();
async function saveEventHidden(mail, { date, title, kind, location }, hidden) {
  const run = hiddenEventsQueue.then(async () => {
    shared.mailEpoch++;
    try {
      const result = await api('/api/hidden-events', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: mail.id, event: { date, title, kind, location }, hidden }), signal: AbortSignal.timeout(15_000) });
      setHiddenEvents(result.hiddenEvents);
    } finally { shared.mailEpoch++; }
  });
  hiddenEventsQueue = run.catch(() => {});
  await run;
  redrawCalendar();
}
// The eye in the letter's details: the row stays there, dimmed while its event is hidden, and the same button brings it back.
function addDetailsEye(row, mail, event) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'details-link details-event-eye';
  row.dataset.eventKey = eventRowKey(mail, event);
  const isHidden = () => isHiddenEvent(shared.hiddenEvents, mail.id, event);
  const sync = () => {
    const hidden = isHidden();
    row.classList.toggle('is-hidden-event', hidden);
    button.title = hidden ? 'Показать в календаре' : 'Скрыть из календаря';
    button.setAttribute('aria-label', hidden ? `Показать в календаре: ${event.title}` : 'Скрыть из календаря');
    if (hidden) button.textContent = 'Показать в календаре';
    else button.innerHTML = hideEventIcon;
  };
  sync();
  row.addEventListener('hiddenchange', sync);
  button.addEventListener('click', clickEvent => {
    const byKeyboard = !clickEvent.detail;
    void (isHidden() ? returnCalendarEvent(mail, event, { button, byKeyboard }) : hideCalendarEvent(button, mail, event, { byKeyboard }));
  });
  row.querySelector('.details-links').append(button);
}
// After a press in the details the keyboard stays on the same event; the card may have been drawn again meanwhile.
function settleDetailsEye(button, mail, event, byKeyboard) {
  button.disabled = false;
  if (!byKeyboard || (document.activeElement && document.activeElement !== document.body)) return;
  const row = [...document.querySelectorAll('.details-event')].find(item => item.dataset.eventKey === eventRowKey(mail, event));
  row?.querySelector('.details-event-eye')?.focus({ preventScroll: true });
}
export async function hideCalendarEvent(button, mail, event, { byKeyboard = false } = {}) {
  const popoverDate = button.closest('.day-popover')?.dataset.date;
  const eyes = () => [...document.querySelectorAll(popoverDate ? '.day-popover-hide' : '.calendar-event-hide')];
  const index = eyes().indexOf(button);
  button.disabled = true;
  try { await saveEventHidden(mail, event, true); }
  catch (error) {
    button.disabled = false;
    if (byKeyboard) button.focus();
    setMessage(error.message, 'error');
    return;
  }
  // Only the row goes: the times typed for the other events of the day stay.
  if (shared.dayPopover) {
    for (const row of shared.dayPopover.querySelectorAll('.day-popover-event')) if (row.dataset.eventKey === eventRowKey(mail, event)) row.remove();
    if (shared.dayPopover.querySelector('.day-popover-event')) placeDayPopover();
    else closeDayPopover();
  }
  const inGoogle = calendarSync.status === 'ok' && Boolean(calendarMatch(mail, event));
  showToast(sentences('Событие скрыто из календаря, письмо осталось в списке.', inGoogle ? 'В Google Календаре событие остаётся.' : ''), { actionLabel: 'Отменить', onAction: () => void returnCalendarEvent(mail, event) });
  if (button.classList.contains('details-event-eye')) return settleDetailsEye(button, mail, event, byKeyboard);
  // The pressed button is gone: the keyboard goes on from the next event.
  if (!byKeyboard || (document.activeElement && document.activeElement !== document.body)) return;
  const next = eyes()[index] || eyes().at(-1) || document.querySelector(popoverDate ? `.calendar-day[data-date="${popoverDate}"]` : '.hidden-events-toggle');
  next?.focus({ preventScroll: true });
}
async function returnCalendarEvent(mail, event, { button = null, byKeyboard = false } = {}) {
  if (button) button.disabled = true;
  try { await saveEventHidden(mail, event, false); }
  catch (error) {
    if (button) button.disabled = false;
    if (byKeyboard) button?.focus();
    setMessage(error.message, 'error');
    return;
  }
  showToast('Событие снова в календаре.');
  if (button?.classList.contains('details-event-eye')) return settleDetailsEye(button, mail, event, byKeyboard);
  if (byKeyboard) (document.querySelector('.hidden-events-toggle') || findEventRow(eventRowKey(mail, event))?.querySelector('.calendar-event-hide'))?.focus({ preventScroll: true });
}
// «Скрытые события: N» under the list, for the same category and days as the list; a press opens them.
export function renderHiddenEvents(hidden) {
  const section = document.createElement('div');
  section.className = 'hidden-events';
  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'hidden-events-toggle';
  toggle.setAttribute('aria-controls', 'hidden-events-list');
  toggle.innerHTML = '<span></span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>';
  toggle.querySelector('span').textContent = `Скрытые события: ${hidden.length}`;
  const list = document.createElement('ul');
  list.id = 'hidden-events-list';
  list.className = 'hidden-events-list';
  const setOpen = open => {
    shared.hiddenEventsOpen = open;
    toggle.setAttribute('aria-expanded', String(open));
    list.hidden = !open;
  };
  setOpen(shared.hiddenEventsOpen);
  toggle.addEventListener('click', () => setOpen(!shared.hiddenEventsOpen));
  for (const { mail, event } of hidden) {
    const row = document.createElement('li');
    row.className = 'hidden-event';
    // The letter's own words: left untranslated (see `untranslated`).
    const text = document.createElement('span');
    text.className = 'hidden-event-text';
    const meta = document.createElement('span');
    meta.className = 'hidden-event-meta';
    meta.textContent = [new Intl.DateTimeFormat(uiLocale(), { day: 'numeric', month: 'short' }).format(new Date(`${event.date}T12:00:00`)), mail.senderName].filter(Boolean).join(' · ');
    text.append(event.title, meta);
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'link-button';
    button.textContent = 'Показать в календаре';
    button.setAttribute('aria-label', `Показать в календаре: ${event.title}`);
    button.addEventListener('click', clickEvent => void returnCalendarEvent(mail, event, { button, byKeyboard: !clickEvent.detail }));
    row.append(text, button);
    list.append(row);
  }
  section.append(toggle, list);
  return section;
}

// Google Calendar sync: which events from mail are already in the primary calendar, and quick adding.
export let calendarSync = { status: 'unknown', matches: {}, busy: [] };
const calendarKey = (mail, event) => `${mail.id}|${event.date}|${event.title}`;
export const calendarMatch = (mail, event) => calendarSync.matches[calendarKey(mail, event)];

export async function loadCalendarSync() {
  try {
    const result = await api('/api/calendar/match', { signal: AbortSignal.timeout(20_000) });
    const changed = JSON.stringify(result) !== JSON.stringify(calendarSync);
    const sameEvents = JSON.stringify([result.status, result.matches || {}]) === JSON.stringify([calendarSync.status, calendarSync.matches]);
    calendarSync = { status: result.status, matches: result.matches || {}, enableUrl: result.enableUrl, busy: result.busy || [], covered: result.covered };
    if (!changed) return;
    // Only the busy entries changed: an open form keeps what was typed and gets a fresh line; the list follows on «Отмена».
    const forms = document.querySelectorAll('.calendar-form');
    if (sameEvents && forms.length) { forms.forEach(form => form.dispatchEvent(new Event('busychange'))); return; }
    renderCalendar();
    refreshExpandedDetails();
  } catch { }
}

// «Пересекается: Стоматолог, 10:00–11:00» for an event that is not in the calendar yet; hidden when there is no time, no
// overlap or no calendar access. Calendar titles are other people's text: set as text and never translated.
export function overlapLine() {
  const line = document.createElement('p');
  line.className = 'calendar-overlap';
  line.hidden = true;
  return line;
}
export function showOverlap(line, date, time) {
  const found = calendarSync.status === 'ok' ? calendarOverlaps({ date, time }, calendarSync.busy, calendarSync.covered) : [];
  line.hidden = !found.length;
  line.replaceChildren();
  if (!found.length) return;
  const list = document.createElement('span');
  list.className = 'calendar-overlap-list';
  list.textContent = found.slice(0, 3).map(item => `${item.title || tr('Без названия')}, ${busyTimeText(item)}`).join('; ');
  line.append('Пересекается: ', list);
  if (found.length > 3) line.append(` и ещё ${found.length - 3}`);
}

function refreshExpandedDetails() {
  for (const id of expandedIds) { const card = findCard(id); if (card) fillDetails(card); }
}

export function calendarSyncHint() {
  if (calendarSync.status !== 'no-scope' && calendarSync.status !== 'api-disabled') return null;
  const hint = document.createElement('p');
  hint.className = 'calendar-sync-hint';
  const link = document.createElement('a');
  link.target = '_blank';
  link.rel = 'noreferrer';
  if (calendarSync.status === 'api-disabled') {
    hint.append('Чтобы сверять события с Google Календарём, ');
    link.href = calendarSync.enableUrl;
    link.textContent = 'включите Google Calendar API';
    hint.append(link, ' и обновите страницу.');
  } else {
    hint.append('Чтобы видеть, какие события уже в Google Календаре, ');
    link.href = '/auth/start?account=new';
    link.removeAttribute('target');
    link.textContent = 'обновите доступ Google';
    hint.append(link, '.');
  }
  return hint;
}

// "✓ В календаре" for a matched event, "Добавить в календарь" when sync works, the prefilled Google link otherwise.
export function renderCalendarAction(mail, event, place) {
  const match = calendarSync.status === 'ok' ? calendarMatch(mail, event) : null;
  const linkClass = place === 'details' ? 'details-link' : '';
  if (match) {
    const synced = document.createElement('a');
    synced.className = `${linkClass} calendar-synced`.trim();
    synced.href = match.htmlLink || 'https://calendar.google.com/';
    synced.target = '_blank';
    synced.rel = 'noreferrer';
    synced.title = 'Событие уже есть в Google Календаре: открыть';
    synced.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg><span>В календаре</span>';
    return synced;
  }
  if (calendarSync.status === 'ok') {
    const add = document.createElement('button');
    add.type = 'button';
    add.className = `${linkClass} calendar-add ${place === 'details' ? 'is-primary' : 'is-primary'}`.trim();
    add.textContent = 'Добавить в календарь';
    add.addEventListener('click', clickEvent => { clickEvent.stopPropagation(); openCalendarForm(add, mail, event); });
    return add;
  }
  // With an app password (or while that is not known yet) Google gets the title, date, time and place, no text of the letter.
  const mailOnly = !shared.gmailStatus || shared.gmailStatus.method === 'password';
  const url = googleCalendarUrl(event, { time: eventTimeText(mail, event), details: mailOnly ? '' : [mail.headline, mail.summary, mail.viewUrl ? `Письмо: ${gmailUrl(mail.viewUrl)}` : ''].filter(Boolean).join('\n\n') });
  if (!url) return null;
  const link = document.createElement('a');
  link.className = `${linkClass} is-primary`.trim();
  link.href = url;
  link.target = '_blank';
  link.rel = 'noreferrer';
  link.title = 'Открыть Google Календарь с заполненным событием';
  link.textContent = shared.gmailStatus?.method === 'password' ? 'Открыть в Google Календаре' : 'В Google Календарь';
  return link;
}

export function fillCalendarSlots(container, mail) {
  if (!mail) return;
  const events = [...(mail.events || [])].sort((a, b) => a.date.localeCompare(b.date));
  for (const slot of container.querySelectorAll('.calendar-action-slot')) {
    const action = renderCalendarAction(mail, events[Number(slot.dataset.eventIndex)], 'details');
    slot.replaceWith(action || '');
  }
  // Only for letters whose events the calendar shows: not in «Архив», «Удалённые» and «Маркетинг».
  if (!shared.allMessages.some(item => item.id === mail.id)) return;
  container.querySelectorAll('.details-event').forEach((row, index) => addDetailsEye(row, mail, events[index]));
}

// The time comes from the event title, the headline, or the summary only when it names exactly one time.
// Every time the letter names (title, headline, summary), in order and without repeats — for the form's choices.
function letterTimes(mail, event) {
  const pad = value => String(value).padStart(2, '0');
  const found = [event.title, mail.headline, mail.summary].flatMap(text => [...String(text || '').matchAll(/(?:^|[^\d:])([01]?\d|2[0-3]):([0-5]\d)(?![\d:])/g)].map(match => `${pad(match[1])}:${match[2]}`));
  return [...new Set(found)];
}
export function eventTimeText(mail, event) {
  const summaryTimes = String(mail.summary || '').match(/(?:^|[^\d:])(?:[01]?\d|2[0-3]):[0-5]\d(?![\d:])/g) || [];
  const time = extractEventTime(event.title) || extractEventTime(mail.headline) || (summaryTimes.length === 1 ? extractEventTime(mail.summary) : null);
  const pad = value => String(value).padStart(2, '0');
  return time ? `${pad(time.hours)}:${pad(time.minutes)}` : '';
}

// Creates the event in the primary calendar; the toast can take it back.
export async function createCalendarEvent(mail, event, values) {
  const created = await api('/api/calendar/events', { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(20_000), body: JSON.stringify({
    ...values,
    description: [mail.headline, mail.summary, mail.viewUrl ? `Письмо: ${gmailUrl(mail.viewUrl)}` : ''].filter(Boolean).join('\n\n'),
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone
  }) });
  const key = calendarKey(mail, event);
  calendarSync.matches[key] = { id: created.id, htmlLink: created.htmlLink };
  // The new event takes time too: other letters see it before the next calendar read.
  if (values.time) {
    const start = new Date(`${values.date}T${values.time}`);
    calendarSync.busy = [...calendarSync.busy, { id: created.id, title: values.title, start: start.toISOString(), end: new Date(start.getTime() + 3_600_000).toISOString() }];
  }
  renderCalendar();
  refreshExpandedDetails();
  showToast(`«${values.title}» добавлено в Google Календарь.`, { actionLabel: 'Отменить', onAction: async () => {
    try {
      await api(`/api/calendar/events/${encodeURIComponent(created.id)}/delete`, { method: 'POST' });
      delete calendarSync.matches[key];
      calendarSync.busy = calendarSync.busy.filter(item => item.id !== created.id);
      renderCalendar();
      refreshExpandedDetails();
      showToast('Событие убрано из календаря.');
    } catch (error) { setMessage(error.message, 'error'); }
  } });
}

// Inline confirmation: the event can be corrected before it goes to the calendar.
function openCalendarForm(anchor, mail, event) {
  const host = anchor.closest('.calendar-event-body, .details-event-body');
  host.querySelector('.calendar-form')?.remove();
  const time = eventTimeText(mail, event);
  const form = document.createElement('form');
  form.className = 'calendar-form';
  form.innerHTML = `<label>Название<input name="title" required maxlength="200"></label>
    <div class="calendar-form-row"><label>Дата<input name="date" type="date" required></label><label>Время<input name="time" type="time"></label></div>
    <p class="calendar-form-times" hidden></p>
    <label>Место<input name="location" maxlength="300" placeholder="Необязательно"></label>
    <p class="calendar-form-note">Без времени событие будет на весь день. Добавится в основной календарь ${escapeText(shared.currentEmail || '')}.</p>
    <div class="calendar-form-actions"><button type="button" class="secondary" data-cancel>Отмена</button><button type="submit">Добавить в календарь</button></div>`;
  form.elements.title.value = event.title;
  form.elements.date.value = event.date;
  if (time) form.elements.time.value = time;
  // The line follows the fields: a changed date or time is checked at once.
  const overlap = overlapLine();
  overlap.setAttribute('role', 'status');
  form.querySelector('.calendar-form-times').after(overlap);
  const updateOverlap = () => showOverlap(overlap, form.elements.date.value, form.elements.time.value);
  form.elements.date.addEventListener('input', updateOverlap);
  form.elements.time.addEventListener('input', updateOverlap);
  form.addEventListener('busychange', updateOverlap);
  updateOverlap();
  // Several times in the letter («в 12:00 или 16:30»): none is guessed, each is a one-click choice under the field.
  const times = letterTimes(mail, event);
  if (!time && times.length > 1) {
    const choices = form.querySelector('.calendar-form-times');
    choices.hidden = false;
    choices.append('Из письма:', ...times.map(value => Object.assign(document.createElement('button'), { type: 'button', className: 'calendar-time-choice', textContent: value })));
    choices.addEventListener('click', clickEvent => {
      const choice = clickEvent.target.closest('.calendar-time-choice');
      if (!choice) return;
      form.elements.time.value = choice.textContent;
      choices.querySelectorAll('.calendar-time-choice').forEach(button => button.setAttribute('aria-pressed', String(button === choice)));
      updateOverlap();
    });
  }
  form.elements.location.value = event.location || '';
  form.addEventListener('click', clickEvent => clickEvent.stopPropagation());
  const close = () => {
    form.remove();
    if (!document.querySelector('.calendar-form')) renderCalendar();
  };
  form.querySelector('[data-cancel]').addEventListener('click', close);
  // Esc closes the form only, not whatever else is open on the page.
  form.addEventListener('keydown', keyEvent => {
    if (keyEvent.key !== 'Escape') return;
    keyEvent.stopPropagation();
    close();
    // In the letter's details the button is still there; the list of events has just been drawn again.
    if (anchor.isConnected) anchor.focus();
  });
  form.addEventListener('submit', async submitEvent => {
    submitEvent.preventDefault();
    const submit = form.querySelector('button[type=submit]');
    submit.disabled = true;
    try {
      await createCalendarEvent(mail, event, { title: form.elements.title.value, date: form.elements.date.value, time: form.elements.time.value, location: form.elements.location.value });
    } catch (error) {
      setMessage(error.message, 'error');
      submit.disabled = false;
    }
  });
  host.append(form);
  form.elements.title.focus();
}

// «⋯» at an event: what can be done with its whole letter, in words. One menu for «Ближайшие события» and the day popover.
export const archiveMailIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16l1 4H3l1-4Z"/><path d="M5 9v10h14V9"/><path d="M9 13h6"/></svg>';
export const restoreMailIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16l1 4H3l1-4Z"/><path d="M5 9v10h14V9"/><path d="m9 14 3 3 3-3"/><path d="M12 12v5"/></svg>';
export const trashMailIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16"/><path d="M9 7V4.5h6V7"/><path d="M6.5 7l1 12.5h9l1-12.5"/><path d="M10 11v5M14 11v5"/></svg>';
const eventMenu = $('#event-menu');
eventMenu.innerHTML = `<button class="menu-item" type="button" role="menuitem" tabindex="-1" data-action="archive">${archiveMailIcon}<span>Переместить письмо в архив</span></button>
  <button class="menu-item is-danger" type="button" role="menuitem" tabindex="-1" data-action="trash">${trashMailIcon}<span>Удалить письмо в корзину Gmail</span></button>`;
export let openedEventMenu = null; // { mail, key, inPopover, anchor }
export function eventMenuButton(mail, event, { inPopover = false } = {}) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = `${inPopover ? 'day-popover-button' : 'calendar-event-button'} event-more`;
  button.title = 'Действия с письмом';
  button.setAttribute('aria-label', button.title);
  button.setAttribute('aria-haspopup', 'menu');
  button.setAttribute('aria-expanded', 'false');
  button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="19" cy="12" r="1.4"/></svg>';
  button.addEventListener('click', () => {
    if (openedEventMenu?.anchor === button) return closeEventMenu();
    closeEventMenu();
    openedEventMenu = { mail, key: eventRowKey(mail, event), inPopover, anchor: button };
    button.setAttribute('aria-expanded', 'true');
    eventMenu.classList.remove('hidden');
    placeEventMenu();
    eventMenu.querySelector('.menu-item').focus({ preventScroll: true });
  });
  return button;
}
function placeEventMenu() {
  const rect = openedEventMenu.anchor.getBoundingClientRect();
  const { offsetWidth: width, offsetHeight: height } = eventMenu;
  const below = rect.bottom + 6 + height <= innerHeight - 8;
  eventMenu.style.left = `${Math.max(8, Math.min(rect.right - width, innerWidth - width - 8))}px`;
  eventMenu.style.top = `${below ? rect.bottom + 6 : Math.max(8, rect.top - 6 - height)}px`;
}
// The focus goes back to «⋯», unless a click has already taken it elsewhere.
function closeEventMenu() {
  if (!openedEventMenu) return;
  const { anchor } = openedEventMenu;
  const focused = eventMenu.contains(document.activeElement);
  openedEventMenu = null;
  eventMenu.classList.add('hidden');
  anchor.setAttribute('aria-expanded', 'false');
  if (focused) anchor.focus({ preventScroll: true });
}
// The calendar is drawn again after a check: an open menu moves to the new button of its event, or closes without one.
export function syncEventMenu() {
  if (!openedEventMenu) return;
  const { key, inPopover, anchor } = openedEventMenu;
  if (!anchor.isConnected) {
    const row = inPopover ? [...(shared.dayPopover?.querySelectorAll('.day-popover-event') || [])].find(item => item.dataset.eventKey === key) : findEventRow(key);
    const button = row?.querySelector('.event-more');
    if (!button) return closeEventMenu();
    button.setAttribute('aria-expanded', 'true');
    openedEventMenu.anchor = button;
  }
  placeEventMenu();
}
eventMenu.addEventListener('click', async event => {
  event.stopPropagation(); // The day popover under the menu stays open.
  const action = event.target.closest('.menu-item')?.dataset.action;
  if (!action || !openedEventMenu) return;
  const { mail, inPopover, anchor } = openedEventMenu;
  closeEventMenu();
  anchor.disabled = true;
  const done = action === 'trash' ? await trashMail(mail) : await archiveMail(mail, 'Письмо перемещено в архив Gmail, а его события удалены из календаря Mail Radar.');
  if (!done) anchor.disabled = false;
  else if (inPopover) renderDayPopover();
});
// In the capture phase: clicks inside the day popover do not bubble, and Escape must close only the menu, not the popover.
document.addEventListener('click', event => {
  if (openedEventMenu && !eventMenu.contains(event.target) && !openedEventMenu.anchor.contains(event.target)) closeEventMenu();
}, true);
document.addEventListener('keydown', event => {
  if (!openedEventMenu) return;
  if (event.key === 'Escape') {
    event.stopPropagation();
    const { anchor } = openedEventMenu;
    closeEventMenu();
    anchor.focus({ preventScroll: true });
    return;
  }
  if (event.key === 'Tab') return closeEventMenu(); // Tab goes on from «⋯».
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  const items = [...eventMenu.querySelectorAll('.menu-item')];
  const index = items.indexOf(document.activeElement);
  const next = { ArrowDown: (index + 1) % items.length, ArrowUp: index > 0 ? index - 1 : items.length - 1, Home: 0, End: items.length - 1 }[event.key];
  if (next === undefined) return;
  event.preventDefault();
  event.stopPropagation();
  items[next].focus();
}, true);
addEventListener('resize', closeEventMenu);
// Capture: the event list and the day popover scroll inside the page.
addEventListener('scroll', event => { if (openedEventMenu && event.target.contains?.(openedEventMenu.anchor)) closeEventMenu(); }, { capture: true, passive: true });
