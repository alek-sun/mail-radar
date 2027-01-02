// First: the page starts in this order.
import {
  attachmentIcon, followedReply, openReplyInline, scrollToFollowedReply, setAwaitingReply, syncAttachMark
} from './replies.js';
import { uiLocale } from '../i18n.js';
import { awaitsReply, cleanAddress, eventCountdown, replyNotNeeded } from '../mail-helpers.js';
import { gmailUrl } from './accounts.js';
import { slideCalendar } from './calendar-paging.js';
import { renderCalendar } from './calendar.js';
import {
  canMute, canUnsubscribe, isMutedSender, muteSender, noReplyHint, unmuteSender, unsubscribeMarketing
} from './cards.js';
import { api } from './connection.js';
import { fillCalendarSlots } from './event-actions.js';
import { capitalize, escapeText, linkifyText } from './event-row.js';
import { $ } from './language.js';
import { listSignature, render } from './list.js';
import { archiveMail, findCard, restoreMails, trashMail } from './moves.js';
import { setMessage, showToast } from './notices.js';
import { getMailById } from './read-status.js';
import { cards, reducedMotion, shared } from './state.js';

const mapsUrl = query => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;

// The address stands in the button: the mute takes everyone who writes from it, so it has to be seen before the click.
function muteButton(item) {
  if (!canMute(item)) return '';
  const address = `<span class="details-mute-address">${escapeText(cleanAddress(item.senderEmail))}</span>`;
  return isMutedSender(item)
    ? `<button type="button" class="details-link details-mute" data-details-action="unmute"><span>Снова показывать отправителя</span>${address}</button>`
    : `<button type="button" class="details-link details-mute" data-details-action="mute" title="Не показывать в Mail Radar письма с этого адреса, кроме писем из «Безопасности». В Gmail ничего не меняется"><span>Скрыть отправителя</span>${address}</button>`;
}

// Quick navigation from a mail's details: every event with calendar, Google Calendar and map links, then the places.
function renderDetailsNavigation(item) {
  const events = [...(item?.events || [])].sort((a, b) => a.date.localeCompare(b.date));
  const eventLocations = new Set(events.map(event => (event.location || '').toLowerCase()).filter(Boolean));
  const eventRows = events.map((event, index) => {
    const date = new Date(`${event.date}T12:00:00`);
    const countdown = eventCountdown(event.date);
    const meta = [countdown ? capitalize(countdown.label) : '', new Intl.DateTimeFormat(uiLocale(), { weekday: 'long', day: 'numeric', month: 'long' }).format(date), event.location].filter(Boolean).join(' · ');
    return `<div class="details-event${countdown?.soon ? ' is-soon' : ''}" data-calendar-date="${escapeText(event.date)}" title="Показать этот день в календаре">
      <span class="details-event-date"><strong>${date.getDate()}</strong><span>${escapeText(new Intl.DateTimeFormat(uiLocale(), { month: 'short' }).format(date).replace('.', ''))}</span></span>
      <div class="details-event-body"><p class="details-event-title">${escapeText(event.title)}</p><p class="details-event-meta">${escapeText(meta)}</p>
        <div class="details-links">
          <span class="calendar-action-slot" data-event-index="${index}"></span>
          ${event.location ? `<a class="details-link" href="${escapeText(mapsUrl(event.location))}" target="_blank" rel="noreferrer">На карте</a>` : ''}
        </div></div></div>`;
  }).join('');
  const places = (detailsById.get(item?.id)?.data?.places || []).filter(place => !eventLocations.has(place.toLowerCase()));
  const placeList = places.map(place => `<li><a href="${escapeText(mapsUrl(place))}" target="_blank" rel="noreferrer">${escapeText(place)}</a></li>`).join('');
  return `${eventRows ? `<section class="details-events"><h4>${events.length === 1 ? 'Событие' : 'События'}</h4>${eventRows}</section>` : ''}
    ${placeList ? `<section class="details-places"><h4>Где</h4><ul>${placeList}</ul></section>` : ''}
    ${item ? `<div class="details-footer">
      ${item.canReply ? '<button type="button" class="details-link is-reply" data-details-action="reply">Ответить</button>' : ''}
      ${awaitsReply(item) ? `<button type="button" class="details-link" data-details-action="awaiting" title="${noReplyHint}">Ответ не нужен</button>`
        : replyNotNeeded(item) ? '<button type="button" class="details-link" data-details-action="awaiting" title="Вернуть письмо в «Ждут ответа»">Снова ждёт ответа</button>' : ''}
      ${item.viewUrl ? `<a class="details-link" href="${escapeText(gmailUrl(item.viewUrl))}" target="_blank" rel="noreferrer">Открыть в Gmail</a>` : ''}
      ${canUnsubscribe(item) ? '<button type="button" class="details-link" data-details-action="unsubscribe">Отписаться</button>' : ''}
      ${muteButton(item)}
      ${shared.hiddenMessages.some(mail => mail.id === item.id)
        ? '<button type="button" class="details-link" data-details-action="restore">Вернуть из архива</button>'
        : '<button type="button" class="details-link" data-details-action="archive">В архив</button>'}
      <button type="button" class="details-link is-danger" data-details-action="trash">Удалить</button>
    </div>` : ''}`;
}

