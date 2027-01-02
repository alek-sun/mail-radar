// First: the page starts in this order.
import './read-status.js';
import { tr, uiLocale } from '../i18n.js';
import {
  addressQuery, awaitsReply, cleanAddress, eventCountdown, foundOnlyInAddress, foundOnlyInSubject, mutedFilter,
  nearestUpcomingEvent, replyNotNeeded, searchRanges, senderOf
} from '../mail-helpers.js';
import { api } from './connection.js';
import { expandedIds, setCardExpanded } from './details.js';
import { archiveMailIcon, loadCalendarSync, restoreMailIcon, trashMailIcon } from './event-actions.js';
import { capitalize, escapeText, eventKinds, summaryHtml } from './event-row.js';
import { isCustomCategory, openSender, showSender } from './filters.js';
import { cardDateParts, categoryIcon, categoryOf, formatDate } from './header.js';
import { $ } from './language.js';
import { quietRender, render } from './list.js';
import { loadSavedMessages } from './loading.js';
import { applyServerLists, archiveMail, collapseCard, findCard, restoreMails, trashMail } from './moves.js';
import { setMessage, showToast } from './notices.js';
import { moreMenu } from './refresh.js';
import {
  openReplyInChatGpt, renderReplyDraft, replyInline, setAwaitingReply, syncAttachMark, syncReplyMark,
  toggleQuickReply
} from './replies.js';
import { shared } from './state.js';

// Any mailing can be left: «Маркетинг» always, other letters when they carry List-Unsubscribe (`canUnsubscribe` from the server).
export const canUnsubscribe = item => !item.unsubscribed && shared.activeCategory !== 'trash' && (item.marketing || shared.marketingMessages.some(mail => mail.id === item.id) || item.canUnsubscribe === true);

// The server keeps `unsubscribed` on the letter; the page marks its copies the same way, so the button goes.
function markUnsubscribed(id, method) {
  const mark = list => list.map(mail => mail.id === id ? { ...mail, unsubscribed: method } : mail);
  shared.allMessages = mark(shared.allMessages);
  shared.hiddenMessages = mark(shared.hiddenMessages);
  shared.marketingMessages = mark(shared.marketingMessages);
}

// Leaving a mailing cannot be undone, so it waits 6 s with «Отменить», like «Вернуть из архива и пометить непрочитанными».
// One at a time per letter: the card and the details both have the button, and a second click must not send twice.
const unsubscribing = new Set();
export function unsubscribeMarketing(item) {
  if (unsubscribing.has(item.id)) return;
  unsubscribing.add(item.id);
  const sender = item.senderName || 'рассылки';
  let cancelled = false;
  const timer = setTimeout(async () => {
    if (cancelled) return;
    try {
      const result = await api(`/api/messages/${encodeURIComponent(item.id)}/unsubscribe`, { method: 'POST', signal: AbortSignal.timeout(30_000) });
      if (result.method !== 'link') markUnsubscribed(item.id, result.method);
      if (result.method === 'link') window.open(result.url, '_blank', 'noopener');
      const lead = result.method === 'link' ? `Открыта страница отписки от ${sender}: подтвердите отписку там. `
        : result.method === 'mailto' ? `Письмо об отписке от ${sender} отправлено. ` : `Вы отписались от ${sender}. `;
      // Only a «Маркетинг» mailing goes to the Gmail Trash after it; another letter (a bank, an event) stays where it is.
      if (!shared.marketingMessages.some(mail => mail.id === item.id)) {
        render();
        return void showToast(lead.trim());
      }
      if (!await trashMail(item, { lead })) { render(); showToast(lead.trim()); }
    } catch (error) {
      // The message bar may be scrolled away; the toast is always in view.
      setMessage(error.message, 'error');
      showToast(error.message);
    } finally { unsubscribing.delete(item.id); }
  }, 6_000);
  showToast(`Отписываюсь от ${sender}…`, { actionLabel: 'Отменить', onAction: () => { cancelled = true; clearTimeout(timer); unsubscribing.delete(item.id); showToast('Отписка отменена.'); } });
}

