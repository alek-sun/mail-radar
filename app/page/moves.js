// First: the page starts in this order.
import './event-row.js';
import { sentences } from '../i18n.js';
import { mutedFilter } from '../mail-helpers.js';
import { api } from './connection.js';
import { detailsById } from './details.js';
import { loadCalendarSync } from './event-actions.js';
import { quietRender, render, syncList, syncRender, targetCard, trashAllMarketing } from './list.js';
import { loadSavedMessages } from './loading.js';
import { hideToastLine, messageText, setMessage, showToast, toastLines, toastSeq } from './notices.js';
import { getMailById } from './read-status.js';
import { replyMarks, settleReplies } from './replies.js';
import { cards, reducedMotion, shared } from './state.js';

// Ответы hide/restore/archive-read собраны из сохранённых данных и могут не знать прочитанность по Gmail.
// Answers to archive, trash and the like carry the saved letters without the read state, «can reply», «replied» and the
// one-time code: all are taken from what the page already knows. «Replied» never goes back, so a late answer cannot undo it.
// «Ответ не нужен» goes both ways: the server's value wins, but not over a mark just made here (`replyMarks`).
export function withKnownReadStatus(list) {
  const known = new Map([...shared.allMessages, ...shared.hiddenMessages, ...shared.marketingMessages, ...shared.trashedMessages].map(item => [item.id, item]));
  return (list || []).map(item => ({ ...item, isRead: typeof item.isRead === 'boolean' ? item.isRead : known.get(item.id)?.isRead, canReply: typeof item.canReply === 'boolean' ? item.canReply : known.get(item.id)?.canReply, signInCode: item.signInCode ?? known.get(item.id)?.signInCode, replied: item.replied === true || known.get(item.id)?.replied === true, replyDismissed: replyMarks.get(item.id)?.dismissed ?? (typeof item.replyDismissed === 'boolean' ? item.replyDismissed : known.get(item.id)?.replyDismissed), senderEmail: item.senderEmail || known.get(item.id)?.senderEmail || '' }));
}

export function findCard(id) {
  return [...document.querySelectorAll('.card[data-message-id]')].find(card => card.dataset.messageId === id);
}

