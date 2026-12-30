// First: the page starts in this order.
import './header.js';
import { $ } from './language.js';
import { message, shared } from './state.js';

// The toast has two lines, each with its own button and time: a failed move of letters («Повторить») above the ordinary
// notice («Отменить»), so neither takes the other away. The notice stays at the bottom edge, where its button was.
// When the other line takes the bottom edge, its button comes under the pointer: for a moment it ignores the pointer,
// or the second click of a double click on «Отменить» would press «Повторить» (and the other way round).
export const toastLines = { failure: { live: false }, notice: { live: false } };
const toastSettleMs = 600;
const undoLabel = 'Отменить'; // only this button answers Cmd+Z, not «Понятно» or «Вернуть»
let toastBottom = null; // the line last seen at the bottom edge, kept while the toast is hidden
export let toastSeq = 0;
export function showToast(text, { actionLabel = '', onAction, ms = 0, line = 'notice' } = {}) {
  if (line === 'notice') toastSeq++;
  const own = toastLines[line];
  const element = document.createElement('div');
  element.className = 'toast-line';
  const textElement = document.createElement('span');
  textElement.textContent = text;
  element.append(textElement);
  own.undo = null;
  if (actionLabel && onAction) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'toast-action';
    button.textContent = actionLabel;
    let pressed = false; // once only: the pressed line may stay on screen while the toast fades out
    const press = () => {
      if (pressed) return;
      pressed = true;
      hideToastLine(line);
      onAction();
    };
    // detail is 0 for the keyboard, which needs no wait.
    button.addEventListener('click', event => { if (!event.detail || !(event.timeStamp < own.settledAt)) press(); });
    if (actionLabel === undoLabel) own.undo = press;
    element.append(button);
  }
  own.element?.remove();
  own.element = element;
  own.live = true;
  clearTimeout(own.timer);
  own.timer = setTimeout(() => hideToastLine(line), ms || (actionLabel ? 6_000 : 4_500));
  drawToast();
}
export function hideToastLine(line) {
  clearTimeout(toastLines[line].timer);
  toastLines[line].live = false;
  drawToast();
}
// Cmd+Z: the same as «Отменить» of the ordinary notice while it is on screen. No click event: that would close an open popover.
export function undoNotice() {
  const { live, undo } = toastLines.notice;
  if (!live || !undo) return false;
  undo();
  return true;
}
function drawToast() {
  const toast = $('#toast');
  const { failure, notice } = toastLines;
  const live = [failure, notice].filter(own => own.live);
  // The last line stays in place while the toast fades out. A line that stays is not touched: its button may hold the focus.
  if (live.length) for (const own of [failure, notice]) if (!own.live) own.element?.remove();
  if (failure.live && !failure.element.isConnected) toast.prepend(failure.element);
  if (notice.live && !notice.element.isConnected) toast.append(notice.element);
  const bottom = live.at(-1);
  if (bottom && bottom !== toastBottom) {
    if (toastBottom) bottom.settledAt = performance.now() + toastSettleMs;
    toastBottom = bottom;
  }
  toast.classList.toggle('is-visible', live.length > 0);
  toast.classList.toggle('has-action', live.some(own => own.element.querySelector('.toast-action')));
}

// The open account carries a caret: clicking it opens the account menu.
export function accountCaret() {
  const caret = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  caret.setAttribute('viewBox', '0 0 24 24');
  caret.setAttribute('aria-hidden', 'true');
  caret.classList.add('account-caret');
  caret.innerHTML = '<path d="m7 10 5 5 5-5"/>';
  return caret;
}

export function showCurrentEmail(emailAddress) {
  const element = $('#current-email');
  const visible = Boolean(emailAddress);
  const value = visible ? emailAddress : '';
  element.replaceChildren(value, ...(visible ? [accountCaret()] : []));
  element.title = visible ? `${value}: меню аккаунта` : '';
  element.classList.toggle('hidden', !visible);
}

export function setMessage(text, kind = '') {
  if (kind === 'success') {
    if (text) showToast(text);
    text = '';
    kind = '';
  }
  message.textContent = text;
  message.dataset.raw = text; // the text as set: the page may show it translated
  message.classList.remove('error', 'success', 'loading');
  if (kind) message.classList.add(kind);
  // An error can be dismissed; the cross has no text, so message.textContent stays the error itself.
  if (kind === 'error' && text) {
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'message-close';
    close.setAttribute('aria-label', 'Закрыть');
    close.title = 'Закрыть';
    close.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';
    close.addEventListener('click', () => { shared.dismissedError = text; setMessage(''); });
    message.append(close);
  }
}

export const messageText = () => message.dataset.raw ?? message.textContent;
export function clearConnectionNotice() {
  const text = messageText();
  if (text === 'Failed to fetch' || text.includes('Нет связи с локальным сервером')) setMessage('');
}
