// First: the page starts in this order.
import './today.js';
import { tr } from '../i18n.js';
import { updatePinnedNew } from '../mail-helpers.js';
import { switchAccount } from './accounts.js';
import { setMutedSenders } from './cards.js';
import { setCustomCategories } from './categories.js';
import { api, openConnect, updateStatus } from './connection.js';
import { loadCalendarSync, redrawCalendar, setHiddenEvents } from './event-actions.js';
import { capitalize, escapeText } from './event-row.js';
import { renderRefreshSettings, scheduleClock, showLastUpdated } from './header.js';
import { $ } from './language.js';
import { render, syncList } from './list.js';
import { loadSavedMessages } from './loading.js';
import { applyServerLists } from './moves.js';
import { setMessage, showToast } from './notices.js';
import { closeReplyPopover, forgetReplies, removedReplies, replyDrafts } from './replies.js';
import { shared } from './state.js';

// Per-account menu: open Gmail, re-grant access, copy the address, disconnect.
export const accountMenu = $('#account-menu');
export let accountMenuAnchor = null;
function closeAccountMenu() {
  accountMenu.classList.add('hidden');
  accountMenuAnchor?.setAttribute('aria-expanded', 'false');
  accountMenuAnchor = null;
}

export function openAccountMenu(account, anchor) {
  if (accountMenuAnchor === anchor) return closeAccountMenu();
  closeAccountMenu();
  accountMenuAnchor = anchor;
  anchor.setAttribute('aria-expanded', 'true');
  const email = account.email || shared.currentEmail;
  const gmailHome = `https://mail.google.com/mail/u/0/${email ? `?authuser=${encodeURIComponent(email)}` : ''}#inbox`;
  const icon = path => `<svg viewBox="0 0 24 24" aria-hidden="true">${path}</svg>`;
  accountMenu.setAttribute('aria-label', email || 'Аккаунт Gmail');
  const keyIcon = icon('<circle cx="8" cy="15" r="4"/><path d="m11 12 8-8M16 7l2 2M13.5 9.5l2 2"/>');
  accountMenu.innerHTML = `<a class="menu-item" role="menuitem" href="${escapeText(gmailHome)}" target="_blank" rel="noreferrer">${icon('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m4 7 8 6 8-6"/>')}<span>Открыть Gmail</span></a>
    ${account.method === 'password'
      ? `<button class="menu-item" type="button" role="menuitem" data-action="password">${keyIcon}<span>${account.needsReauth ? 'Войти заново' : 'Сменить пароль приложения'}</span></button>`
      : `<a class="menu-item" role="menuitem" href="/auth/start?${email ? `email=${encodeURIComponent(email)}` : 'account=new'}">${keyIcon}<span>${account.needsReauth ? 'Войти заново' : 'Обновить доступ Google'}</span></a>`}
    <button class="menu-item" type="button" role="menuitem" data-action="method">${icon('<path d="M4 8h13l-3-3M20 16H7l3 3"/>')}<span>Сменить способ подключения</span></button>
    <button class="menu-item" type="button" role="menuitemcheckbox" aria-checked="${notificationsEnabled(account.id)}" data-action="notify">${icon('<path d="M6 16V11a6 6 0 1 1 12 0v5l2 2H4l2-2Z"/><path d="M10 20a2 2 0 0 0 4 0"/>')}<span>${notificationsEnabled(account.id) ? 'Уведомления включены' : 'Включить уведомления'}</span></button>
    <button class="menu-item" type="button" role="menuitem" data-action="copy">${icon('<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>')}<span>Скопировать адрес</span></button>
    <hr><button class="menu-item is-danger" type="button" role="menuitem" data-action="disconnect">${icon('<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3"/><path d="M10 17 5 12l5-5M5 12h11"/>')}<span>Отключить аккаунт</span></button>`;
  accountMenu.dataset.accountId = account.id;
  accountMenu.classList.remove('hidden');
  const rect = anchor.getBoundingClientRect();
  const width = accountMenu.offsetWidth;
  accountMenu.style.left = `${Math.max(8, Math.min(rect.left, innerWidth - width - 8))}px`;
  accountMenu.style.top = `${rect.bottom + 6}px`;
}