// Mail being archived or trashed: id → 'archive' | 'trash'. It leaves the list as soon as its card has folded,
// and answers that arrive meanwhile (another deletion, a poll) must not bring it back.
export const leavingIds = new Map();
const notLeaving = (list, kinds = ['archive', 'trash']) => list.filter(mail => !kinds.includes(leavingIds.get(mail.id)));
// The server's archive lacks mails whose archiving is still on the way; those already folded away stay in it,
// otherwise the archive counter steps back and forth with every answer.
function withPendingArchive(list) {
  const ids = new Set(list.map(mail => mail.id));
  const pending = shared.hiddenMessages.filter(mail => leavingIds.get(mail.id) === 'archive' && !ids.has(mail.id));
  return pending.length ? [...list, ...pending].sort((a, b) => String(b.date).localeCompare(String(a.date))) : list;
}
// Mails being brought back ('restore' in leavingIds: from the archive, or out of the trash by «Отменить»): already in
// their list ('messages', 'marketing' or 'hidden') even when an answer does not have them yet, and out of the other lists.
export const restoringItems = new Map(); // id → { item, target }
const byDateDesc = (a, b) => String(b.date).localeCompare(String(a.date));
function withPendingRestore(list, target = 'messages') {
  const ids = new Set(list.map(mail => mail.id));
  const pending = [...restoringItems.values()].filter(entry => entry.target === target && leavingIds.get(entry.item.id) === 'restore' && !ids.has(entry.item.id)).map(entry => entry.item);
  return pending.length ? [...list, ...pending].sort(byDateDesc) : list;
}
const restoreTarget = item => item.marketing ? 'marketing' : 'messages';
// Attachments: id → the server's rough flag. Kept apart from the lists, because answers to archive, trash and the like
// come without it. The attachment list in the loaded details is exact and wins.
const attachFlags = new Map();
export function hasAttachments(id) {
  const details = detailsById.get(id);
  return details?.status === 'ready' ? Boolean(details.data.attachments?.length) : attachFlags.get(id) === true;
}
// The lists from a server answer (or the local ones again), with everything still on its way kept where it is going.
export function applyServerLists(result = {}) {
  const outOf = list => notLeaving(list, ['archive', 'trash', 'restore']);
  for (const list of [result.messages, result.hiddenMessages, result.marketingMessages, result.trashedMessages]) {
    for (const mail of list || []) if (typeof mail.attach === 'boolean') attachFlags.set(mail.id, mail.attach);
  }
  shared.allMessages = withKnownReadStatus(withPendingRestore(outOf(result.messages || shared.allMessages), 'messages'));
  shared.hiddenMessages = withKnownReadStatus(withPendingRestore(withPendingArchive(outOf(result.hiddenMessages || shared.hiddenMessages).concat()), 'hidden'));
  shared.marketingMessages = withKnownReadStatus(withPendingRestore(outOf(result.marketingMessages || shared.marketingMessages), 'marketing'));
  // The trash: without letters being brought back, with letters still on their way in (already folded away here).
  const trashedIds = new Set((result.trashedMessages || shared.trashedMessages).map(mail => mail.id));
  shared.trashedMessages = withKnownReadStatus([
    ...(result.trashedMessages || shared.trashedMessages).filter(mail => leavingIds.get(mail.id) !== 'restore'),
    ...shared.trashedMessages.filter(mail => leavingIds.get(mail.id) === 'trash' && !trashedIds.has(mail.id))
  ]).sort((a, b) => String(b.trashedAt).localeCompare(String(a.trashedAt)));
  // The server leaves muted senders out by itself; an answer sent before the mute, or a letter still on its way, does not.
  if (shared.mutedSenders.length) {
    const isMuted = mutedFilter(shared.mutedSenders);
    [shared.allMessages, shared.hiddenMessages, shared.marketingMessages, shared.trashedMessages] = [shared.allMessages, shared.hiddenMessages, shared.marketingMessages, shared.trashedMessages].map(list => list.filter(mail => !isMuted(mail)));
  }
  settleReplies();
}
// A done move stays in leavingIds for a while: answers to earlier requests come back out of order and still show the
// mail where it was, which then flashed back for a moment. «Отменить» replaces it at once.
// Each move marks the letter with its own token, so the timer of an earlier move never clears a later one of the same kind.
const leavingTokens = new Map();
export function setLeaving(id, kind) {
  forgetFailedMove(id);
  const token = Symbol(kind);
  leavingIds.set(id, kind);
  leavingTokens.set(id, token);
  return token;
}
const ownsLeaving = (id, token) => leavingTokens.get(id) === token;
// The move is over: its mark stays a while against late answers, unless a newer move of the letter owns it already.
export function releaseLeaving(id, token) {
  if (!ownsLeaving(id, token)) return;
  const kind = leavingIds.get(id);
  setTimeout(() => {
    if (leavingTokens.get(id) !== token) return;
    leavingTokens.delete(id);
    leavingIds.delete(id);
    if (kind === 'restore') restoringItems.delete(id);
  }, 30_000);
}
// While a card folds, a re-render would rebuild the list under it (a jump, a flash): it waits until the folding ends.
export let collapsingCards = 0;
let renderAfterCollapse = false;
export function renderSoon() {
  if (collapsingCards || outQueue.length) renderAfterCollapse = true;
  else render();
}
// Deleting or archiving several letters in a row: each card dims at once and the selection moves to the next letter,
// the list stays still, and half a second after the last one all dimmed cards fold away together.
export const outQueue = [];
let outTimer = 0;
function nextLiveCard(card) {
  const live = [...cards.querySelectorAll('.card[data-message-id]')].filter(element => element === card || !element.classList.contains('is-out'));
  const index = live.indexOf(card);
  return live[index + 1] || live[index - 1] || null;
}
// The selection on a card that leaves the list goes to its neighbour.
export function moveSelectionFrom(card) {
  if (card !== document.activeElement && !card.contains(document.activeElement) && card !== targetCard()) return;
  const next = nextLiveCard(card);
  // The last letter: the keys must not act on it a second time.
  if (!next) return card.blur();
  // No scrolling while the next letter is on screen: it moves up into the place of the folded ones by itself
  // (a scroll first made it two moves). Past the bottom edge the list scrolls just enough to show it.
  next.focus({ preventScroll: true });
  const rect = next.getBoundingClientRect();
  if (rect.bottom > window.innerHeight - 8 || rect.top < document.querySelector('main > header').getBoundingClientRect().bottom) next.scrollIntoView({ block: 'nearest', behavior: reducedMotion.matches ? 'auto' : 'smooth' });
}
// A whole batch (`moveSelection: false`) does not walk the selection through its own letters, which would scroll the list.
function sendOff(item, { moveSelection = true } = {}) {
  const card = findCard(item.id);
  if (card) {
    if (!moveSelection) {
      if (card.contains(document.activeElement)) document.activeElement.blur();
    } else moveSelectionFrom(card);
    card.classList.add('is-out');
    card.tabIndex = -1;
  }
  return new Promise(resolve => {
    outQueue.push({ item, resolve });
    clearTimeout(outTimer);
    outTimer = setTimeout(flushOut, 500);
  });
}
async function flushOut() {
  const batch = outQueue.splice(0);
  collapsingCards++;
  // Headings whose whole group goes fold along, and the heading that will open the list drops its top margin,
  // so the list after the re-render stands exactly where the folding left it.
  const goingIds = new Set(batch.map(({ item }) => item.id));
  const children = [...cards.children];
  const going = new Set(children.filter(element => goingIds.has(element.dataset?.messageId)));
  children.forEach((element, index) => {
    if (!element.classList.contains('day-group-title')) return;
    const group = [];
    for (let next = index + 1; next < children.length && !children[next].classList.contains('day-group-title'); next++) group.push(children[next]);
    if (group.length && group.every(card => going.has(card))) going.add(element);
  });
  // Sent-off letters already scrolled away above the header go at once, and the scroll is moved by the same amount,
  // so the letter in focus stays where it is; only the ones on screen fold.
  const viewTop = document.querySelector('main > header').getBoundingClientRect().bottom;
  const above = [...going].filter(element => element.getBoundingClientRect().bottom <= viewTop);
  if (above.length) {
    const anchor = children.find(element => !going.has(element) && element.getBoundingClientRect().bottom > viewTop);
    const before = anchor?.getBoundingClientRect().top;
    for (const element of above) { element.style.display = 'none'; going.delete(element); }
    if (anchor) window.scrollBy({ top: anchor.getBoundingClientRect().top - before, behavior: 'instant' });
  }
  // A sent-off letter half hidden under the header would fold whole and pull the list up under the header: its hidden
  // part goes at once (the box is cut to what shows) and the scroll moves back by as much, so nothing on screen moves.
  for (const element of going) {
    const rect = element.getBoundingClientRect();
    const hidden = Math.min(rect.bottom, viewTop) - rect.top;
    if (hidden <= 0.5 || rect.bottom <= viewTop) continue;
    const scale = rect.height / parseFloat(getComputedStyle(element).height) || 1;
    element.style.height = `${(rect.bottom - viewTop) / scale}px`;
    element.style.overflow = 'hidden';
    window.scrollBy({ top: -hidden, behavior: 'instant' });
  }
  // The longer the way the list has to close up, the longer it takes: 0.3 s for one letter, up to 0.7 s for a dozen.
  const distance = [...going].reduce((sum, element) => sum + element.offsetHeight + 10, 0);
  collapseMs = Math.round(Math.min(700, Math.max(300, 220 + distance * 0.22)));
  cards.style.setProperty('--collapse-dur', `${collapseMs}ms`);
  const firstStaying = children.find(element => !going.has(element));
  if (firstStaying?.classList.contains('day-group-title') && firstStaying !== children[0]) firstStaying.classList.add('is-first-now');
  await Promise.all([...going].map(element => (element.classList.contains('day-group-title') && !element.classList.contains('is-leaving') ? collapseCard(element) : element.classList.contains('card') ? collapseCard(element) : null)));
  // Out of the list (archived ones into the archive) right away; the server answers only bring the rest in sync.
  for (const { item } of batch) {
    const kind = leavingIds.get(item.id);
    if (kind === 'restore') {
      applyServerLists();
      continue;
    }
    shared.allMessages = shared.allMessages.filter(mail => mail.id !== item.id);
    shared.marketingMessages = shared.marketingMessages.filter(mail => mail.id !== item.id);
    if (kind === 'trash' && !shared.trashedMessages.some(mail => mail.id === item.id)) shared.trashedMessages = [{ ...item, trashedAt: new Date().toISOString(), trashedFrom: trashOrigins.get(item.id) || 'messages' }, ...shared.trashedMessages];
    if (kind === 'trash') shared.hiddenMessages = shared.hiddenMessages.filter(mail => mail.id !== item.id);
    else if (!shared.hiddenMessages.some(mail => mail.id === item.id)) shared.hiddenMessages = [...shared.hiddenMessages, item];
  }
  settleReplies();
  collapsingCards--;
  renderAfterCollapse = false;
  cards.style.removeProperty('--collapse-dur');
  collapseMs = 300;
  // The rebuilt list must stand exactly where the folded one stood: the letter in focus keeps its place on screen.
  const anchorId = document.activeElement?.closest?.('.card[data-message-id]')?.dataset.messageId;
  const anchorTop = anchorId ? findCard(anchorId)?.getBoundingClientRect().top : undefined;
  quietRender();
  const anchorAfter = anchorTop !== undefined ? findCard(anchorId)?.getBoundingClientRect().top : undefined;
  if (anchorAfter !== undefined && Math.abs(anchorAfter - anchorTop) > 0.5) window.scrollBy({ top: anchorAfter - anchorTop, behavior: 'instant' });
  for (const { resolve } of batch) resolve();
}
let collapseMs = 300;
export function collapseCard(card) {
  if (!card?.isConnected || reducedMotion.matches) return Promise.resolve();
  collapsingCards++;
  return new Promise(resolve => {
    let finished = false;
    const done = () => {
      if (finished) return;
      finished = true;
      collapsingCards--;
      if (!collapsingCards && renderAfterCollapse) { renderAfterCollapse = false; render(); }
      resolve();
    };
    // The last card of a day group takes its heading along, so nothing jumps after the re-render.
    const heading = card.previousElementSibling;
    const lastInGroup = heading?.classList.contains('day-group-title') && !card.nextElementSibling?.classList.contains('card');
    const leaving = lastInGroup ? [card, heading] : [card];
    // The exact (fractional) height: offsetHeight rounds, and a dozen rounded cards pushed the list down a few pixels first.
    for (const element of leaving) element.style.height = getComputedStyle(element).height;
    card.getBoundingClientRect();
    for (const element of leaving) {
      element.classList.add('is-leaving');
      element.style.height = '0px';
    }
    card.addEventListener('transitionend', event => { if (event.propertyName === 'height') done(); });
    setTimeout(done, collapseMs + 220);
  });
}

