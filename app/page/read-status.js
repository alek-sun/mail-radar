// First: the page starts in this order.
import './connection.js';
import { renderCalendar } from './calendar.js';
import { updateListSummary } from './filters.js';
import { renderTabCounts } from './list.js';
import { apiWhenIdle, leavingIds, mailRequest } from './moves.js';
import { setMessage } from './notices.js';
import { pendingReadTimers, readStatusInFlight, shared, suppressAutoReadUntilExit } from './state.js';

export function getMailById(id) {
  return shared.allMessages.find(item => item.id === id) || shared.hiddenMessages.find(item => item.id === id) || shared.marketingMessages.find(item => item.id === id) || (shared.activeCategory === 'trash' ? shared.trashedMessages.find(item => item.id === id) : undefined);
}

function clearReadTimer(id) {
  const timer = pendingReadTimers.get(id);
  if (timer) clearTimeout(timer);
  pendingReadTimers.delete(id);
}

function updateReadStateLocally(id, isRead) {
  shared.allMessages = shared.allMessages.map(item => item.id === id ? { ...item, isRead } : item);
  shared.hiddenMessages = shared.hiddenMessages.map(item => item.id === id ? { ...item, isRead } : item);
  shared.marketingMessages = shared.marketingMessages.map(item => item.id === id ? { ...item, isRead } : item);
  if (isRead) {
    shared.newMessageIds.delete(id);
    suppressAutoReadUntilExit.delete(id);
  } else {
    shared.newMessageIds.add(id);
    suppressAutoReadUntilExit.add(id);
  }
  clearReadTimer(id);
  for (const card of document.querySelectorAll('.card[data-message-id]')) {
    if (card.dataset.messageId !== id) continue;
    card.classList.toggle('unread-mail', !isRead);
  }
  updateListSummary();
  renderTabCounts();
  renderCalendar();
}

async function syncReadStatusWithGmail(id, isRead) {
  if (!shared.gmailModifyEnabled || readStatusInFlight.has(id)) return false;
  readStatusInFlight.add(id);
  try {
    // In the letter's own queue (after a trash sent before it), and not at all once it is in the trash: the server no
    // longer knows it there and answered «Письмо не найдено в Mail Radar».
    const gone = () => leavingIds.get(id) === 'trash' || shared.trashedMessages.some(mail => mail.id === id);
    const request = shared.readStatusQueue.then(() => mailRequest(id, () => gone() ? null : apiWhenIdle(`/api/messages/${encodeURIComponent(id)}/read-status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isRead })
      })));
    shared.readStatusQueue = request.then(() => undefined, () => undefined);
    const result = await request;
    if (!result) return false;
    updateReadStateLocally(id, result.isRead);
    return true;
  } catch (error) {
    // Deleted meanwhile (here or in another tab): nothing to mark.
    if (error.status !== 404) setMessage(error.message, 'error');
    return false;
  } finally {
    readStatusInFlight.delete(id);
  }
}

function isCardVisibleInViewport(card) {
  const rect = card.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0 && rect.right > 0 && rect.bottom > 0 && rect.left < window.innerWidth && rect.top < window.innerHeight;
}

function startReadTimer(card, id) {
  const item = getMailById(id);
  if (!item || item.isRead || suppressAutoReadUntilExit.has(id) || readStatusInFlight.has(id) || pendingReadTimers.has(id)) return;
  const timer = setTimeout(() => {
    pendingReadTimers.delete(id);
    if (!card.isConnected || card.classList.contains('is-out') || ['archive', 'trash'].includes(leavingIds.get(id)) || document.visibilityState !== 'visible' || !isCardVisibleInViewport(card) || getMailById(id)?.isRead) return;
    void syncReadStatusWithGmail(id, true);
  }, 1_000);
  pendingReadTimers.set(id, timer);
}

export function observeUnreadCards() {
  shared.readVisibilityObserver?.disconnect();
  for (const id of pendingReadTimers.keys()) clearReadTimer(id);
  if (!shared.gmailModifyEnabled || typeof IntersectionObserver === 'undefined') return;
  shared.readVisibilityObserver = new IntersectionObserver(entries => {
    for (const entry of entries) {
      const card = entry.target;
      const id = card.dataset.messageId;
      const item = getMailById(id);
      const visible = entry.isIntersecting && entry.intersectionRatio > 0;
      if (!visible || document.visibilityState !== 'visible') {
        clearReadTimer(id);
        if (!visible) suppressAutoReadUntilExit.delete(id);
        continue;
      }
      if (!item || item.isRead) continue;
      startReadTimer(card, id);
    }
  }, { threshold: [0] });
  document.querySelectorAll('.card[data-message-id]').forEach(card => {
    shared.readVisibilityObserver.observe(card);
    if (isCardVisibleInViewport(card)) startReadTimer(card, card.dataset.messageId);
  });
}

export function getVisibleMailIds() {
  if (document.visibilityState !== 'visible') return new Set();
  return new Set([...document.querySelectorAll('.card[data-message-id]')].filter(card => {
    const rect = card.getBoundingClientRect();
    const area = rect.width * rect.height;
    if (!area) return false;
    const visibleWidth = Math.max(0, Math.min(rect.right, window.innerWidth) - Math.max(rect.left, 0));
    const visibleHeight = Math.max(0, Math.min(rect.bottom, window.innerHeight) - Math.max(rect.top, 0));
    return visibleWidth * visibleHeight / area >= 0.5;
  }).map(card => card.dataset.messageId));
}

// IntersectionObserver fires only when visibility changes, so a missed timer would wait for the next scroll.
setInterval(() => {
  if (!shared.gmailModifyEnabled || document.visibilityState !== 'visible') return;
  for (const card of document.querySelectorAll('.card.unread-mail[data-message-id]')) {
    if (isCardVisibleInViewport(card)) startReadTimer(card, card.dataset.messageId);
  }
}, 1_500);

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    shared.readVisibilityObserver?.disconnect();
    for (const id of pendingReadTimers.keys()) clearReadTimer(id);
  } else observeUnreadCards();
});