accountMenu.addEventListener('click', async event => {
  const item = event.target.closest('.menu-item');
  if (!item) return;
  const id = accountMenu.dataset.accountId;
  const account = shared.accounts.find(entry => entry.id === id) || { id, email: shared.currentEmail };
  const anchor = accountMenuAnchor;
  closeAccountMenu();
  const action = item.dataset.action;
  if (action === 'copy') {
    try { await navigator.clipboard.writeText(account.email); showToast('Адрес скопирован.'); }
    catch { setMessage('Не удалось скопировать адрес. Попробуйте ещё раз.', 'error'); }
  } else if (action === 'notify') {
    await setAccountNotifications(account, !notificationsEnabled(account.id));
  } else if (action === 'password' || action === 'method') {
    openConnect({ method: action === 'password' ? 'password' : '', email: account.email || shared.currentEmail });
  } else if (action === 'disconnect') {
    await disconnectAccount(account, anchor);
  }
});
document.addEventListener('click', event => {
  if (accountMenuAnchor && !accountMenu.contains(event.target) && !accountMenuAnchor.contains(event.target)) closeAccountMenu();
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && accountMenuAnchor) {
    const anchor = accountMenuAnchor;
    closeAccountMenu();
    anchor.focus();
  }
});
addEventListener('resize', closeAccountMenu);
addEventListener('scroll', closeAccountMenu, { passive: true });
$('#current-email').addEventListener('click', event => {
  const account = shared.accounts.find(entry => entry.id === shared.currentAccountId) || { id: shared.currentAccountId, email: shared.currentEmail };
  openAccountMenu(account, event.currentTarget);
});

// The app's own dialog, not window.confirm(): its buttons are in the interface language too. Resolves to true only after
// «Отключить аккаунт»; «Отмена» has the focus, so Enter and Esc leave the account as it is.
function confirmDisconnect(text) {
  const dialog = document.createElement('dialog');
  dialog.className = 'dialog';
  dialog.setAttribute('role', 'alertdialog');
  dialog.setAttribute('aria-labelledby', 'disconnect-title');
  dialog.setAttribute('aria-describedby', 'disconnect-text');
  dialog.innerHTML = `<h2 id="disconnect-title">Отключить аккаунт</h2>
    <p id="disconnect-text"></p>
    <form method="dialog" class="dialog-actions"><button class="secondary" value="cancel" autofocus>Отмена</button><button class="is-danger" value="disconnect">Отключить аккаунт</button></form>`;
  dialog.querySelector('p').textContent = text;
  document.body.append(dialog);
  dialog.showModal();
  return new Promise(resolve => dialog.addEventListener('close', () => {
    dialog.remove();
    resolve(dialog.returnValue === 'disconnect');
  }, { once: true }));
}

let disconnecting = false; // from the question to the end of the request: one at a time
async function disconnectAccount(account, anchor) {
  if (disconnecting) return;
  disconnecting = true;
  const several = shared.accounts.length > 1;
  const name = account.email || 'этот аккаунт';
  // Without an address some translations start with «this account»: a capital letter there, but never in an address.
  const line = text => account.email ? tr(text) : capitalize(tr(text));
  try {
    if (!await confirmDisconnect(line(several
      ? `Отключить ${name} и удалить его локальные данные Mail Radar? Письма в Gmail не изменятся.`
      : `Отключить ${name}? Mail Radar перестанет проверять почту, письма в Gmail не изменятся.`))) {
      anchor?.focus({ preventScroll: true });
      return;
    }
    const result = await api('/api/disconnect', { method: 'POST', headers: { 'X-Mail-Account': account.id || shared.currentAccountId } });
    const gone = account.id || shared.currentAccountId;
    if (gone === shared.currentAccountId) {
      // Drafts still open on the page must not be saved again.
      replyDrafts.clear();
      removedReplies.clear();
      closeReplyPopover();
    }
    forgetReplies(owner => owner === gone);
    if (several && account.id !== shared.currentAccountId) {
      await updateStatus();
      showToast(line(`${name} отключён.`));
      return;
    }
    const next = result.accounts?.[0]?.id;
    if (several && next) return switchAccount(next);
    // The server keeps the letters of the last account, so they stay on the page too (without the forgotten replies).
    render();
    await updateStatus();
    await loadSavedMessages();
    setMessage('Локальное подключение Gmail удалено.');
  } catch (error) {
    setMessage(error.message, 'error');
  } finally {
    disconnecting = false;
  }
}