// Requests about one mail go one after another: a return from the archive sent while its archiving still waits
// for the server would find nothing in the archive («Письмо больше не находится в архиве»).
const mailRequests = new Map();
export function mailRequest(id, run) {
  const request = (mailRequests.get(id) || Promise.resolve()).catch(() => {}).then(run);
  mailRequests.set(id, request);
  request.catch(() => {}).finally(() => { if (mailRequests.get(id) === request) mailRequests.delete(id); });
  return request;
}
// The same request for many letters: the server takes one at a time, so each waits for the one before it (sent together,
// they would only meet each other's 409 until the retries run out). Every letter's place in its own queue is taken now.
// Someone else waiting for the server (a letter trashed meanwhile) is let through between two letters.
function mailRequestsInTurn(items, endpoint) {
  let before = Promise.resolve();
  return items.map(({ id }) => {
    const turn = before;
    const request = mailRequest(id, async () => {
      await turn;
      if (waitingForIdle) await new Promise(resolve => setTimeout(resolve, idleRetryMs));
      return apiWhenIdle(`/api/messages/${encodeURIComponent(id)}/${endpoint}`, { method: 'POST' });
    });
    before = request.then(() => {}, () => {});
    return request;
  });
}
// The server answers 409 while a refresh or another mail operation is running; wait and retry.
const idleRetryMs = 1_500;
let waitingForIdle = 0;
export async function apiWhenIdle(url, options) {
  for (let attempt = 0; ; attempt++) {
    try { return await api(url, options); }
    catch (error) {
      if (error.status !== 409 || attempt >= 40) throw error;
      waitingForIdle++;
      await new Promise(resolve => setTimeout(resolve, idleRetryMs));
      waitingForIdle--;
    }
  }
}