// «Скрыть отправителя» in the details: letters from that exact address leave every tab, the calendar and the counters, now
// and after later checks; security letters stay. Gmail and Google Calendar are not touched, so it can always be undone.
export const isMutedSender = item => shared.mutedSenders.some(sender => cleanAddress(sender.email) === cleanAddress(item.senderEmail));
export const canMute = item => shared.activeCategory !== 'trash' && Boolean(cleanAddress(item.senderEmail));
export function setMutedSenders(list) {
  // Every poll brings the list: the menu is rebuilt only when it has changed.
  if (JSON.stringify(list) === JSON.stringify(shared.mutedSenders)) return;
  shared.mutedSenders = list;
  renderMutedSenders();
}
const mutedRequest = (path, body) => api(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(15_000) });
export async function muteSender(item) {
  shared.mailEpoch++;
  const { email, mutedSenders: next } = await mutedRequest('/api/muted-senders', { id: item.id });
  shared.mailEpoch++;
  const isMuted = mutedFilter(next);
  await Promise.all([...shared.allMessages, ...shared.hiddenMessages, ...shared.marketingMessages].filter(isMuted).map(mail => collapseCard(findCard(mail.id))));
  setMutedSenders(next);
  applyServerLists();
  quietRender();
  void loadCalendarSync();
  showToast(isMuted(item) ? `Письма от ${email} скрыты. В Gmail ничего не изменилось.` : `Письма от ${email} скрыты, кроме «Безопасности». В Gmail ничего не изменилось.`, { actionLabel: 'Отменить', onAction: () => void unmuteSender(email) });
}
export async function unmuteSender(email) {
  try {
    const result = await mutedRequest('/api/muted-senders/remove', { email });
    shared.mailEpoch++;
    setMutedSenders(result.mutedSenders);
    await loadSavedMessages();
    quietRender();
    showToast(`Письма от ${email} снова показываются.`);
  } catch (error) { setMessage(error.message, 'error'); }
}
// «⋯ → Почта → Скрытые отправители».
function renderMutedSenders() {
  const list = $('#muted-list');
  $('#muted-note').textContent = shared.mutedSenders.length
    ? 'Письма из «Безопасности» всё равно видны. В Gmail ничего не меняется, события в Google Календаре остаются.'
    : 'Пока никого. Отправителя можно скрыть в подробностях письма.';
  list.replaceChildren(...shared.mutedSenders.map(({ email, name }) => {
    const row = document.createElement('li');
    const sender = document.createElement('span');
    sender.className = 'muted-sender';
    if (name && cleanAddress(name) !== cleanAddress(email)) sender.append(name);
    const address = document.createElement('span');
    address.className = 'muted-sender-address';
    address.textContent = email;
    sender.append(address);
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = 'Вернуть';
    button.setAttribute('aria-label', `Снова показывать письма от ${email}`);
    button.addEventListener('click', async event => {
      // The row goes with the click: without this the menu would take it for a click outside and close.
      event.stopPropagation();
      const index = [...list.children].indexOf(row);
      button.disabled = true;
      await unmuteSender(email);
      button.disabled = false;
      // The keyboard stays in the menu, on the row that took this one's place, scrolled into view: the next Enter must not bring back a sender out of sight.
      if (!button.isConnected && moreMenu.open) {
        const buttons = list.querySelectorAll('button');
        (buttons[Math.min(index, buttons.length - 1)] || moreMenu.querySelector('[data-section="mail"] > summary')).focus();
      }
    });
    row.append(sender, button);
    return row;
  }));
}

// The sender, the headline and the offer link are the same on both kinds of cards, so a click does the same in every tab.
// The sender: a button that leaves only their letters; plain text without a name, or when the list is already theirs.
function cardSender(item) {
  const content = `<svg class="meta-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="3.5"/><path d="M5 20c.8-3.6 3.6-5.5 7-5.5s6.2 1.9 7 5.5"/></svg><span class="mail-sender-name">${escapeText(item.senderName || '')}</span>`;
  return senderOf(item) && senderOf(item) !== openSender()
    ? `<button type="button" class="mail-sender" title="Показать только письма этого отправителя">${content}</button>`
    : `<span class="mail-sender">${content}</span>`;
}
// The headline: plain text, so a click on it toggles the details like the rest of the card; Gmail opens from the details.
const cardHeadline = item => `<span class="mail-headline-text">${escapeText(item.headline || item.subject || 'Важное письмо')}</span>`;
// The seller's page, only for a mailing with a valid http(s) link.
function cardOffer(item) {
  let url;
  try { url = new URL(item.url); } catch { return ''; }
  if (!/^https?:$/.test(url.protocol)) return '';
  return `<a class="offer-link" href="${escapeText(url.href)}" target="_blank" rel="noreferrer nofollow" title="${escapeText(`Перейти к предложению: ${url.host}`)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 17 17 7"/><path d="M9 7h8v8"/></svg><span class="offer-label">Открыть предложение</span></a>`;
}