// Selects the day in the page calendar, paging to its month only when it is not already shown.
function showInCalendar(date) {
  const target = new Date(`${date}T12:00:00`);
  const shown = shared.calendarExpanded ? 3 : 1;
  const diff = (target.getFullYear() - shared.calendarMonth.getFullYear()) * 12 + target.getMonth() - shared.calendarMonth.getMonth();
  if (diff < 0 || diff >= shown) {
    shared.calendarMonth = new Date(target.getFullYear(), target.getMonth(), 1);
    shared.selectedCalendarDate = date;
    renderCalendar();
    slideCalendar(Math.sign(diff));
  } else {
    shared.selectedCalendarDate = date;
    renderCalendar();
  }
  const day = document.querySelector(`.calendar-day[data-date="${date}"]`);
  if (!day) return;
  day.scrollIntoView({ block: 'nearest', behavior: reducedMotion.matches ? 'auto' : 'smooth' });
  day.focus({ preventScroll: true });
  day.classList.add('is-located');
  day.addEventListener('animationend', () => day.classList.remove('is-located'), { once: true });
}

// From the calendar back to the list: show the mail, open its details and highlight the card.
export function openMailCard(id) {
  if (!shared.allMessages.some(item => item.id === id)) return;
  let card = findCard(id);
  if (!card) {
    shared.activeCategory = 'all';
    shared.searchQuery = '';
    shared.senderFilter = null;
    $('#mail-search').value = '';
    render();
    card = findCard(id);
  }
  if (!card) return;
  if (!expandedIds.has(id)) toggleCardDetails(card);
  card.scrollIntoView({ block: 'start', behavior: reducedMotion.matches ? 'auto' : 'smooth' });
  card.focus({ preventScroll: true });
  card.classList.add('is-located');
  card.addEventListener('animationend', event => { if (event.animationName === 'card-located') card.classList.remove('is-located'); });
}

export const expandedIds = new Set();
export const detailsById = new Map();
const originalsById = new Map(); // id → { open, status: 'loading' | 'ready' | 'error', text, truncated, error }

export function setCardExpanded(card, expanded) {
  card.classList.toggle('is-expanded', expanded);
  const toggle = card.querySelector('.mail-expand');
  toggle.setAttribute('aria-expanded', String(expanded));
  toggle.setAttribute('aria-label', expanded ? 'Свернуть' : 'Подробнее');
  toggle.title = expanded ? 'Свернуть' : 'Подробнее';
  if (expanded) fillDetails(card);
}

// «Показать оригинал» in the details: the letter's own text, fetched from Gmail at the first click. It does not wait for
// the model, so it works while the summary is being written or has failed.
const originalSlot = '<section class="details-original"></section>';
// The original text with its links: \u0001label\u0002url\u0003 from the server becomes a link with that label (http(s) and
// mailto only); bare addresses in the rest of the text are linked as everywhere.
function originalHtml(text) {
  return String(text).split(/(\u0001[^\u0001-\u0003]*\u0002[^\u0001-\u0003]*\u0003)/).map(part => {
    const link = part.match(/^\u0001([^\u0001-\u0003]*)\u0002([^\u0001-\u0003]*)\u0003$/);
    if (!link) return linkifyText(part);
    const [, label, url] = link;
    if (!/^(https?:|mailto:)/i.test(url)) return escapeText(label);
    return `<a class="text-link" href="${escapeText(url)}" title="${escapeText(url)}"${url.startsWith('mailto:') ? '' : ' target="_blank" rel="noreferrer noopener"'}>${escapeText(label)}</a>`;
  }).join('');
}
function renderOriginal(inner, id) {
  const section = inner.querySelector('.details-original');
  if (!section) return;
  const state = originalsById.get(id);
  const open = Boolean(state?.open);
  const body = !open ? ''
    : state.status === 'loading' ? '<p class="details-note" role="status">Загружаю письмо из Gmail…</p>'
    : state.status === 'error' ? `<p class="details-original-error">${escapeText(state.error)}</p>`
    : state.text ? `<div class="details-original-text" tabindex="0" role="region" aria-label="Оригинал письма">${originalHtml(state.text)}</div>${state.truncated ? '<p class="details-note">Письмо очень длинное: показано только начало.</p>' : ''}`
    : '<p class="details-note">В письме нет текста.</p>';
  section.innerHTML = `<button type="button" class="details-original-toggle" aria-expanded="${open}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>${open ? 'Скрыть оригинал' : 'Показать оригинал'}</button>${body}`;
  section.querySelector('.details-original-toggle').addEventListener('click', () => {
    void toggleOriginal(id);
    // The button was rebuilt: keyboard focus stays on it.
    section.querySelector('.details-original-toggle').focus({ preventScroll: true });
  });
}
async function toggleOriginal(id) {
  const refill = () => { const inner = findCard(id)?.querySelector('.mail-details-inner'); if (inner) renderOriginal(inner, id); };
  const current = originalsById.get(id);
  if (current && (current.open || current.status !== 'error')) {
    current.open = !current.open;
    return refill();
  }
  const state = { open: true, status: 'loading' };
  originalsById.set(id, state);
  refill();
  try { Object.assign(state, await api(`/api/messages/${encodeURIComponent(id)}/original`, { method: 'POST', signal: AbortSignal.timeout(30_000) }), { status: 'ready' }); }
  catch (error) { Object.assign(state, { status: 'error', error: error.message }); }
  refill();
}