// What happened to the mail's Google Calendar events, a sentence for the toast; a calendar error goes to the message bar.
function calendarNote(calendar) {
  if (!calendar) return '';
  if (calendar.error) setMessage(calendar.error, 'error');
  if (calendar.removed || calendar.restored) void loadCalendarSync();
  if (calendar.removed) return calendar.removed === 1 ? 'Событие удалено из Google Календаря.' : `Событий удалено из Google Календаря: ${calendar.removed}.`;
  if (calendar.restored) return calendar.restored === 1 ? 'Событие возвращено в Google Календарь.' : `Событий возвращено в Google Календарь: ${calendar.restored}.`;
  return '';
}

// Delete = Gmail Trash; the toast can bring the mail back.
// Like Apple Mail, the card leaves at once and the ones below move up while the request runs.
// Where each trashed letter came from: «Отменить» and «Вернуть» in «Удалённые» put it back there.
const trashOrigins = new Map();
// trashMail(), archiveMail() and the returns report a failure themselves and answer whether the letter has moved.
export async function trashMail(item, { lead = '' } = {}) {
  const from = shared.hiddenMessages.some(mail => mail.id === item.id) ? 'hidden' : shared.marketingMessages.some(mail => mail.id === item.id) ? 'marketing' : 'messages';
  trashOrigins.set(item.id, from);
  forgetMoveNotice(item.id);
  const token = setLeaving(item.id, 'trash');
  shared.mailEpoch++;
  const request = mailRequest(item.id, () => apiWhenIdle(`/api/messages/${encodeURIComponent(item.id)}/trash`, { method: 'POST' })).then(result => ({ result }), error => ({ error }));
  const [{ result, error }] = await Promise.all([request, sendOff(item)]);
  if (error) { await failMoves('trash', [{ item, home: from, token }], error.message); return false; }
  releaseLeaving(item.id, token);
  shared.mailEpoch++;
  applyServerLists(result);
  syncRender();
  // Not when the letter has been moved again meanwhile: «Отменить» would undo the wrong move.
  if (ownsLeaving(item.id, token)) announceMove('trash', { item, target: from }, { lead, note: calendarNote(result.calendar) });
  return true;
}