render();
scheduleClock();

export function applyMailData(data) {
  if (data.customCategories) setCustomCategories(data.customCategories, { rerender: false });
  if (data.mutedSenders) setMutedSenders(data.mutedSenders);
  const marksChanged = Boolean(data.hiddenEvents) && setHiddenEvents(data.hiddenEvents);
  const previousIds = shared.knownMessageIds;
  applyServerLists({ messages: data.messages || [], hiddenMessages: data.hiddenMessages || [], marketingMessages: data.marketingMessages || [], trashedMessages: data.trashedMessages || [] });
  shared.pinnedNewIds = updatePinnedNew(shared.pinnedNewIds, shared.allMessages, { reset: shared.resetPinnedNew, knownIds: previousIds });
  shared.resetPinnedNew = false;
  shared.newMessageIds = new Set(data.newMessageIds || []);
  shared.messagesLoaded = true;
  shared.loadFailure = '';
  showLastUpdated(data.lastRefreshAt);
  syncList();
  // Hidden in another window, or the titles were translated: the list of letters knows nothing of it.
  if (marksChanged) redrawCalendar();
  void loadCalendarSync();
}

// Notifications are macOS notifications sent by the server through «Mail Radar.app» (no browser, no page address).
// One switch for all accounts in «⋯», plus an opt-out per account in the account menu; both live in server settings.
let serverNotify = { enabled: false, disabled: [], available: false };
export function applyNotifySettings(settings) {
  if (typeof settings.notifyEnabled !== 'boolean') return;
  serverNotify = { enabled: settings.notifyEnabled, disabled: settings.notifyDisabledAccounts || [], available: Boolean(settings.notificationsAvailable) };
  renderNotificationToggle();
}
function notificationsEnabled(accountId = shared.currentAccountId) {
  return serverNotify.available && serverNotify.enabled && !serverNotify.disabled.includes(accountId);
}

async function saveNotifySettings(enabled, disabled) {
  renderRefreshSettings(await api('/api/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ notifyEnabled: enabled, notifyDisabledAccounts: disabled }) }));
}

async function setAccountNotifications(account, enabled) {
  try {
    if (enabled && !serverNotify.enabled) {
      // Turning one account on with the global switch off: the others stay off.
      await saveNotifySettings(true, shared.accounts.map(entry => entry.id).filter(id => id !== account.id));
      void api('/api/notifications/test', { method: 'POST' }).catch(() => {});
    } else {
      const disabled = new Set(serverNotify.disabled);
      if (enabled) disabled.delete(account.id); else disabled.add(account.id);
      await saveNotifySettings(serverNotify.enabled, [...disabled]);
    }
    showToast(enabled ? `Уведомления для ${account.email} включены.` : `Уведомления для ${account.email} выключены.`);
  } catch (error) { setMessage(error.message, 'error'); }
}

export function renderNotificationToggle() {
  const button = $('#toggle-notifications');
  const enabled = serverNotify.enabled && shared.accounts.some(account => !serverNotify.disabled.includes(account.id));
  button.disabled = !serverNotify.available;
  // A bell in the header showing the state: crossed out while notifications are off; the tooltip says what a click does.
  const label = !serverNotify.available ? 'Уведомления недоступны: нужно приложение Mail Radar для macOS. Чтобы установить его, дважды нажмите «Install Mail Radar» в папке Mail Radar' : enabled ? 'Выключить уведомления для всех аккаунтов' : 'Включить уведомления для всех аккаунтов';
  button.setAttribute('aria-pressed', String(enabled));
  button.setAttribute('aria-label', label);
  button.title = label;
}

// The global switch turns every account on or off at once.
$('#toggle-notifications').addEventListener('click', async () => {
  const enabled = serverNotify.enabled && shared.accounts.some(account => !serverNotify.disabled.includes(account.id));
  try {
    await saveNotifySettings(!enabled, []);
    if (enabled) return showToast('Уведомления выключены для всех аккаунтов.');
    showToast('Уведомления включены для всех аккаунтов. Пробное уведомление уже отправлено.');
    await api('/api/notifications/test', { method: 'POST' });
  } catch (error) { setMessage(error.message, 'error'); }
});
renderNotificationToggle();