// The account numbers of a letter that asks for a payment, in full, to compare with the invoice. Not in mailings: a number
// there is seldom a bill. The hint says that nobody checked whose account it is.
const ibanRows = ibans => ibans.length ? `<section class="details-ibans"><h4>IBAN</h4><ul>${ibans.map(iban => `<li><span class="details-iban">${escapeText(iban.replace(/(.{4})(?=.)/g, '$1 '))}</span><button type="button" class="details-link" data-copy-iban="${escapeText(iban)}" title="Номер взят из текста письма. Mail Radar не проверяет, чей это счёт">Скопировать IBAN</button></li>`).join('')}</ul></section>` : '';
async function copyIban(iban) {
  try { await navigator.clipboard.writeText(iban); showToast('IBAN скопирован.'); }
  catch { setMessage('Не удалось скопировать IBAN. Попробуйте ещё раз.', 'error'); }
}

export function fillDetails(card) {
  const id = card.dataset.messageId;
  const state = detailsById.get(id);
  const inner = card.querySelector('.mail-details-inner');
  const navigation = renderDetailsNavigation(getMailById(id));
  if (!state || state.status === 'loading') {
    inner.innerHTML = `<div class="details-box"><div class="details-loading" role="status"><span class="skeleton-line"></span><span class="skeleton-line is-short"></span><span class="skeleton-line is-meta"></span><span class="details-note">Читаю письмо целиком…</span></div>${originalSlot}${navigation}</div>`;
    renderOriginal(inner, id);
    fillCalendarSlots(inner, getMailById(id));
    return;
  }
  if (state.status === 'error') {
    inner.innerHTML = `<div class="details-box"><div class="details-error"><span>${escapeText(state.error)}</span><button type="button" class="details-retry">Повторить</button></div>${originalSlot}${navigation}</div>`;
    renderOriginal(inner, id);
    inner.querySelector('.details-retry').addEventListener('click', () => loadDetails(id, { retry: true }));
    fillCalendarSlots(inner, getMailById(id));
    return;
  }
  const { summary, points, actions, ibans = [], attachments = [] } = state.data;
  // Attachments open from Gmail in a new tab (PDF, pictures, text) or download (anything else); nothing is stored.
  const sizeText = bytes => bytes >= 1_048_576 ? `${(bytes / 1_048_576).toFixed(1).replace('.', ',')} МБ` : `${Math.max(1, Math.round(bytes / 1024))} КБ`;
  const attachmentList = attachments.length ? `<section class="details-attachments"><h4>Вложения</h4><ul>${attachments.map(file => `<li><a class="details-attachment" href="/api/messages/${encodeURIComponent(id)}/attachments/${encodeURIComponent(file.id)}?name=${encodeURIComponent(file.name)}&type=${encodeURIComponent(file.type)}&account=${encodeURIComponent(shared.currentAccountId)}" target="_blank" rel="noopener" title="Открыть «${escapeText(file.name)}»">${attachmentIcon}<span class="details-attachment-name">${escapeText(file.name)}</span><span class="details-attachment-size">${sizeText(file.size)}</span></a></li>`).join('')}</ul></section>` : '';
  const paragraphs = summary.split(/\n\s*\n/).map(text => `<p>${linkifyText(text.trim())}</p>`).join('');
  const list = (title, items, className) => items.length ? `<section class="${className}"><h4>${title}</h4><ul>${items.map(text => `<li>${linkifyText(text)}</li>`).join('')}</ul></section>` : '';
  inner.innerHTML = `<div class="details-box"><div class="details-body">${paragraphs}</div>${list('Главное', points, 'details-points')}${list('Что сделать', actions, 'details-actions')}${ibanRows(getMailById(id)?.marketing ? [] : ibans)}${attachmentList}${originalSlot}${navigation}</div>`;
  for (const button of inner.querySelectorAll('[data-copy-iban]')) button.addEventListener('click', () => void copyIban(button.dataset.copyIban));
  renderOriginal(inner, id);
  fillCalendarSlots(inner, getMailById(id));
}