// The page's current copy of a letter that can be archived now: in the list or «Маркетинг», and not on its way out.
export function archivableMail(id) {
  if (['archive', 'trash'].includes(leavingIds.get(id))) return null;
  return shared.allMessages.find(mail => mail.id === id) || shared.marketingMessages.find(mail => mail.id === id) || null;
}
const archiveHome = item => shared.marketingMessages.some(mail => mail.id === item.id) ? 'marketing' : 'messages';
export async function archiveMail(item, text = '') {
  const home = archiveHome(item);
  forgetMoveNotice(item.id);
  const token = setLeaving(item.id, 'archive');
  shared.mailEpoch++;
  const request = mailRequest(item.id, () => apiWhenIdle(`/api/messages/${encodeURIComponent(item.id)}/hide`, { method: 'POST' })).then(result => ({ result }), error => ({ error }));
  const [{ result, error }] = await Promise.all([request, sendOff(item)]);
  if (error) { await failMoves('archive', [{ item, home, token }], error.message); return false; }
  releaseLeaving(item.id, token);
  shared.mailEpoch++;
  applyServerLists(result);
  syncRender();
  if (ownsLeaving(item.id, token)) announceMove('archive', { item, target: restoreTarget(item) }, { text, note: calendarNote(result.calendar) });
  return true;
}