// One short line per offer: sender, the gain, last day and promo code; a click opens the same details as on a letter.
function renderMarketingCard(item, archived = false) {
  const card = document.createElement('article');
  card.dataset.messageId = item.id;
  card.tabIndex = -1;
  card.className = `card is-marketing${archived ? ' archived-mail' : ''}${item.isRead !== true ? ' unread-mail' : ''}`;
  const until = item.until ? eventCountdown(item.until) : null;
  const untilText = item.until ? `до ${new Intl.DateTimeFormat(uiLocale(), { day: 'numeric', month: 'short' }).format(new Date(`${item.until}T12:00:00`)).replace('.', '')}` : '';
  const actionLabel = archived ? 'Вернуть в список' : 'В архив';
  card.innerHTML = `<div class="mkt-row">
      ${cardSender(item)}
      <span class="mkt-headline">${cardHeadline(item)}</span>
      ${untilText ? `<span class="mkt-until${until?.soon ? ' is-soon' : ''}" title="Последний день предложения">${escapeText(untilText)}</span>` : ''}
      ${item.code ? `<button type="button" class="mkt-code" title="Скопировать промокод">${escapeText(item.code)}</button>` : ''}
      ${item.unsubscribed ? `<span class="mkt-unsubscribed" title="${item.unsubscribed === 'mailto' ? 'Письмо об отписке отправлено' : 'Отписка принята рассылкой'}">Отписано</span>` : ''}
      ${cardOffer(item)}
      <div class="mail-title-actions"><button type="button" class="mkt-unsub" aria-label="Отписаться от рассылки" title="Отписаться от рассылки"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12V6H4v12h9"/><path d="m4 7 8 6 8-6"/><path d="M16 18h6"/></svg></button><button type="button" class="mail-action" aria-label="${actionLabel}" title="${actionLabel}">${archived ? restoreMailIcon : archiveMailIcon}</button><button type="button" class="mail-trash" aria-label="Удалить в корзину Gmail" title="Удалить в корзину Gmail">${trashMailIcon}</button><button type="button" class="mail-expand" aria-expanded="false" aria-controls="details-${escapeText(item.id)}" aria-label="Подробнее" title="Подробнее"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></button></div>
    </div>
    ${item.details ? `<p class="mkt-details">${escapeText(item.details)}</p>` : ''}
    <div class="mail-details" id="details-${escapeText(item.id)}"><div class="mail-details-inner"></div></div>`;
  if (expandedIds.has(item.id)) setCardExpanded(card, true);
  card.querySelector('button.mail-sender')?.addEventListener('click', () => showSender(item));
  const unsub = card.querySelector('.mkt-unsub');
  if (!canUnsubscribe(item)) unsub.remove();
  else unsub.addEventListener('click', () => unsubscribeMarketing(item));
  card.querySelector('.mkt-code')?.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(item.code); showToast(`Промокод ${item.code} скопирован.`); }
    catch { setMessage('Не удалось скопировать промокод. Попробуйте ещё раз.', 'error'); }
  });
  const trashButton = card.querySelector('.mail-trash');
  trashButton.addEventListener('click', async () => {
    trashButton.disabled = true;
    if (!await trashMail(item)) trashButton.disabled = false;
  });
  const actionButton = card.querySelector('.mail-action');
  actionButton.addEventListener('click', async () => {
    actionButton.disabled = true;
    if (!(archived ? await restoreMails([item.id]) : await archiveMail(item))) actionButton.disabled = false;
  });
  return card;
}

const noReplyIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5h14v10H10l-4 4v-4H5Z"/><path d="m10 8 4 4M14 8l-4 4"/></svg>';
export const noReplyHint = 'Убрать письмо из «Ждут ответа». Оно останется в списке, в Gmail ничего не меняется';

