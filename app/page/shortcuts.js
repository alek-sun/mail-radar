// First: the page starts in this order.
import './appearance.js';
import { isUndoKey } from '../mail-helpers.js';
import { api } from './connection.js';
import { toggleCardDetails } from './details.js';
import { mailPeriodDays, periodLabel, renderRefreshSettings, showPeriod } from './header.js';
import { $ } from './language.js';
import { firstCardOnScreen, isIdleFocus, render, targetCard } from './list.js';
import { loadSavedMessages } from './loading.js';
import { archiveMail, findCard, restoreMails, trashMail } from './moves.js';
import { setMessage, showToast, undoNotice } from './notices.js';
import { getMailById } from './read-status.js';
import { modelMenu, moreMenu, refresh, refreshRun, stopRefresh } from './refresh.js';
import { cards, reducedMotion, shared } from './state.js';

// With a mouse or trackpad the shortcut hints live under the keyboard icon in the header and open on hover;
// on touch screens they stay a row above the tabs that can be closed.
const shortcutMenu = $('#shortcut-menu');
const hoverDevice = matchMedia('(hover: hover) and (pointer: fine)');
function placeShortcutBar() {
  const bar = $('#shortcut-bar');
  if (hoverDevice.matches) {
    shortcutMenu.append(bar);
    bar.classList.remove('hidden');
  } else {
    $('#category-tabs').before(bar);
    let visible = true;
    try { visible = localStorage.getItem(shortcutBarKey) !== '0'; } catch { }
    bar.classList.toggle('hidden', !visible);
  }
}
const shortcutBarKey = 'mailRadar.shortcutBar';
function setShortcutBarVisible(visible) {
  $('#shortcut-bar').classList.toggle('hidden', !visible);
  try { localStorage.setItem(shortcutBarKey, visible ? '1' : '0'); } catch { }
}
$('#shortcut-button').addEventListener('click', clickEvent => {
  clickEvent.stopPropagation();
  shortcutMenu.classList.toggle('is-open');
});
document.addEventListener('click', clickEvent => { if (!shortcutMenu.contains(clickEvent.target)) shortcutMenu.classList.remove('is-open'); });
shortcutMenu.addEventListener('mouseleave', () => shortcutMenu.classList.remove('is-open'));
$('#shortcut-close').addEventListener('click', () => setShortcutBarVisible(false));
hoverDevice.addEventListener('change', placeShortcutBar);
placeShortcutBar();

$('#mail-period').addEventListener('input', event => showPeriod(Number(event.target.value)));
// Saved on release, not on every step of the drag. A longer period needs a check, a shorter one only trims the list.
$('#mail-period').addEventListener('change', async event => {
  const days = Number(event.target.value);
  const previous = mailPeriodDays;
  if (days === previous) return;
  try {
    renderRefreshSettings(await api('/api/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mailPeriodDays: days })
    }));
    await loadSavedMessages();
    if (shared.mailRefreshActive || refreshRun) {
      // A running check uses the old period: stop it and start again with the new one.
      showToast(`Перезапускаю проверку за ${periodLabel(days)}.`);
      await stopRefresh();
      void refresh();
    } else if (days > previous && shared.gmailStatus?.modelReady !== false) {
      showToast(`Проверяю почту за ${periodLabel(days)}.`);
      void refresh();
    } else showToast(`Показываю письма за ${periodLabel(days)}.`);
  } catch (error) {
    setMessage(error.message, 'error');
    showPeriod(previous);
  }
});

const searchInput = $('#mail-search');
searchInput.addEventListener('input', () => {
  shared.searchQuery = searchInput.value;
  render();
});
searchInput.addEventListener('keydown', event => {
  if (event.key !== 'Escape') return;
  event.stopPropagation();
  if (searchInput.value) {
    searchInput.value = '';
    shared.searchQuery = '';
    render();
  } else searchInput.blur();
});

export function isTypingTarget(target) {
  return target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));
}

function focusCardAt(index) {
  const list = [...cards.querySelectorAll('.card[data-message-id]')];
  if (!list.length) return;
  const card = list[Math.max(0, Math.min(index, list.length - 1))];
  card.focus({ preventScroll: true });
  card.scrollIntoView({ block: 'nearest', behavior: reducedMotion.matches ? 'auto' : 'smooth' });
}

// Cmd+Backspace moves the focused mail to the Gmail Trash, as in Apple Mail; Cmd+] archives it (in «Архив» — returns it).
// event.code keeps ] working in the Russian layout; preventDefault stops the browser's own Cmd+] (forward).
document.addEventListener('keydown', event => {
  if (!event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
  const toTrash = event.key === 'Backspace';
  if (!toTrash && event.code !== 'BracketRight') return;
  if (event.defaultPrevented || isTypingTarget(event.target)) return;
  const current = targetCard();
  // A letter already on its way out (archived, trashed, returned) takes no second action.
  if (current?.classList.contains('is-out')) return;
  const button = current?.querySelector(toTrash ? '.mail-trash' : '.mail-action');
  const item = current && getMailById(current.dataset.messageId);
  if (!button || button.disabled || !item) return;
  event.preventDefault();
  button.disabled = true;
  // Trash, archive and restoring from the archive move the selection to the next letter at once (sendOff()).
  const restoring = !toTrash && (shared.activeCategory === 'archive' || shared.activeCategory === 'trash');
  const action = toTrash ? trashMail(item) : restoring ? restoreMails([item.id]) : archiveMail(item);
  void action.then(done => { if (!done || (restoring && findCard(item.id))) button.disabled = false; });
});

// Cmd+Z takes back the last action while its notice shows «Отменить». In fields and reply drafts the browser's own undo stays.
document.addEventListener('keydown', event => {
  if (event.defaultPrevented || event.repeat || !isUndoKey(event)) return;
  if (isTypingTarget(event.target) || event.target.closest?.('.reply-draft') || document.querySelector('dialog[open]')) return;
  if (undoNotice()) event.preventDefault();
});

// Клавиши определяются по event.code, поэтому работают и в русской раскладке.
document.addEventListener('keydown', event => {
  if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || isTypingTarget(event.target)) return;
  if (moreMenu.open || modelMenu.open) return;
  const list = [...cards.querySelectorAll('.card[data-message-id]')];
  const current = document.activeElement?.closest?.('.card[data-message-id]');
  const index = current ? list.indexOf(current) : -1;
  if (event.code === 'Slash' && !event.shiftKey) {
    event.preventDefault();
    searchInput.focus();
    searchInput.select();
  } else if (event.shiftKey) {
    return;
  } else if (event.code === 'ArrowDown' || event.code === 'ArrowUp') {
    // Arrows move between mails from a card or from the page itself; other controls keep their own arrow keys.
    if (!current && !isIdleFocus()) return;
    if (!list.length) return;
    event.preventDefault();
    if (!current) return focusCardAt(Math.max(0, list.indexOf(firstCardOnScreen())));
    focusCardAt(event.code === 'ArrowDown' ? index + 1 : Math.max(0, index - 1));
  } else if ((event.code === 'Enter' || event.code === 'NumpadEnter') && current && event.target === current) {
    event.preventDefault();
    toggleCardDetails(current);
  }
});