// «Архивировать эти»: every letter is archived as by hand (with its calendar events), but the cards fold away together and
// one notice with one «Отменить» covers the batch. Letters the server refused come back to the list, and «Повторить»
// archives only them.
export async function archiveMails(items) {
  const tokens = new Map();
  const homes = new Map();
  for (const item of items) {
    homes.set(item.id, archiveHome(item));
    forgetMoveNotice(item.id);
    tokens.set(item.id, setLeaving(item.id, 'archive'));
  }
  shared.mailEpoch++;
  const requests = mailRequestsInTurn(items, 'hide');
  await Promise.all(items.map(item => sendOff(item, { moveSelection: false })));
  const entries = [];
  let removed = 0;
  let calendarError = '';
  const failed = [];
  let reason = '';
  for (const [index, item] of items.entries()) {
    const token = tokens.get(item.id);
    try {
      const result = await requests[index];
      releaseLeaving(item.id, token);
      applyServerLists(result);
      removed += result.calendar?.removed || 0;
      calendarError ||= result.calendar?.error || '';
      entries.push({ item, target: restoreTarget(item) });
    } catch (error) {
      failed.push({ item, home: homes.get(item.id), token });
      reason = error.message;
    }
  }
  shared.mailEpoch++;
  syncRender();
  const note = calendarNote({ removed, error: calendarError });
  // A letter moved again meanwhile is not in the notice: «Отменить» would undo the wrong move.
  const moved = entries.filter(({ item }) => ownsLeaving(item.id, tokens.get(item.id)));
  if (moved.length) announceMove('archive', moved, { note });
  if (failed.length) await failMoves('archive', failed, reason);
}

// One letter returned from the «Архив» tab goes the way of archive and trash: it dims at once, the selection moves on,
// and the returned letters fold away together half a second after the last one.
async function restoreFromArchive(item, { endpoint = 'restore', target = restoreTarget(item) } = {}) {
  forgetMoveNotice(item.id);
  const token = setLeaving(item.id, 'restore');
  restoringItems.set(item.id, { item, target });
  shared.mailEpoch++;
  const request = mailRequest(item.id, () => apiWhenIdle(`/api/messages/${encodeURIComponent(item.id)}/${endpoint}`, { method: 'POST' })).then(result => ({ result }), error => ({ error }));
  const [{ result, error }] = await Promise.all([request, sendOff(item)]);
  if (error) {
    await failMoves(endpoint, [{ item, target, home: returnHome(endpoint), token }], error.message);
    return 0;
  }
  shared.mailEpoch++;
  releaseLeaving(item.id, token);
  applyServerLists(result);
  syncRender();
  if (result.calendar?.restored) void loadCalendarSync();
  if (result.calendar?.error) setMessage(result.calendar.error, 'error');
  if (ownsLeaving(item.id, token)) announceMove('restore', { item }, { note: calendarNote({ restored: result.calendar?.restored || 0 }) });
  return 1;
}

// Moves done one after another share one notice: «В архив перемещено писем: 5» with one «Отменить» that brings all
// five back (each letter used to replace the notice, so only the last one could be undone).
let moveNotice = null;
export function announceMove(kind, moved, { text = '', lead = '', note = '' } = {}) {
  if (!moveNotice || moveNotice.kind !== kind || moveNotice.toast !== toastSeq || !toastLines.notice.live) moveNotice = { kind, entries: [] };
  moveNotice.entries.push(...[moved].flat());
  const notice = moveNotice;
  const n = notice.entries.length;
  const message = n === 1 && text ? text
    : kind === 'archive' ? (n === 1 ? 'Письмо перемещено в архив Gmail.' : `В архив перемещено писем: ${n}.`)
    : kind === 'trash' ? (n === 1 ? 'Письмо удалено в корзину Gmail.' : `В корзину удалено писем: ${n}.`)
    : n === 1 ? 'Письмо возвращено в список.' : `Возвращено писем: ${n}.`;
  // The letters are read at the click: one moved again since then (say, trashed from «Архив») is no longer undone here.
  const undo = kind === 'archive' ? () => returnMails(notice.entries, 'restore') : kind === 'trash' ? () => returnMails(notice.entries, 'untrash') : null;
  showToast(sentences(n === 1 ? lead : '', message, note), undo ? { actionLabel: 'Отменить', onAction: () => { moveNotice = null; void undo(); } } : {});
  moveNotice.toast = toastSeq;
}

// A letter moved again leaves the notice of its previous move.
export function forgetMoveNotice(id) {
  if (moveNotice) moveNotice.entries = moveNotice.entries.filter(entry => entry.item.id !== id);
}

