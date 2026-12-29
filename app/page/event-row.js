// First: the page starts in this order.
import './progress.js';
import { tr, uiLocale } from '../i18n.js';
import { eventCountdown, linkifyParts } from '../mail-helpers.js';
import { openMailCard } from './details.js';
import {
  calendarMatch, calendarSync, eventMenuButton, eventRowKey, eventTimeText, hideCalendarEvent, hideEventIcon,
  overlapLine, renderCalendarAction, showOverlap
} from './event-actions.js';
import { categoryOf } from './header.js';

// Escaped text with clickable links; links open in a new tab.
export function linkifyText(value) {
  return linkifyParts(value).map(part => part.href
    ? `<a class="text-link" href="${escapeText(part.href)}" title="${escapeText(part.title)}"${part.href.startsWith('mailto:') ? '' : ' target="_blank" rel="noreferrer noopener"'}>${escapeText(part.label)}</a>`
    : escapeText(part.text)).join('');
}

// Summary on the card: links as in linkifyText(), and dates, times and amounts marked so the eye finds them.
// Month names of the interface language as they stand after a day number («14 January», «14. Januar», «14 de enero»).
const localMonths = [...new Set(Array.from({ length: 12 }, (_, month) => new Intl.DateTimeFormat(uiLocale(), { day: 'numeric', month: 'long' })
  .formatToParts(new Date(2026, month, 14)).find(part => part.type === 'month').value))].join('|');
const summaryFactPattern = new RegExp([
  String.raw`\b\d{1,2}(?:[–-]\d{1,2})?\s+(?:января|февраля|марта|апреля|мая|июня|июля|августа|сентября|октября|ноября|декабря)(?:\s+\d{4}(?:\s+года?)?)?`,
  String.raw`\b\d{1,2}\.?\s+(?:de\s+)?(?:${localMonths})(?:\s+(?:de\s+)?\d{4})?|\b(?:${localMonths})\s+\d{1,2}(?:,\s+\d{4})?\b`,
  String.raw`\b\d{1,2}\.\d{1,2}(?:\.\d{2,4})?\b`,
  String.raw`\b\d{1,2}:\d{2}\b`,
  String.raw`(?:€|\$|£)\s?\d[\d\s.,]*\d|\b\d[\d\s]*(?:[.,]\d+)?\s?(?:€|евро|EUR|USD|\$|₽|руб(?:\.|лей|ля)?)`
].join('|'), 'giu');
export function summaryHtml(value) {
  return linkifyParts(value).map(part => part.href
    ? `<a class="text-link" href="${escapeText(part.href)}" title="${escapeText(part.title)}"${part.href.startsWith('mailto:') ? '' : ' target="_blank" rel="noreferrer noopener"'}>${escapeText(part.label)}</a>`
    : escapeText(part.text).replace(summaryFactPattern, match => `<mark class="fact">${match}</mark>`)).join('');
}