export function renderMailCard(item, archived = false) {
  // In an own category a mailing is a letter like any other: the ordinary card, with the headline and summary the model
  // wrote for it (the subject until then).
  if (item.marketing && !isCustomCategory(shared.activeCategory) && shared.activeCategory !== 'all') return renderMarketingCard(item, archived);
  if (item.marketing && !item.summary) item = { ...item, headline: item.subject };
  const card = document.createElement('article');
  card.dataset.messageId = item.id;
  card.tabIndex = -1;
  const isRead = item.isRead === true;
  card.className = `card${archived ? ' archived-mail' : ''}${!isRead ? ' unread-mail' : ''}`;
  const actionLabel = archived ? 'Вернуть в список' : 'В архив';
  const category = categoryOf(item);
  card.dataset.category = category;
  const nearestEvent = archived ? null : nearestUpcomingEvent(item.events);
  // The card chip is only for the coming week; later events stay in the calendar.
  const nearestCountdown = nearestEvent && eventCountdown(nearestEvent.date);
  const countdown = nearestCountdown && nearestCountdown.days <= 7 ? nearestCountdown : null;
  const eventChip = countdown
    ? `<span class="event-chip${countdown.soon ? ' is-soon' : ''}" title="${escapeText(`${tr(eventKinds[nearestEvent.kind] || 'Событие')}: ${nearestEvent.title}, ${new Intl.DateTimeFormat(uiLocale(), { day: 'numeric', month: 'long' }).format(new Date(`${nearestEvent.date}T12:00:00`))}`)}">${categoryIcon('appointments')}${escapeText(capitalize(countdown.label))}</span>`
    : '';
  // Answered or marked «Ответ не нужен»: the reply buttons stay, but quiet like the other actions (index.html).
  card.classList.toggle('is-replied', Boolean(item.replied));
  card.classList.toggle('is-no-reply', replyNotNeeded(item));
  const noReplyChip = replyNotNeeded(item) ? `<span class="event-chip no-reply-chip">${noReplyIcon}<span>Ответ не нужен</span></span>` : '';
  // One press clears the letter while «Ждут ответа» is on; otherwise the same button is in the details.
  const noReplyButton = shared.replyFilter && awaitsReply(item) ? `<button type="button" class="no-reply-button" title="${noReplyHint}">${noReplyIcon}<span>Ответ не нужен</span></button>` : '';
  const repliedChip = item.replied ? '<span class="event-chip replied-chip"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>Отвечено</span>' : '';
  // A one-time code of a letter under a day old (`signInCode` from the server).
  const codeChip = item.signInCode && shared.activeCategory !== 'trash'
    ? `<button type="button" class="code-chip"><span class="code-value">${escapeText(item.signInCode)}</span><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M15 5H6a2 2 0 0 0-2 2v9"/></svg><span>Скопировать код</span></button>`
    : '';
  card.innerHTML = `<div class="mail-title-row"><h2 class="mail-headline">${cardHeadline(item)}</h2>
    <div class="mail-title-actions">${canUnsubscribe(item) ? `<button type="button" class="mkt-unsub" aria-label="Отписаться от рассылки" title="Отписаться от рассылки"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12V6H4v12h9"/><path d="m4 7 8 6 8-6"/><path d="M16 18h6"/></svg></button>` : ''}<button type="button" class="mail-action" aria-label="${actionLabel}" title="${actionLabel}">${archived ? restoreMailIcon : archiveMailIcon}</button><button type="button" class="mail-trash" aria-label="Удалить в корзину Gmail" title="Удалить в корзину Gmail">${trashMailIcon}</button>${item.canReply ? `<button type="button" class="mail-reply-gpt" aria-label="Ответ в ChatGPT" title="Ответ в ChatGPT: открыть ChatGPT с готовым промптом и текстом письма"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5h14v10H10l-4 4v-4H5Z"/><path d="M12 7.5v5M9.5 10h5"/></svg></button><button type="button" class="mail-reply-local" aria-label="Быстрый ответ" title="Быстрый ответ: черновик локальной моделью"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4 20 1-4L16 5l3 3L8 19l-4 1Z"/><path d="m14 7 3 3"/></svg></button>` : ''}<button type="button" class="mail-expand" aria-expanded="false" aria-controls="details-${escapeText(item.id)}" aria-label="Подробнее" title="Подробнее"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></button></div></div>
    <p class="mail-meta">${cardSender(item)}<span class="mail-date" title="${escapeText(formatDate(item.date))}"><svg class="meta-icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/></svg>${escapeText(cardDateParts(item.date).day)}</span><span class="mail-when"><time datetime="${escapeText(item.date)}" title="${escapeText(formatDate(item.date))}"><svg class="meta-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M12 7.5V12l3 2"/></svg>${escapeText(cardDateParts(item.date).time)}</time></span>${codeChip}${eventChip}${repliedChip}${noReplyChip}${noReplyButton}${item.unsubscribed ? `<span class="mkt-unsubscribed" title="${item.unsubscribed === 'mailto' ? 'Письмо об отписке отправлено' : 'Отписка принята рассылкой'}">Отписано</span>` : ''}${cardOffer(item)}</p>
    <div class="summary-plate"><div class="ai-summary">${summaryHtml(item.summary || '')}</div></div>
    <div class="mail-details" id="details-${escapeText(item.id)}"><div class="mail-details-inner"></div></div>`;
  if (expandedIds.has(item.id)) setCardExpanded(card, true);
  card.querySelector('button.mail-sender')?.addEventListener('click', () => showSender(item));
  card.querySelector('.mkt-unsub')?.addEventListener('click', () => unsubscribeMarketing(item));
  card.querySelector('.code-chip')?.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(item.signInCode); showToast(`Код ${item.signInCode} скопирован.`); }
    catch { setMessage('Не удалось скопировать код. Попробуйте ещё раз.', 'error'); }
  });
  const trashButton = card.querySelector('.mail-trash');
  trashButton.addEventListener('click', async () => {
    trashButton.disabled = true;
    if (!await trashMail(item)) trashButton.disabled = false;
  });
  // Reply buttons only on letters that can take a reply (`canReply` from the server: no no-reply senders, lists, robots).
  card.querySelector('.mail-reply-gpt')?.addEventListener('click', () => void openReplyInChatGpt(item));
  const replyButton = card.querySelector('.mail-reply-local');
  replyButton?.addEventListener('click', () => toggleQuickReply(replyButton, item));
  card.querySelector('.no-reply-button')?.addEventListener('click', () => void setAwaitingReply(item, false));
  if (replyInline.has(item.id)) renderReplyDraft(card, item);
  syncReplyMark(card);
  syncAttachMark(card);
  const actionButton = card.querySelector('.mail-action');
  actionButton.addEventListener('click', async () => {
    actionButton.disabled = true;
    if (!(archived ? await restoreMails([item.id]) : await archiveMail(item))) actionButton.disabled = false;
  });
  return card;
}

// Why the search found a letter: its words are marked in the sender, the headline and the summary. The CSS Custom Highlight
// API colours the text without touching the card; a browser without it shows only the added lines.
const searchHighlight = globalThis.CSS?.highlights && typeof Highlight === 'function' ? new Highlight() : null;
if (searchHighlight) CSS.highlights.set('search-match', searchHighlight);
export const clearSearchMatches = () => searchHighlight?.clear();
// The card shows the model's headline and the sender's name, so a word that stands only in the subject or in the address
// brings that line under the headline.
export function showSearchMatches(card, item, query) {
  const shown = [...card.querySelectorAll('.mail-sender-name, .mail-headline-text, .ai-summary')];
  const shownTexts = () => shown.map(element => element.textContent);
  let above = card.querySelector('.mail-title-row, .mkt-row');
  const addLine = (label, text) => {
    const line = document.createElement('p');
    line.className = 'mail-subject';
    line.innerHTML = `<span>${label}</span> <span class="mail-subject-text">${escapeText(text)}</span>`;
    above.after(line);
    above = line;
    return line.querySelector('.mail-subject-text');
  };
  if (foundOnlyInSubject(item.subject, shownTexts(), query)) shown.push(addLine('Тема:', item.subject));
  const address = cleanAddress(item.senderEmail);
  const addressText = foundOnlyInAddress(address, shownTexts(), query) ? addLine('От:', address) : null;
  // A summary with a match is not cut to four lines, so the word is on the screen whatever the width of the page.
  const summary = card.querySelector('.ai-summary');
  summary?.classList.toggle('has-match', searchRanges(summary.textContent, query).length > 0);
  if (!searchHighlight) return;
  for (const element of shown) markMatches(element, query);
  if (addressText) markMatches(addressText, addressQuery(query));
}
// A match may run across elements (a date in bold, a link), so its ends are looked up in the text nodes.
function markMatches(element, query) {
  const matches = searchRanges(element.textContent, query);
  if (!matches.length) return;
  const nodes = [];
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  for (let start = 0; walker.nextNode(); start += walker.currentNode.length) nodes.push({ node: walker.currentNode, start });
  for (const [start, end] of matches) {
    const first = nodes.findLast(entry => entry.start <= start);
    const last = nodes.findLast(entry => entry.start < end);
    const range = new Range();
    range.setStart(first.node, start - first.start);
    range.setEnd(last.node, end - last.start);
    searchHighlight.add(range);
  }
}