// Moves the server refused: the letters are back where they were, the reason is in the message bar and, as that may be
// scrolled away, in the toast with «Повторить». Failures that come while it is on screen are added to it.
// kind: 'archive' | 'trash' | 'restore' | 'untrash'; home: the list the letter was leaving; target: where a return puts it.
export let failedMoves = null; // { entries: [{ kind, item, home, target }], reason, text }, or { entries: [], text } of «Архивировать прочитанные»
const returnHome = endpoint => endpoint === 'untrash' ? 'trash' : 'hidden';
const homeLists = { messages: () => shared.allMessages, marketing: () => shared.marketingMessages, hidden: () => shared.hiddenMessages, trash: () => shared.trashedMessages };
const atHome = ({ item, home }) => homeLists[home]().find(mail => mail.id === item.id);
async function failMoves(kind, moves, reason) {
  // A letter moved again meanwhile stays with its newer move, which reports for itself.
  const own = () => moves.filter(({ item, token }) => ownsLeaving(item.id, token));
  for (const { item, home, target } of own()) {
    leavingIds.delete(item.id);
    restoringItems.delete(item.id);
    putBack(item, home, target);
  }
  shared.mailEpoch++;
  syncRender();
  await loadSavedMessages();
  reportFailedMoves(kind, own(), reason);
}
// Without waiting for the server's lists: it may be the server that cannot be reached.
function putBack(item, home, target = 'messages') {
  const back = list => [item, ...list].sort(byDateDesc);
  const without = list => list.filter(mail => mail.id !== item.id);
  shared.allMessages = home === 'messages' ? back(without(shared.allMessages)) : without(shared.allMessages);
  shared.marketingMessages = home === 'marketing' ? back(without(shared.marketingMessages)) : without(shared.marketingMessages);
  shared.hiddenMessages = home === 'hidden' ? back(without(shared.hiddenMessages)) : without(shared.hiddenMessages);
  shared.trashedMessages = without(shared.trashedMessages);
  if (home === 'trash') shared.trashedMessages = [{ ...item, trashedAt: item.trashedAt || new Date().toISOString(), trashedFrom: target }, ...shared.trashedMessages].sort((a, b) => String(b.trashedAt).localeCompare(String(a.trashedAt)));
}
export function reportFailedMoves(kind, moves, reason) {
  if (!moves.length) return setMessage(reason, 'error');
  if (!failedMoves?.entries.length || !toastLines.failure.live) failedMoves = { entries: [] };
  failedMoves.entries.push(...moves.map(({ item, home, target }) => ({ kind, item, home, target })));
  failedMoves.reason = reason || failedMoves.reason || '';
  // A letter that is no longer where it was cannot be moved again: then there is nothing to repeat.
  showFailure(failedMovesText(failedMoves), failedMoves.entries.some(atHome) ? retryFailedMoves : null);
}
function failedMovesText({ entries, reason }) {
  const n = entries.length;
  const kinds = new Set(entries.map(({ kind }) => kind === 'untrash' ? 'restore' : kind));
  const kind = kinds.size === 1 ? [...kinds][0] : '';
  if (kind === 'trash' && !reason) return `Не перемещено в корзину писем: ${n}.`;
  if (n === 1) return kind === 'archive' ? `Не удалось перенести письмо в архив: ${reason}` : kind === 'trash' ? `Не удалось удалить письмо в корзину: ${reason}` : `Не удалось вернуть письмо: ${reason}`;
  return kind === 'archive' ? `Не удалось перенести в архив писем: ${n}. ${reason}`
    : kind === 'trash' ? `Не удалось удалить в корзину писем: ${n}. ${reason}`
    : kind ? `Не удалось вернуть писем: ${n}. ${reason}` : `Не удалось переместить писем: ${n}. ${reason}`;
}
function showFailure(text, retry) {
  failedMoves.text = text;
  setMessage(text, 'error');
  showToast(text, { line: 'failure', ms: 10_000, ...(retry ? { actionLabel: 'Повторить', onAction: retry } : {}) });
}
// «Архивировать прочитанные» failed: the server picks the letters itself, so «Повторить» repeats the whole request.
export function reportFailedAction(text, retry) {
  failedMoves = { entries: [] };
  showFailure(text, () => { dropFailure(); retry(); });
}
export function dropFailure() {
  if (!failedMoves) return;
  if (messageText() === failedMoves.text) setMessage('');
  failedMoves = null;
  if (toastLines.failure.live) hideToastLine('failure');
}
// A new move of the letter replaces its failed one.
export function forgetFailedMove(id) {
  if (!failedMoves?.entries.some(({ item }) => item.id === id)) return;
  failedMoves.entries = failedMoves.entries.filter(({ item }) => item.id !== id);
  if (!failedMoves.entries.length) return dropFailure();
  const text = failedMovesText(failedMoves);
  if (messageText() === failedMoves.text) setMessage(text, 'error');
  failedMoves.text = text;
  toastLines.failure.element.querySelector('span').textContent = text;
}
// The same moves of the same letters; one that has left its list meanwhile is left alone.
function retryFailedMoves() {
  const moves = (failedMoves?.entries || []).map(entry => ({ ...entry, item: atHome(entry) })).filter(({ item }) => item);
  dropFailure();
  const of = kind => moves.filter(entry => entry.kind === kind);
  const archive = of('archive').map(({ item }) => item);
  if (archive.length > 1) void archiveMails(archive);
  else if (archive.length) void archiveMail(archive[0]);
  // «Удалить все» in «Маркетинг» is one request; other letters go one by one, as they did.
  const mailings = of('trash').filter(({ home }) => home === 'marketing').map(({ item }) => item.id);
  if (mailings.length > 1) void trashAllMarketing(mailings);
  for (const { item, home } of of('trash')) if (home !== 'marketing' || mailings.length === 1) void trashMail(item);
  for (const endpoint of ['restore', 'untrash']) if (of(endpoint).length) void returnMails(of(endpoint), endpoint);
}