export function escapeText(value) {
  return String(value || '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
}

export const eventKinds = { deadline: 'Дедлайн', appointment: 'Запись', meeting: 'Встреча', reminder: 'Напоминание' };

export function isoDate(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function capitalize(text) {
  return text ? text[0].toLocaleUpperCase(uiLocale()) + text.slice(1) : text;
}

// A new event is marked only briefly: from the moment this page first sees it as new.
const newEventMarkMs = 6_000;
const newEventSeenAt = new Map();
export function newEventAge(event) {
  if (!event.isNew) return Infinity;
  const key = `${event.mail.id}|${event.date}|${event.title}`;
  if (!newEventSeenAt.has(key)) newEventSeenAt.set(key, Date.now());
  return Date.now() - newEventSeenAt.get(key);
}
// Continues a running CSS animation across re-renders and removes the mark when its time is up.
export function markBriefly(element, className, age, durationMs, onEnd = () => element.classList.remove(className)) {
  if (age >= durationMs) return;
  element.classList.add(className);
  element.style.animationDelay = `${-age}ms`;
  setTimeout(onEnd, durationMs - age);
}

export function renderCalendarEvent(event) {
  const date = new Date(`${event.date}T12:00:00`);
  const countdown = eventCountdown(event.date);
  const inGoogle = calendarSync.status === 'ok' && Boolean(calendarMatch(event.mail, event));
  const row = document.createElement('article');
  row.className = `calendar-event${inGoogle ? ' in-calendar' : ''}${countdown?.soon ? ' is-soon' : ''}`;
  row.dataset.category = categoryOf(event.mail);
  row.dataset.eventKey = eventRowKey(event.mail, event);
  const dateBlock = document.createElement('div');
  dateBlock.className = 'calendar-event-day';
  const dayNumber = document.createElement('strong');
  dayNumber.textContent = String(date.getDate());
  const weekday = document.createElement('span');
  weekday.textContent = new Intl.DateTimeFormat(uiLocale(), { weekday: 'short' }).format(date);
  dateBlock.append(dayNumber, weekday);
  const body = document.createElement('div');
  body.className = 'calendar-event-body';
  const title = document.createElement('p');
  title.className = 'calendar-event-title';
  const titleButton = document.createElement('button');
  titleButton.type = 'button';
  titleButton.className = 'calendar-event-open';
  titleButton.textContent = event.title;
  titleButton.title = tr('Показать письмо в списке');
  titleButton.addEventListener('click', () => openMailCard(event.mail.id));
  title.append(titleButton);
  const meta = document.createElement('p');
  meta.className = 'calendar-event-meta';
  if (countdown) {
    const badge = document.createElement('span');
    badge.className = 'event-countdown';
    badge.textContent = capitalize(countdown.label);
    meta.append(badge);
  }
  meta.append([tr(eventKinds[event.kind] || 'Событие'), event.mail.senderName].filter(Boolean).join(' · '));
  const age = newEventAge(event);
  if (age < newEventMarkMs) {
    const badge = document.createElement('span');
    badge.className = 'event-new-badge';
    // Inside the event title, which the page does not translate: translated here.
    badge.textContent = tr('Новое');
    title.append(badge);
    markBriefly(badge, 'is-fading', age, newEventMarkMs, () => badge.remove());
  }
  body.append(title, meta);
  if (!inGoogle) {
    const overlap = overlapLine();
    showOverlap(overlap, event.date, eventTimeText(event.mail, event));
    body.append(overlap);
  }
  const links = document.createElement('div');
  links.className = 'calendar-event-links';
  const calendarAction = renderCalendarAction(event.mail, event, 'calendar');
  if (calendarAction) links.append(calendarAction);
  if (event.location) {
    const mapLink = document.createElement('a');
    mapLink.className = 'calendar-event-location';
    mapLink.href = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(event.location)}`;
    mapLink.target = '_blank';
    mapLink.rel = 'noreferrer';
    mapLink.textContent = `На карте · ${event.location}`;
    links.append(mapLink);
  }
  if (links.childElementCount) body.append(links);
  const hideButton = document.createElement('button');
  hideButton.className = 'calendar-event-button calendar-event-hide';
  hideButton.type = 'button';
  hideButton.title = 'Скрыть из календаря';
  hideButton.setAttribute('aria-label', hideButton.title);
  hideButton.innerHTML = hideEventIcon;
  hideButton.addEventListener('click', clickEvent => void hideCalendarEvent(hideButton, event.mail, event, { byKeyboard: !clickEvent.detail }));
  const actions = document.createElement('div');
  actions.className = 'calendar-event-actions';
  actions.append(hideButton, eventMenuButton(event.mail, event));
  row.append(dateBlock, body, actions);
  // The whole row leads to the mail; its own links and buttons keep their actions.
  row.addEventListener('click', clickEvent => {
    if (clickEvent.target.closest('a, button')) return;
    openMailCard(event.mail.id);
  });
  return row;
}