async function loadDetails(id, { retry = false } = {}) {
  const current = detailsById.get(id);
  if (current && (current.status === 'loading' || current.status === 'ready') && !retry) return;
  detailsById.set(id, { status: 'loading' });
  const refill = () => { const card = findCard(id); if (card && expandedIds.has(id)) fillDetails(card); };
  refill();
  try {
    // The local model may need a while, especially while a mail check uses it.
    const data = await api(`/api/messages/${encodeURIComponent(id)}/details`, { method: 'POST', signal: AbortSignal.timeout(240_000) });
    // The paperclip is corrected on the card itself, so the list need not be rebuilt for it.
    const inSync = listSignature() === shared.renderedSignature;
    detailsById.set(id, { status: 'ready', data });
    const card = findCard(id);
    if (card) syncAttachMark(card);
    if (inSync) shared.renderedSignature = listSignature();
  } catch (error) {
    detailsById.set(id, { status: 'error', error: error.message.startsWith('Локальный сервер долго отвечает') ? 'Модель не успела ответить. Попробуйте ещё раз.' : error.message });
  }
  refill();
  if (followedReply === id) void scrollToFollowedReply();
}

// Archive, restore and delete from the details footer behave like the buttons on the card.
async function runDetailsAction(card, button) {
  const item = getMailById(card.dataset.messageId);
  if (!item) return;
  // «Ответить» opens the full draft right below the details.
  if (button.dataset.detailsAction === 'reply') {
    openReplyInline(card, item);
    card.querySelector(':scope > .reply-draft')?.scrollIntoView({ block: 'nearest', behavior: reducedMotion.matches ? 'auto' : 'smooth' });
    return;
  }
  if (button.dataset.detailsAction === 'unsubscribe') return unsubscribeMarketing(item);
  if (button.dataset.detailsAction === 'awaiting') return setAwaitingReply(item, !awaitsReply(item));
  button.disabled = true;
  try {
    const action = button.dataset.detailsAction;
    if (action === 'trash') button.disabled = await trashMail(item);
    else if (action === 'mute') await muteSender(item);
    else if (action === 'unmute') { await unmuteSender(cleanAddress(item.senderEmail)); button.disabled = false; }
    else if (action === 'restore') { if (!await restoreMails([item.id])) button.disabled = false; }
    else button.disabled = await archiveMail(item);
  } catch (error) {
    setMessage(error.message, 'error');
    button.disabled = false;
  }
}

export function toggleCardDetails(card) {
  const id = card.dataset.messageId;
  const expanded = !expandedIds.has(id);
  if (expanded) expandedIds.add(id);
  else expandedIds.delete(id);
  setCardExpanded(card, expanded);
  if (expanded) void loadDetails(id);
}

// A click anywhere on the card body toggles details; links, buttons, text selection and the details text itself do not.
cards.addEventListener('click', event => {
  const card = event.target.closest('.card[data-message-id]');
  if (!card) return;
  if (event.target.closest('.mail-expand')) return toggleCardDetails(card);
  const detailsAction = event.target.closest('[data-details-action]');
  if (detailsAction) return void runDetailsAction(card, detailsAction);
  // A click on an event row in the details opens its day in the page calendar; its own links and buttons keep working.
  const calendarRow = event.target.closest('[data-calendar-date]');
  if (calendarRow && !event.target.closest('a, button, input, form')) {
    // A hidden event is not among the day's events: «Скрытые события» under them opens to show it.
    if (calendarRow.classList.contains('is-hidden-event')) shared.hiddenEventsOpen = true;
    return showInCalendar(calendarRow.dataset.calendarDate);
  }
  // The reply draft stands in the card outside the details: a click in it must not fold them (the page would jump).
  if (event.target.closest('a, button, input, .mail-details, .reply-draft')) return;
  if (String(getSelection?.() || '').trim()) return;
  toggleCardDetails(card);
});