// «Отменить» after archive or trash: every letter is back on screen at once, the server is told one letter at a time.
async function returnMails(entries, endpoint, { silent = false } = {}) {
  const tokens = new Map();
  for (const entry of entries) {
    tokens.set(entry.item.id, setLeaving(entry.item.id, 'restore'));
    restoringItems.set(entry.item.id, entry);
  }
  shared.mailEpoch++;
  applyServerLists();
  syncList();
  let returned = 0;
  let calendarBack = 0;
  const failed = [];
  let reason = '';
  // Every request takes its place in its letter's queue right now: an archive or trash of the same letter done
  // meanwhile must reach the server after its return, not before.
  const requests = mailRequestsInTurn(entries.map(({ item }) => item), endpoint);
  for (const [index, { item, target }] of entries.entries()) {
    try {
      const result = await requests[index];
      releaseLeaving(item.id, tokens.get(item.id));
      applyServerLists(result);
      if (result.calendar?.error) setMessage(result.calendar.error, 'error');
      calendarBack += result.calendar?.restored || 0;
      returned++;
    } catch (error) {
      failed.push({ item, target, home: returnHome(endpoint), token: tokens.get(item.id) });
      reason = error.message;
    }
  }
  shared.mailEpoch++;
  syncRender();
  if (calendarBack) void loadCalendarSync();
  if (returned && !silent) showToast(sentences(returned === 1 ? (endpoint === 'untrash' ? 'Письмо возвращено из корзины.' : 'Письмо возвращено в список.') : `Возвращено писем: ${returned}.`, calendarNote({ restored: calendarBack })));
  if (failed.length) await failMoves(endpoint, failed, reason);
  return returned;
}

export async function restoreMails(ids, { silent = false } = {}) {
  if (ids.length === 1 && !silent && ['archive', 'trash'].includes(shared.activeCategory) && findCard(ids[0]) && !reducedMotion.matches) {
    const item = getMailById(ids[0]);
    if (item && shared.activeCategory === 'trash') return restoreFromArchive(item, { endpoint: 'untrash', target: item.trashedFrom || 'messages' });
    if (item) return restoreFromArchive(item);
  }
  const entries = ids.map(id => shared.hiddenMessages.find(mail => mail.id === id)).filter(Boolean).map(item => ({ item, target: restoreTarget(item) }));
  return returnMails(entries, 'restore', { silent });
}
