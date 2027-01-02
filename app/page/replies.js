// First: the page starts in this order.
import './cards.js';
import { tr } from '../i18n.js';
import {
  awaitsReply, inLanguage, readReplyDraft, removeReplyDraft, replyTextLanguage, saveReplyDraft, savedReplyDrafts,
  settleReplyDrafts, toLanguage
} from '../mail-helpers.js';
import { api } from './connection.js';
import { detailsById, expandedIds, toggleCardDetails } from './details.js';
import { escapeText } from './event-row.js';
import { heldUnsent, openSender, senderMessages, syncUnsentFilter, unsentFilter } from './filters.js';
import { $ } from './language.js';
import { isIdleFocus, quietRender, syncRender } from './list.js';
import { withModelWork } from './loading.js';
import { archivableMail, archiveMail, collapseCard, findCard, hasAttachments, moveSelectionFrom } from './moves.js';
import { messageText, setMessage, showToast } from './notices.js';
import { cards, narrowPage, reducedMotion, shared, storage } from './state.js';

// Replies. ChatGPT: the tab opens at the click (a later window.open is blocked) and gets the prompt with the letter
// once the server has fetched it from Gmail. Local: the draft from the local model shows under the summary, editable,
// with «Копировать» and «Открыть ответ в Gmail» (a new Gmail message to the sender with this text; sending stays manual).
// id → { status: 'busy' | 'ready' | 'error', text, shown, versions, language, … }. `shown` is the language of the text,
// `language` the letter's; `versions` keeps the same reply by language, good for as long as versions[shown] is the text.
export const replyDrafts = new Map();
export const replyInline = new Set(); // letters whose full draft is open under the details
export let replyPopover = null; // { element, item, button }
// Replies the user has changed are also kept in the browser (mail-helpers.js), so a reload does not lose them. In the
// draft: `stored` — what is saved now, `kept` — a rewritten draft that took the place of a saved reply.
const replyStore = (() => { try { return window.localStorage; } catch { return null; } })();
export const removedReplies = new Map(); // id → saved reply of a letter archived or trashed on this page: «Отменить» brings it back
const savedReply = id => readReplyDraft(replyStore, shared.currentAccountId, id);
export const unsentReplies = () => new Set(savedReplyDrafts(replyStore).filter(({ account }) => account === shared.currentAccountId).map(({ id }) => id));
const replyStamp = draft => JSON.stringify([draft.text, draft.shown]);
function letterState(id) {
  for (const [place, list] of [['list', shared.allMessages], ['list', shared.marketingMessages], ['archive', shared.hiddenMessages], ['trash', shared.trashedMessages]]) {
    const mail = list.find(entry => entry.id === id);
    if (mail) return { place, replied: mail.replied === true };
  }
  return null;
}
// Called after every change of the lists: covers single and bulk moves, their «Отменить» and answers sent from Gmail.
export function settleReplies() {
  if (shared.currentAccountId) settleReplyDrafts(replyStore, shared.currentAccountId, removedReplies, letterState);
}
function keepReply(item) {
  const draft = replyDrafts.get(item.id);
  if (draft?.status !== 'ready' || draft.working || !shared.currentAccountId) return;
  const wasStored = Boolean(draft.stored);
  if ((draft.touched || draft.kept) && draft.text.trim()) {
    const stamp = replyStamp(draft);
    if (draft.stored !== stamp && saveReplyDraft(replyStore, shared.currentAccountId, item.id, { ...draft, ...letterState(item.id) })) draft.stored = stamp;
  } else if (draft.stored) {
    // Emptied, or «Вернуть» brought back the model's own draft.
    removeReplyDraft(replyStore, shared.currentAccountId, item.id);
    draft.stored = '';
    if (unsentFilter) heldUnsent.add(item.id);
  }
  const card = findCard(item.id);
  if (card) syncReplyMark(card);
  if (Boolean(draft.stored) !== wasStored) syncUnsentFilter();
}
// Whether there is a draft to show: the one on the page, else the saved one. Otherwise the model has to write it.
function haveReply(item) {
  const draft = replyDrafts.get(item.id);
  if (draft?.status === 'busy' || draft?.touched || draft?.kept) return true;
  const saved = savedReply(item.id);
  if (!saved) return draft?.status === 'ready';
  const { text, shown, language, to, subject } = saved;
  replyDrafts.set(item.id, { status: 'ready', text, shown, language, to, subject, versions: { [shown]: text }, touched: true, suggestions: [], suggestionsTr: [], stored: replyStamp(saved) });
  return true;
}
// «Неотправленный ответ» on the card, put in and taken out in place: the list signature does not know about drafts.
export function syncReplyMark(card) {
  const mark = card.querySelector('.draft-chip');
  if (!card.querySelector('.mail-reply-local') || !savedReply(card.dataset.messageId)) mark?.remove();
  else if (!mark) card.querySelector('.mail-meta').insertAdjacentHTML('beforeend', '<span class="event-chip draft-chip" title="Ответ сохранён в этом браузере. Его откроет «Быстрый ответ» или «Ответить»"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4 20 1-4L16 5l3 3L8 19l-4 1Z"/><path d="m14 7 3 3"/></svg>Неотправленный ответ</span>');
}
// The paperclip next to the time, put in and taken out in place when the loaded details know better. The compact rows of
// «Маркетинг» have no place for it.
export const attachmentIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11.5 12.2 19.3a5 5 0 0 1-7.1-7.1l8-8a3.3 3.3 0 0 1 4.7 4.7l-8 8a1.6 1.6 0 0 1-2.3-2.3l7.3-7.3"/></svg>';
export function syncAttachMark(card) {
  const mark = card.querySelector('.attach-chip');
  if (!hasAttachments(card.dataset.messageId)) mark?.remove();
  else if (!mark) card.querySelector('.mail-when')?.insertAdjacentHTML('beforeend', `<span class="attach-chip" role="img" aria-label="Есть вложения" title="Есть вложения">${attachmentIcon}</span>`);
}
// Saved replies of whole accounts (disconnected ones).
export function forgetReplies(ofAccount) {
  for (const { account, id } of savedReplyDrafts(replyStore)) if (ofAccount(account)) removeReplyDraft(replyStore, account, id);
}
export async function openReplyInChatGpt(item) {
  const tab = window.open('', '_blank');
  try {
    const { prompt, truncated } = await api(`/api/messages/${encodeURIComponent(item.id)}/reply-prompt`, { method: 'POST', signal: AbortSignal.timeout(20_000) });
    const url = `https://chatgpt.com/?q=${encodeURIComponent(prompt)}`;
    if (tab) { tab.opener = null; tab.location.href = url; } else window.open(url, '_blank', 'noopener');
    if (truncated) showToast('В запрос для ChatGPT вошли только первые 6000 символов письма.');
  } catch (error) {
    tab?.close();
    setMessage(error.message, 'error');
  }
}
// One draft per letter, shown in the quick popover and/or in full under the summary.
async function generateReplyDraft(item, { fresh = false } = {}) {
  if (replyDrafts.get(item.id)?.status === 'busy') return;
  if (dictation?.item.id === item.id) void stopDictation({ discard: true });
  const before = replyDrafts.get(item.id);
  replyDrafts.set(item.id, { status: 'busy' });
  refreshReplyViews(item);
  try {
    // A draft prepared in the background comes at once; «Написать заново» asks for a new one (?fresh=1).
    const result = await withModelWork(api(`/api/messages/${encodeURIComponent(item.id)}/reply-draft${fresh ? '?fresh=1' : ''}`, { method: 'POST', signal: AbortSignal.timeout(180_000) }));
    // The draft shows in the letter's language; the Russian version is kept for the language toggle.
    const language = result.language || 'русский';
    let translation = result.translation || '';
    if (language !== 'русский' && !translation) {
      // The server's own translation did not work out: one more try, otherwise the Russian text shows with its toggle.
      try { translation = (await withModelWork(api(`/api/messages/${encodeURIComponent(item.id)}/reply-translate`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: result.draft, language }), signal: AbortSignal.timeout(180_000) }))).text || ''; }
      catch (error) { setMessage(error.message, 'error'); }
    }
    const suggestions = result.suggestions || [];
    const suggestionsTr = result.suggestionsTranslation || [];
    replyDrafts.set(item.id, {
      status: 'ready', language, text: translation || result.draft, shown: translation ? language : 'русский',
      versions: { русский: result.draft, ...(translation ? { [language]: translation } : {}) },
      touched: false, to: result.to, subject: result.subject, suggestions, suggestionsTr: suggestionsTr.length === suggestions.length ? suggestionsTr : [],
      kept: fresh && Boolean(savedReply(item.id))
    });
    keepReply(item);
  } catch (error) {
    // The user's own text comes back when the model could not write a new one.
    if (before?.status === 'ready' && (before.touched || before.kept) && before.text.trim()) {
      replyDrafts.set(item.id, before);
      setMessage(error.message, 'error');
    } else replyDrafts.set(item.id, { status: 'error', error: error.message });
  }
  refreshReplyViews(item);
}
// Answered: the letter leaves «Ждут ответа» at once, without waiting for the server's lists.
function markReplied(id) {
  patchMail(id, { replied: true });
  syncRender();
}
// The page's own copies of a letter, in every list.
function patchMail(id, change) {
  const patch = list => list.map(mail => mail.id === id ? { ...mail, ...change } : mail);
  shared.allMessages = patch(shared.allMessages);
  shared.hiddenMessages = patch(shared.hiddenMessages);
  shared.marketingMessages = patch(shared.marketingMessages);
  shared.trashedMessages = patch(shared.trashedMessages);
}
// «Ответ не нужен» and «Снова ждёт ответа». A mark made here stands for a while over the server's lists: an answer to an
// earlier request comes back late and still has the old one (withKnownReadStatus()).
export const replyMarks = new Map(); // id → { dismissed }
function keepReplyMark(id, dismissed) {
  const mark = { dismissed };
  replyMarks.set(id, mark);
  setTimeout(() => { if (replyMarks.get(id) === mark) replyMarks.delete(id); }, 30_000);
  patchMail(id, { replyDismissed: dismissed });
}
const replyMarking = new Set(); // letters whose mark is on its way
// `undo`: «Отменить» of the mark, { refilter } — with the place where it had switched «Ждут ответа» off.
export async function setAwaitingReply(item, awaiting, { undo = null } = {}) {
  const { id } = item;
  if (replyMarking.has(id)) return;
  replyMarking.add(id);
  try {
    // Nothing changes on the page until the mark is saved; the server only writes a small file, so that is at once.
    await api(`/api/messages/${encodeURIComponent(id)}/awaiting-reply`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ awaiting }), signal: AbortSignal.timeout(15_000) });
    keepReplyMark(id, !awaiting);
    const inDetails = document.activeElement?.closest?.('[data-details-action="awaiting"]') && document.activeElement.closest('.card')?.dataset.messageId === id;
    const place = JSON.stringify([shared.activeCategory, openSender()]);
    // The last letter: «Ждут ответа» switches itself off, and the letter stays where it is in the full list.
    const emptied = shared.replyFilter && !senderMessages().some(awaitsReply);
    const card = findCard(id);
    const folds = shared.replyFilter && !awaiting && !emptied && card && !card.classList.contains('is-out');
    if (folds) {
      moveSelectionFrom(card);
      card.classList.add('is-out');
      card.tabIndex = -1;
      await collapseCard(card);
    }
    if (undo?.refilter === place && !unsentFilter) shared.replyFilter = true;
    quietRender();
    if (!folds) {
      const shown = findCard(id);
      // The button was rebuilt: the keyboard stays on it. After «Отменить» it goes to the letter that is back.
      if (inDetails) shown?.querySelector('[data-details-action="awaiting"]')?.focus({ preventScroll: true });
      else if (undo && ($('#toast').contains(document.activeElement) || isIdleFocus())) shown?.focus({ preventScroll: true });
      if (emptied || undo) shown?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    }
    if (!awaiting) showToast('Письмо убрано из «Ждут ответа».', { actionLabel: 'Отменить', onAction: () => void setAwaitingReply(item, true, { undo: { refilter: emptied ? place : '' } }) });
    else showToast('Письмо снова в «Ждут ответа».');
  } catch (error) {
    setMessage(error.message, 'error');
  } finally {
    replyMarking.delete(id);
  }
}
function refreshReplyViews(item) {
  if (replyPopover?.item.id === item.id) fillReplyBox(replyPopover.element, item, { compact: true });
  const card = findCard(item.id);
  if (card) renderReplyDraft(card, item);
}
export function closeReplyPopover() {
  if (replyPopover && dictation?.item.id === replyPopover.item.id && !replyInline.has(replyPopover.item.id)) void stopDictation();
  replyPopover?.element.remove();
  replyPopover = null;
  if (heldUnsent.size) syncUnsentFilter();
}
// The pencil: a quick reply in a popover under the button. In a narrow window the popover would cover the letter, so the
// full draft opens below it instead. A second press closes either.
export function toggleQuickReply(button, item) {
  if (replyPopover?.item.id === item.id) return closeReplyPopover();
  if (!narrowPage.matches) return openReplyPopover(button, item);
  if (findCard(item.id)?.querySelector(':scope > .reply-draft')) closeReplyInline(item);
  else openReplyBelow(item);
}
function openReplyPopover(button, item) {
  closeReplyPopover();
  const element = document.createElement('div');
  element.className = 'reply-draft reply-popover';
  element.setAttribute('role', 'dialog');
  element.setAttribute('aria-label', 'Быстрый ответ');
  document.body.append(element);
  replyPopover = { element, item, button };
  if (haveReply(item)) fillReplyBox(element, item, { compact: true });
  else void generateReplyDraft(item);
  placeReplyPopover();
}
function placeReplyPopover() {
  if (!replyPopover) return;
  const { element, button } = replyPopover;
  if (!button.isConnected) return closeReplyPopover();
  const rect = button.getBoundingClientRect();
  const width = Math.min(420, window.innerWidth - 16);
  element.style.width = `${width}px`;
  element.style.left = `${Math.max(8, Math.min(rect.right - width, window.innerWidth - width - 8))}px`;
  // The side is chosen once the draft is there and then kept: the box grows and shrinks (warning, phrases) without
  // jumping over its button. While the button is on screen, the whole box is too.
  const height = element.offsetHeight;
  const above = replyPopover.above ?? (rect.bottom + 6 + height > window.innerHeight - 8 && rect.top - height - 6 > 8);
  if (replyDrafts.get(replyPopover.item.id)?.status === 'ready') replyPopover.above = above;
  let top = above ? rect.top - height - 6 : rect.bottom + 6;
  if (rect.bottom > 0 && rect.top < window.innerHeight) top = Math.max(8, Math.min(top, window.innerHeight - height - 8));
  element.style.top = `${top}px`;
}
addEventListener('resize', placeReplyPopover);
addEventListener('scroll', placeReplyPopover, { passive: true });
document.addEventListener('pointerdown', event => {
  if (replyPopover && !replyPopover.element.contains(event.target) && !replyPopover.button.contains(event.target)) closeReplyPopover();
}, true);
document.addEventListener('keydown', event => { if (event.key === 'Escape' && replyPopover) { event.stopPropagation(); closeReplyPopover(); } }, true);
// «Ответить» in the details: the full draft in the card, below them.
export function openReplyInline(card, item) {
  replyInline.add(item.id);
  if (haveReply(item)) renderReplyDraft(card, item);
  else void generateReplyDraft(item);
}
// The full draft below the letter with its details open, and the page goes to it: «Развернуть» and the pencil in a narrow window.
function openReplyBelow(item) {
  closeReplyPopover();
  const card = findCard(item.id);
  if (!card) return;
  if (!expandedIds.has(item.id)) toggleCardDetails(card);
  openReplyInline(card, item);
  followedReply = item.id;
  void scrollToFollowedReply();
}
function closeReplyInline(item) {
  if (dictation?.item.id === item.id) void stopDictation();
  if (followedReply === item.id) followedReply = '';
  replyInline.delete(item.id);
  findCard(item.id)?.querySelector(':scope > .reply-draft')?.remove();
  if (heldUnsent.size) syncUnsentFilter();
}
export function renderReplyDraft(card, item) {
  let box = card.querySelector(':scope > .reply-draft');
  if (!replyInline.has(item.id) || !replyDrafts.has(item.id)) { box?.remove(); return; }
  if (!box) {
    box = document.createElement('div');
    box.className = 'reply-draft';
    // After the details, so the letter (summary, «Показать оригинал») is read before the reply.
    card.querySelector('.mail-details')?.after(box);
  }
  fillReplyBox(box, item, { compact: false });
}
// After openReplyBelow() the page goes to the full draft below the letter, and once more when the details above it have loaded,
// unless the reader has scrolled or gone elsewhere meanwhile.
export let followedReply = ''; // the letter's id
export async function scrollToFollowedReply() {
  const id = followedReply;
  const details = id && findCard(id)?.querySelector('.mail-details');
  if (!details) return;
  // The details unfold smoothly: the draft is in its place only after that.
  await Promise.allSettled(details.getAnimations().map(animation => animation.finished));
  if (followedReply !== id) return;
  if (detailsById.get(id)?.status !== 'loading') followedReply = '';
  // The sticky header is left clear by the page's scroll padding.
  findCard(id)?.querySelector(':scope > .reply-draft')?.scrollIntoView({ block: 'nearest', behavior: reducedMotion.matches ? 'auto' : 'smooth' });
}
const unfollowReply = () => { followedReply = ''; };
for (const type of ['wheel', 'touchmove']) addEventListener(type, unfollowReply, { capture: true, passive: true });
// A press outside the draft covers the scrollbar too; typing in the draft does not count as leaving it.
const isInReply = target => Boolean(target.closest?.('.reply-draft'));
addEventListener('pointerdown', event => { if (!isInReply(event.target)) unfollowReply(); }, true);
addEventListener('keydown', event => { if (['PageUp', 'PageDown'].includes(event.key) || !isInReply(event.target)) unfollowReply(); }, true);
// Short language marks for the toggle in the box's header.
const languageCodes = { русский: 'RU', английский: 'EN', нидерландский: 'NL', немецкий: 'DE', французский: 'FR', испанский: 'ES', итальянский: 'IT', португальский: 'PT', польский: 'PL', украинский: 'UK' };
const languageCode = name => languageCodes[name] || (name || '').slice(0, 2).toUpperCase();
// Puts the draft's state into an already built box: text, language toggle, phrases, main button. Nothing is rebuilt,
// so nothing blinks; a change of language fades the text out and in.
function syncReplyBox(box, item, { fade = false } = {}) {
  const draft = replyDrafts.get(item.id);
  if (!draft || !box.querySelector('textarea')) return;
  // Being written (first time or again): the box keeps its size; cubes run over the (faded) text, buttons wait.
  // The same while the text is being translated or improved.
  const busy = draft.status === 'busy' || Boolean(draft.working);
  const listening = dictation?.draft === draft;
  box.classList.toggle('is-busy', busy);
  box.querySelectorAll('textarea, .reply-draft-actions button, .reply-draft-lang button, .reply-draft-assist button, .reply-draft-warning button').forEach(element => { element.disabled = busy; });
  if (draft.status !== 'ready') return;
  const foreign = draft.language && draft.language !== 'русский';
  const to = box.querySelector('.reply-draft-to');
  const toHtml = `Кому: ${escapeText(draft.to || item.senderName || '')}${foreign ? ` · <abbr title="Письмо на языке: ${escapeText(draft.language)}">${escapeText(languageCode(draft.language))}</abbr>` : ''}`;
  if (to && to.innerHTML !== toHtml) to.innerHTML = toHtml;
  // The language switch comes and goes with the letter's language (the box may have been built before it was known).
  let langSwitch = box.querySelector('.reply-draft-lang');
  if (foreign && !langSwitch) {
    langSwitch = document.createElement('span');
    langSwitch.className = 'reply-draft-lang';
    langSwitch.setAttribute('role', 'group');
    langSwitch.setAttribute('aria-label', 'Язык ответа');
    langSwitch.innerHTML = '<button type="button" data-lang="letter"></button><button type="button" data-lang="russian">RU</button>';
    langSwitch.addEventListener('click', event => {
      const choice = event.target.closest('button');
      if (choice) void showReplyLanguage(item, choice.dataset.lang === 'russian' ? 'русский' : replyDrafts.get(item.id).language);
    });
    box.querySelector('.reply-draft-tools')?.prepend(langSwitch);
  } else if (!foreign && langSwitch) langSwitch.remove();
  const showingRussian = draft.shown === 'русский';
  const area = box.querySelector('textarea');
  const setText = () => { if (area.value !== draft.text) area.value = draft.text; };
  if (fade && area.value !== draft.text) {
    area.classList.add('is-fading');
    setTimeout(() => { setText(); area.classList.remove('is-fading'); }, 140);
  } else setText();
  if (foreign) {
    // The chosen language is marked at the click, before its translation is ready.
    const chosen = draft.target || draft.shown;
    for (const button of langSwitch.querySelectorAll('button')) {
      const russian = button.dataset.lang === 'russian';
      if (!russian) button.textContent = languageCode(draft.language);
      button.title = russian ? 'Показать по-русски' : `Показать на языке письма: ${draft.language}`;
      button.setAttribute('aria-label', button.title);
      button.setAttribute('aria-pressed', String(chosen === (russian ? 'русский' : draft.language)));
      button.disabled = busy;
    }
  }
  // Phrases in the language that shows: translated along with the draft, so the block stays and only its words change.
  const chips = box.querySelector('.reply-suggestions');
  if (chips) {
    const phrases = (showingRussian ? draft.suggestions : draft.shown === draft.language ? draft.suggestionsTr : []) || [];
    chips.classList.toggle('is-hidden', !phrases.length);
    const list = chips.querySelector('.reply-suggestion-list');
    const key = phrases.join('\n');
    if (list.dataset.key !== key) {
      list.dataset.key = key;
      list.replaceChildren(...phrases.map((text, index) => Object.assign(document.createElement('button'), { type: 'button', className: 'reply-suggestion', title: 'Дописать к ответу', textContent: `+ ${text}`, value: String(index) })));
    }
  }
  syncReplyAssist(box, draft, { busy, listening });
  const mismatch = replyMismatch(draft);
  const warning = box.querySelector('.reply-draft-warning');
  // Not while dictating: the text is still on its way.
  warning.hidden = !mismatch || listening || busy;
  if (!warning.hidden) {
    warning.querySelector('span').textContent = `Письмо ${inLanguage(draft.language)}, а ответ ${inLanguage(draft.shown)}.`;
    warning.querySelector('button').textContent = `Перевести ${toLanguage(draft.language)}`;
  }
  const send = box.querySelector('.reply-draft-send');
  send.title = mismatch ? `Ответ ${inLanguage(draft.shown)}, письмо ${inLanguage(draft.language)}. После подтверждения ответ отправится без изменений.` : 'Отправить ответ (нажмите ещё раз для подтверждения)';
  // The button is as wide as its question from the start, so the first press does not move the row.
  send.style.setProperty('--question-length', tr(sendQuestion(draft)).length);
  if (box === replyPopover?.element) placeReplyPopover();
}
const replyMismatch = draft => draft.status === 'ready' && Boolean(draft.text.trim()) && draft.shown !== draft.language;
const sendQuestion = draft => replyMismatch(draft) ? `Отправить ${inLanguage(draft.shown)}?` : 'Подтвердить отправку';
// The row under the text: dictation, its language, «Улучшить», «Вернуть».
function syncReplyAssist(box, draft, { busy, listening }) {
  const mic = box.querySelector('.reply-draft-mic');
  if (mic) {
    mic.classList.toggle('is-listening', listening);
    mic.setAttribute('aria-pressed', String(listening));
    mic.querySelector('span').textContent = listening ? 'Стоп' : 'Надиктовать';
    const spoken = dictationLanguage(draft);
    mic.title = listening ? 'Закончить диктовку' : `Надиктовать ответ ${inLanguage(spoken)}`;
    const choice = box.querySelector('.reply-draft-spoken');
    choice.hidden = draft.language === 'русский' || !speechCodes[draft.language];
    choice.textContent = languageCode(spoken);
    choice.title = `Язык диктовки: ${spoken}. Нажмите, чтобы сменить`;
    choice.setAttribute('aria-label', choice.title);
    choice.disabled = busy || listening;
  }
  box.querySelector('textarea').readOnly = listening;
  box.querySelector('.reply-draft-enhance').disabled = busy || !draft.text.trim();
  box.querySelector('.reply-draft-undo').hidden = !draft.undo || listening;
  const ask = box.querySelector('.reply-draft-voice-ask');
  ask.hidden = !draft.voiceAsk;
  if (draft.voiceAsk) ask.querySelector('[data-voice="install"]').hidden = draft.voiceAsk !== 'downloadable';
}
// Every open view of the draft is looked up anew: the list may have been rebuilt while the model was translating, and the
// box that was clicked is then no longer on the page. Every change of the text ends here, so it is also saved here.
function syncReplyViews(item, options) {
  keepReply(item);
  const inline = findCard(item.id)?.querySelector(':scope > .reply-draft');
  const popover = replyPopover?.item.id === item.id ? replyPopover.element : null;
  for (const box of [inline, popover]) if (box) syncReplyBox(box, item, options);
}
// Every change of the text by hand, by voice or by a phrase: its language is looked at anew.
function setReplyText(draft, text) {
  draft.text = text;
  draft.touched = true;
  if (text.trim()) draft.shown = replyTextLanguage(text, draft.language);
}
const keepForUndo = draft => { draft.undo = { text: draft.text, shown: draft.shown, versions: draft.versions, touched: draft.touched }; };
// A model's work on the text of the draft: the box shows it at once and the buttons wait.
let replyWorkError = '';
async function workOnReply(item, draft, path, body, apply) {
  draft.working = true;
  syncReplyViews(item);
  try {
    const result = await withModelWork(api(`/api/messages/${encodeURIComponent(item.id)}/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(180_000) }));
    apply(result.text);
    // An error of an earlier try is out of date now.
    if (replyWorkError && messageText() === replyWorkError) setMessage('');
    replyWorkError = '';
  } catch (error) { replyWorkError = error.message; setMessage(error.message, 'error'); }
  draft.working = false;
  draft.target = '';
  syncReplyViews(item, { fade: true });
}
// Shows the reply in Russian or in the letter's language. Both versions are kept, so switching back and forth is
// instant; after any change of the text the other one is translated anew.
async function showReplyLanguage(item, target) {
  if (dictation?.item.id === item.id) await stopDictation();
  const draft = replyDrafts.get(item.id);
  if (draft?.status !== 'ready' || draft.working || target === draft.shown || !draft.text.trim()) return;
  if (draft.versions[draft.shown] === draft.text && draft.versions[target]) {
    draft.text = draft.versions[target];
    draft.shown = target;
    return syncReplyViews(item, { fade: true });
  }
  draft.target = target;
  const { text, shown } = draft;
  await workOnReply(item, draft, 'reply-translate', { text, language: target }, translated => {
    draft.versions = { [shown]: text, [target]: translated };
    draft.text = translated;
    draft.shown = target;
  });
}
// «Улучшить»: the text in the style of this correspondence, in the language it is written in. «Вернуть» brings the old one back.
async function enhanceReply(item) {
  if (dictation?.item.id === item.id) await stopDictation();
  const draft = replyDrafts.get(item.id);
  if (draft?.status !== 'ready' || draft.working || !draft.text.trim()) return;
  await workOnReply(item, draft, 'reply-enhance', { text: draft.text, language: draft.shown }, improved => {
    keepForUndo(draft);
    draft.text = improved;
    draft.touched = true;
    draft.versions = { [draft.shown]: improved };
  });
}

// Dictation by the browser's speech recognition. On the device where the browser can do it; otherwise the sound goes to
// the browser maker's servers, and that is asked about once, before the first word.
const SpeechRecognizer = window.SpeechRecognition || window.webkitSpeechRecognition;
const speechCodes = { русский: 'ru-RU', английский: 'en-US', нидерландский: 'nl-NL', немецкий: 'de-DE', французский: 'fr-FR', испанский: 'es-ES', итальянский: 'it-IT', португальский: 'pt-PT', польский: 'pl-PL', украинский: 'uk-UA' };
const voiceOnlineKey = 'mailRadar.voiceOnline';
const dictationLanguageKey = 'mailRadar.dictationLanguage';
let dictation = null; // { item, draft, recognition, finished }
const dictationLanguage = draft => storage.get('localStorage', dictationLanguageKey) === 'letter' && speechCodes[draft.language] ? draft.language : 'русский';
async function deviceSpeech(lang) {
  try { return await SpeechRecognizer.available?.({ langs: [lang], processLocally: true }) || 'unavailable'; }
  catch { return 'unavailable'; }
}
async function startDictation(box, item, { online = storage.get('localStorage', voiceOnlineKey) === '1' } = {}) {
  const draft = replyDrafts.get(item.id);
  if (draft?.status !== 'ready' || draft.working || draft.voiceStarting) return;
  draft.voiceStarting = true;
  const lang = speechCodes[dictationLanguage(draft)];
  const device = await deviceSpeech(lang);
  draft.voiceStarting = false;
  if (replyDrafts.get(item.id) !== draft || draft.working || !box.isConnected) return;
  if (device !== 'available' && !online) {
    draft.voiceAsk = device === 'downloadable' ? 'downloadable' : 'online';
    return syncReplyViews(item);
  }
  draft.voiceAsk = '';
  if (dictation) await stopDictation();
  // The model's untouched draft gives way to the user's own words («Вернуть» brings it back); in a text the user has
  // worked on, the words go where the cursor is.
  const area = box.querySelector('textarea');
  const own = draft.touched;
  const before = own ? draft.text.slice(0, area.selectionStart) : '';
  const after = own ? draft.text.slice(area.selectionEnd) : '';
  let kept = false;
  const recognition = new SpeechRecognizer();
  recognition.lang = lang;
  recognition.continuous = true;
  recognition.interimResults = true;
  if (device === 'available') recognition.processLocally = true;
  let finish;
  const session = { item, draft, recognition, finished: new Promise(resolve => { finish = resolve; }) };
  const end = () => {
    finish();
    if (dictation === session) dictation = null;
    syncReplyViews(item);
  };
  recognition.onresult = event => {
    if (session.discarded || replyDrafts.get(item.id) !== draft) return;
    const spoken = [...event.results].map(result => result[0].transcript.trim()).filter(Boolean).join(' ');
    if (!spoken) return;
    if (!kept) { keepForUndo(draft); kept = true; }
    setReplyText(draft, `${before}${before && !/\s$/.test(before) ? ' ' : ''}${spoken}${after && !/^[\s.,!?;:]/.test(after) ? ' ' : ''}${after}`);
    syncReplyViews(item);
  };
  recognition.onerror = event => {
    if (event.error === 'aborted') return;
    const texts = {
      'not-allowed': 'Нет доступа к микрофону. Разрешите его для этой страницы в браузере и в настройках macOS («Конфиденциальность и безопасность» → «Микрофон»).',
      'service-not-allowed': 'Браузер не разрешает распознавание речи. На Mac включите диктовку в настройках клавиатуры или откройте страницу в Chrome.',
      'audio-capture': 'Микрофон не найден.',
      'no-speech': 'Ничего не слышно. Попробуйте ещё раз.',
      network: 'Распознавание речи недоступно: нет связи с сервером браузера.',
      'language-not-supported': 'Браузер не распознаёт речь на этом языке.'
    };
    setMessage(texts[event.error] || 'Не удалось распознать речь. Попробуйте ещё раз.', 'error');
  };
  recognition.onend = end;
  dictation = session;
  try { recognition.start(); }
  catch { end(); setMessage('Не удалось включить микрофон. Попробуйте ещё раз.', 'error'); }
  syncReplyViews(item);
}
// Waits for the last words; a browser that never says it has finished is not waited for longer than two seconds.
async function stopDictation({ discard = false } = {}) {
  const session = dictation;
  if (!session) return;
  if (discard) session.discarded = true;
  try { if (discard) session.recognition.abort(); else session.recognition.stop(); } catch { }
  if (!discard) await Promise.race([session.finished, new Promise(resolve => setTimeout(resolve, 2_000))]);
  session.discarded = true;
  if (dictation === session) dictation = null;
  syncReplyViews(session.item);
}
async function answerVoiceAsk(box, item, choice) {
  const draft = replyDrafts.get(item.id);
  if (!draft) return;
  draft.voiceAsk = '';
  syncReplyViews(item);
  if (choice === 'online') {
    storage.set('localStorage', voiceOnlineKey, '1');
    return startDictation(box, item, { online: true });
  }
  if (choice !== 'install') return;
  showToast('Скачиваю распознавание речи на компьютер…');
  const done = await Promise.resolve(SpeechRecognizer.install({ langs: [speechCodes[dictationLanguage(draft)]], processLocally: true })).catch(() => false);
  if (done) return startDictation(box, item);
  setMessage('Не удалось скачать распознавание речи. Попробуйте ещё раз или диктуйте через интернет.', 'error');
}
function fillReplyBox(box, item, { compact }) {
  const draft = replyDrafts.get(item.id);
  if (!draft) return;
  // One skeleton for «being written» and «ready», built once: later only syncReplyBox() touches it, so the box keeps
  // its size through the first draft and every «Написать заново» (an error gets its own small layout).
  if (draft.status !== 'error' && box.dataset.state === 'built') return syncReplyBox(box, item);
  box.dataset.state = draft.status === 'error' ? 'error' : 'built';
  const foreign = draft.status === 'ready' && draft.language && draft.language !== 'русский';
  const icon = (cls, label, path) => `<button type="button" class="reply-draft-icon ${cls}" aria-label="${label}" title="${label}"><svg viewBox="0 0 24 24" aria-hidden="true">${path}</svg></button>`;
  const tools = [
    icon('reply-draft-retry', 'Написать заново', '<path d="M19 12a7 7 0 1 1-2.05-4.95"/><path d="M19 4.5V8h-3.5"/>'),
    icon('reply-draft-close', 'Закрыть', '<path d="m7 7 10 10M17 7 7 17"/>')
  ].join('');
  const head = `<div class="reply-draft-head"><span class="reply-draft-title">${compact ? 'Быстрый ответ' : 'Черновик ответа'}<svg class="model-cubes" viewBox="0 0 10 7" shape-rendering="crispEdges" aria-hidden="true"><rect class="px-cube" style="--c:0" x="0" y="4" width="3" height="3"/><rect class="px-cube" style="--c:1" x="0" y="4" width="3" height="3"/><rect class="px-cube" style="--c:2" x="0" y="4" width="3" height="3"/></svg></span><span class="reply-draft-tools">${tools}</span></div>`;
  if (draft.status === 'error') box.innerHTML = `${head}<p class="reply-draft-note is-error">${escapeText(draft.error)}</p>`;
  else {
    const labelled = (cls, label, title, path) => `<button type="button" class="reply-draft-tool ${cls}" title="${title}"><svg viewBox="0 0 24 24" aria-hidden="true">${path}</svg><span>${label}</span></button>`;
    const assist = `<div class="reply-draft-assist">${SpeechRecognizer ? `${labelled('reply-draft-mic', 'Надиктовать', 'Надиктовать ответ', '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/>')}<button type="button" class="reply-draft-tool reply-draft-spoken" hidden></button>` : ''}${labelled('reply-draft-enhance', 'Улучшить', 'Исправить и привести к стилю этой переписки, не меняя язык и смысл', '<path d="M11 4l1.8 5.2L18 11l-5.2 1.8L11 18l-1.8-5.2L4 11l5.2-1.8z"/><path d="M19 3v4M17 5h4M19 17v4M17 19h4"/>')}<button type="button" class="reply-draft-tool reply-draft-undo" title="Вернуть текст, который был до этого" hidden>Вернуть</button></div><div class="reply-draft-voice-ask" role="group" aria-label="Распознавание речи" hidden><p>Речь распознаёт браузер, и звук с микрофона уйдёт на серверы его разработчика (Google или Apple). Письма туда не отправляются.</p><button type="button" class="reply-draft-tool" data-voice="install">Скачать и распознавать на компьютере</button><button type="button" class="reply-draft-tool" data-voice="online">Диктовать через интернет</button><button type="button" class="reply-draft-tool" data-voice="cancel">Отмена</button></div><div class="reply-draft-warning" role="status" hidden><span></span><button type="button" class="reply-draft-tool"></button></div>`;
    box.innerHTML = `${head}<p class="reply-draft-to">Кому: ${escapeText(draft.to || item.senderName || '')}${foreign ? ` · <abbr title="Письмо на языке: ${escapeText(draft.language)}">${escapeText(languageCode(draft.language))}</abbr>` : ''}</p><span class="reply-draft-field"><textarea class="reply-draft-text" rows="${compact ? 6 : 8}" aria-label="${tr('Текст ответа')}" placeholder=" "></textarea><span class="reply-draft-busy" role="status"><span class="visually-hidden">Локальная модель пишет ответ…</span><i class="reply-skeleton" style="--w: 62%"></i><i class="reply-skeleton" style="--w: 88%"></i><i class="reply-skeleton" style="--w: 46%"></i></span></span>${assist}<div class="reply-suggestions" role="group" aria-label="Можно дописать"><span class="reply-suggestions-label">Можно дописать</span><span class="reply-suggestion-list"></span></div><div class="reply-draft-actions"><button type="button" class="bulk-archive-button reply-draft-send">Отправить</button><span class="reply-draft-more">${icon('reply-draft-copy', 'Копировать ответ', '<rect x="8" y="8" width="11" height="11" rx="1.5"/><path d="M5 15V6a1 1 0 0 1 1-1h9"/>')}${compact
      ? icon('reply-draft-expand', 'Развернуть под письмом', '<path d="M14 5h5v5M10 19H5v-5M19 5l-6 6M5 19l6-6"/>')
      : icon('reply-draft-gmail', 'Открыть ответ в Gmail', '<path d="M14 5h5v5M19 5l-8 8"/><path d="M17 13v5a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1h5"/>')}</span></div>`;
    const area = box.querySelector('textarea');
    const current = () => replyDrafts.get(item.id) || {};
    const gmailLink = () => `https://mail.google.com/mail/?${shared.currentEmail ? `authuser=${encodeURIComponent(shared.currentEmail)}&` : ''}view=cm&fs=1&to=${encodeURIComponent(current().to || '')}&su=${encodeURIComponent(current().subject || '')}&body=${encodeURIComponent(area.value)}`;
    box.querySelector('.reply-draft-gmail')?.addEventListener('click', () => window.open(gmailLink(), '_blank', 'noopener'));
    area.addEventListener('input', () => {
      setReplyText(current(), area.value);
      current().undo = null;
      syncReplyViews(item);
    });
    box.querySelector('.reply-draft-mic')?.addEventListener('click', () => {
      if (dictation?.item.id === item.id) void stopDictation();
      else void startDictation(box, item);
    });
    box.querySelector('.reply-draft-spoken')?.addEventListener('click', () => {
      storage.set('localStorage', dictationLanguageKey, dictationLanguage(current()) === 'русский' ? 'letter' : 'russian');
      current().voiceAsk = '';
      syncReplyViews(item);
    });
    box.querySelector('.reply-draft-voice-ask').addEventListener('click', event => {
      const choice = event.target.closest('[data-voice]')?.dataset.voice;
      if (choice) void answerVoiceAsk(box, item, choice);
    });
    box.querySelector('.reply-draft-enhance').addEventListener('click', () => void enhanceReply(item));
    box.querySelector('.reply-draft-undo').addEventListener('click', () => {
      Object.assign(current(), current().undo, { undo: null });
      syncReplyViews(item, { fade: true });
    });
    box.querySelector('.reply-draft-warning button').addEventListener('click', () => void showReplyLanguage(item, current().language));
    // A chosen phrase goes to the end of the reply as its own paragraph (or line, if the reply has no blank lines).
    box.querySelector('.reply-suggestion-list').addEventListener('click', event => {
      const chip = event.target.closest('.reply-suggestion');
      if (!chip) return;
      // Added to both versions of the reply (Russian and the letter's language), so the switch stays instant.
      const draft = current();
      const index = Number(chip.value);
      const phrases = { [draft.language]: draft.suggestionsTr?.[index] || '', русский: draft.suggestions?.[index] || '' };
      const join = (base, text) => `${base.trimEnd()}${/\n\s*\n/.test(base) ? '\n\n' : base.trim() ? '\n' : ''}${text}`;
      const paired = draft.versions[draft.shown] === draft.text;
      draft.text = join(draft.text, phrases[draft.shown] || chip.textContent.slice(2));
      draft.versions = paired ? Object.fromEntries(Object.entries(draft.versions).filter(([name]) => phrases[name]).map(([name, text]) => [name, join(text, phrases[name])])) : {};
      draft.touched = true;
      draft.undo = null;
      draft.suggestions = draft.suggestions.filter((_, position) => position !== index);
      if (draft.suggestionsTr?.length) draft.suggestionsTr = draft.suggestionsTr.filter((_, position) => position !== index);
      syncReplyViews(item);
    });
    // Sending cannot be undone: the first press asks, the second one sends (the question goes away after 4 s). A
    // reply in another language than the letter's can be sent too, but the question names its language.
    const send = box.querySelector('.reply-draft-send');
    let armed = 0;
    const disarm = () => { clearTimeout(armed); armed = 0; send.classList.remove('is-armed'); send.textContent = 'Отправить'; syncReplyBox(box, item); };
    send.addEventListener('click', async () => {
      if (dictation?.item.id === item.id) { await stopDictation(); disarm(); return; }
      if (!armed) {
        send.classList.add('is-armed');
        send.textContent = sendQuestion(current());
        armed = setTimeout(disarm, 4_000);
        return;
      }
      clearTimeout(armed);
      send.disabled = true;
      send.textContent = 'Отправляю…';
      try {
        const result = await api(`/api/messages/${encodeURIComponent(item.id)}/reply-send`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: area.value, to: current().to }), signal: AbortSignal.timeout(30_000) });
        replyDrafts.delete(item.id);
        removedReplies.delete(item.id);
        removeReplyDraft(replyStore, shared.currentAccountId, item.id);
        replyInline.delete(item.id);
        if (replyPopover?.item.id === item.id) closeReplyPopover();
        syncUnsentFilter();
        refreshReplyViews(item);
        markReplied(item.id);
        // The letter is looked up again at the press: it may have been moved while the notice was up.
        const archive = () => { const mail = archivableMail(item.id); if (mail) void archiveMail(mail); };
        showToast(`Ответ отправлен: ${result.to}.`, archivableMail(item.id) ? { actionLabel: 'В архив', onAction: archive } : {});
      } catch (error) {
        send.disabled = false;
        disarm();
        setMessage(error.message, 'error');
      }
    });
    box.querySelector('.reply-draft-copy').addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(area.value); }
      catch { area.select(); document.execCommand('copy'); }
      showToast('Ответ скопирован.');
    });
    box.querySelector('.reply-draft-expand')?.addEventListener('click', () => {
      openReplyBelow(item);
      // Only here: after the pencil in a narrow window a phone's keyboard would cover the letter.
      findCard(item.id)?.querySelector(':scope > .reply-draft textarea')?.focus({ preventScroll: true });
    });
    syncReplyBox(box, item);
  }
  box.querySelector('.reply-draft-close').addEventListener('click', () => {
    if (compact) closeReplyPopover();
    else closeReplyInline(item);
  });
  box.querySelector('.reply-draft-retry')?.addEventListener('click', () => void generateReplyDraft(item, { fresh: true }));
  if (compact) placeReplyPopover();
}

// Letters on screen go first in the server's prefetch queue (details and reply drafts made ahead of the click).
let prefetchTimer = 0;
let prefetchSent = '';
export function prefetchVisible() {
  clearTimeout(prefetchTimer);
  prefetchTimer = setTimeout(() => {
    if (document.hidden || shared.activeCategory === 'marketing' || shared.activeCategory === 'trash') return;
    const ids = [...cards.querySelectorAll('.card[data-message-id]:not(.is-out)')].filter(card => { const rect = card.getBoundingClientRect(); return rect.bottom > 0 && rect.top < window.innerHeight; }).slice(0, 6).map(card => card.dataset.messageId);
    const key = ids.join(',');
    if (!ids.length || key === prefetchSent) return;
    prefetchSent = key;
    void api('/api/prefetch', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ids }) }).catch(() => {});
  }, 900);
}
addEventListener('scroll', prefetchVisible, { passive: true });
