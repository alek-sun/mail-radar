// First: the page starts in this order.
import {
  calendarMatch, calendarSync, createCalendarEvent, eventMenuButton, eventRowKey, eventTimeText, hideCalendarEvent,
  hideEventIcon, overlapLine, renderCalendarAction, showOverlap, syncEventMenu
} from './event-actions.js';
import { uiLocale } from '../i18n.js';
import { splitHiddenEvents } from '../calendar-events.js';
import { calendarMessages } from './calendar.js';
import { capitalize } from './event-row.js';
import { setMessage } from './notices.js';
import { shared } from './state.js';

// Quick actions for one day: each event of the day with «Добавить в календарь» (no form), the eye and «⋯».
export function closeDayPopover() {
  shared.dayPopover?.remove();
  shared.dayPopover = null;
  syncEventMenu();
}

function dayEvents(date) {
  return splitHiddenEvents(calendarMessages(), shared.hiddenEvents).shown.filter(({ event }) => event.date === date);
}

export function placeDayPopover() {
  if (!shared.dayPopover) return;
  const anchor = document.querySelector(`.calendar-day[data-date="${shared.dayPopover.dataset.date}"]`);
  if (!anchor) return closeDayPopover();
  const rect = anchor.getBoundingClientRect();
  const width = shared.dayPopover.offsetWidth;
  const left = Math.min(Math.max(16, rect.left + rect.width / 2 - width / 2), window.innerWidth - width - 16);
  const below = rect.bottom + 8 + shared.dayPopover.offsetHeight <= window.innerHeight - 8;
  shared.dayPopover.style.left = `${left}px`;
  shared.dayPopover.style.top = `${below ? rect.bottom + 8 : Math.max(8, rect.top - 8 - shared.dayPopover.offsetHeight)}px`;
}

export function renderDayPopover() {
  if (!shared.dayPopover) return;
  const date = shared.dayPopover.dataset.date;
  const items = dayEvents(date);
  if (!items.length) return closeDayPopover();
  const heading = new Intl.DateTimeFormat(uiLocale(), { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(`${date}T12:00:00`));
  shared.dayPopover.replaceChildren();
  const title = document.createElement('p');
  title.className = 'day-popover-title';
  title.textContent = capitalize(heading);
  shared.dayPopover.append(title);
  for (const { mail, event } of items) {
    const row = document.createElement('div');
    const inGoogle = calendarSync.status === 'ok' && Boolean(calendarMatch(mail, event));
    row.className = `day-popover-event${inGoogle ? ' in-calendar' : ''}`;
    row.dataset.eventKey = eventRowKey(mail, event);
    // Layout: the title with the eye and «⋯» on top, then the controls: time, «Весь день», «Добавить в календарь».
    const name = document.createElement('strong');
    name.className = 'day-popover-name';
    name.textContent = event.title;
    const controls = document.createElement('div');
    controls.className = 'day-popover-controls';
    // Before adding, the time can be corrected right here; empty means an all-day event.
    let timeInput = null;
    const overlap = overlapLine();
    if (calendarSync.status === 'ok' && !inGoogle) {
      timeInput = document.createElement('input');
      timeInput.type = 'time';
      timeInput.className = 'day-popover-time';
      timeInput.value = eventTimeText(mail, event);
      timeInput.setAttribute('aria-label', `Время события «${event.title}»`);
      timeInput.title = 'Время события в календаре';
      // «Весь день» switches the time off; it starts on when the mail names no time.
      const allDay = document.createElement('button');
      allDay.type = 'button';
      allDay.className = 'day-popover-allday';
      allDay.textContent = 'Весь день';
      const setAllDay = on => {
        allDay.setAttribute('aria-pressed', String(on));
        timeInput.disabled = on;
        timeInput.hidden = on;
      };
      setAllDay(!timeInput.value);
      overlap.setAttribute('role', 'status');
      const updateOverlap = () => showOverlap(overlap, event.date, timeInput.disabled ? '' : timeInput.value);
      updateOverlap();
      timeInput.addEventListener('input', () => { updateOverlap(); placeDayPopover(); });
      allDay.addEventListener('click', () => {
        const on = allDay.getAttribute('aria-pressed') !== 'true';
        setAllDay(on);
        if (!on) {
          timeInput.value ||= eventTimeText(mail, event) || '09:00';
          timeInput.focus();
        }
        updateOverlap();
        placeDayPopover();
      });
      controls.append(timeInput, allDay);
    } else {
      const meta = document.createElement('span');
      meta.className = 'day-popover-meta';
      meta.textContent = [eventTimeText(mail, event), inGoogle ? 'в Google Календаре' : ''].filter(Boolean).join(' · ');
      controls.append(meta);
    }
    if (calendarSync.status === 'ok' && !inGoogle) {
      const action = document.createElement('button');
      action.type = 'button';
      action.className = 'day-popover-add';
      action.textContent = 'Добавить в календарь';
      action.title = 'Добавить в Google Календарь';
      action.addEventListener('click', async () => {
        action.disabled = true;
        try {
          await createCalendarEvent(mail, event, { title: event.title, date: event.date, time: timeInput && !timeInput.disabled ? timeInput.value : '', location: event.location || '' });
          renderDayPopover();
        } catch (error) {
          setMessage(error.message, 'error');
          action.disabled = false;
        }
      });
      controls.append(action);
    } else if (shared.gmailStatus?.method === 'password') {
      const link = renderCalendarAction(mail, event, 'popover');
      if (link) { link.className = 'details-link is-primary'; controls.append(link); }
    }
    const hide = document.createElement('button');
    hide.type = 'button';
    hide.className = 'day-popover-button day-popover-hide';
    hide.title = 'Скрыть из календаря';
    hide.setAttribute('aria-label', hide.title);
    hide.innerHTML = hideEventIcon;
    hide.addEventListener('click', clickEvent => void hideCalendarEvent(hide, mail, event, { byKeyboard: !clickEvent.detail }));
    const actions = document.createElement('div');
    actions.className = 'day-popover-actions';
    actions.append(hide, eventMenuButton(mail, event, { inPopover: true }));
    row.append(name, actions, controls, overlap);
    shared.dayPopover.append(row);
  }
  placeDayPopover();
  syncEventMenu();
}
