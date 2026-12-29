// First: the page starts in this order.
import {
  accountKey, createSlidingIndicator, narrowPage, reducedMotion, shared, skipAutoRefreshKey, storage
} from './state.js';
import { openAccountMenu, renderNotificationToggle } from './account-menu.js';
import { currentUnreadCount, setAccountCount } from './filters.js';
import { $ } from './language.js';
import { markEdges } from './list.js';
import { accountCaret } from './notices.js';

// The page reloads on switch so that no response of the previous account can leak into the new view.
export function switchAccount(id, { skipRefresh = true } = {}) {
  if (!id || id === shared.currentAccountId) return;
  storage.set('localStorage', accountKey, id);
  if (skipRefresh) storage.set('sessionStorage', skipAutoRefreshKey, '1');
  // Let the pill reach the new tab before the page reloads.
  const tabs = [...document.querySelectorAll('.account-tab')];
  const index = shared.accounts.findIndex(account => account.id === id);
  if (shared.accountIndicator && tabs[index] && !reducedMotion.matches) {
    tabs.forEach((tab, tabIndex) => tab.setAttribute('aria-selected', String(tabIndex === index)));
    shared.accountIndicator.move();
    setTimeout(() => location.reload(), 280);
  } else location.reload();
}

// The strip of accounts or a tab in it has changed its size: the pill and the faded edges follow.
const accountTabsSize = new ResizeObserver(() => {
  shared.accountIndicator?.move();
  markAccountEdges();
});
$('#account-tabs').addEventListener('scroll', markAccountEdges, { passive: true });
// Until the pill has reached its tab, it makes the row look longer than it is.
$('#account-tabs').addEventListener('transitionend', markAccountEdges);
// A counter is shown whole or not at all: one sliced by the edge of the row could be read as another number.
function markAccountEdges() {
  const row = $('#account-tabs');
  markEdges(row);
  // The outer pixels of the faded edge hide a digit, the inner ones do not.
  const fade = (parseFloat(getComputedStyle(row).getPropertyValue('--fade')) || 0) - 4;
  const left = row.scrollLeft + (row.classList.contains('has-more-left') ? fade : 0);
  const right = row.scrollLeft + row.clientWidth - (row.classList.contains('has-more-right') ? fade : 0);
  for (const count of row.querySelectorAll('.account-count')) {
    const start = count.parentElement.offsetLeft + count.offsetLeft;
    count.classList.toggle('is-cut', narrowPage.matches && (start < left || start + count.offsetWidth > right));
  }
}

export function renderAccounts() {
  const tabs = $('#account-tabs');
  const several = shared.accounts.length > 1;
  tabs.classList.toggle('hidden', !several);
  $('#current-email').classList.toggle('hidden', several || !shared.currentEmail);
  $('#account-add').classList.toggle('hidden', !shared.accounts.length);
  shared.accountIndicator ??= createSlidingIndicator(tabs, '.account-tab[aria-selected="true"]');
  tabs.replaceChildren(shared.accountIndicator.element, ...shared.accounts.map((account, index) => {
    const tab = document.createElement('button');
    tab.type = 'button';
    tab.className = 'account-tab';
    tab.setAttribute('role', 'tab');
    const selected = account.id === shared.currentAccountId;
    tab.setAttribute('aria-selected', String(selected));
    const [local, domain] = (account.email || `Аккаунт ${index + 1}`).split(/(?=@)/);
    const name = document.createElement('span');
    name.className = 'account-name';
    name.textContent = local;
    const domainElement = document.createElement('span');
    domainElement.className = 'account-domain';
    domainElement.textContent = domain || '';
    const count = document.createElement('span');
    count.className = 'account-count';
    count.dataset.accountId = account.id;
    tab.append(name, domainElement, count, accountCaret());
    setAccountCount(count, account.id === shared.currentAccountId ? currentUnreadCount() : account.newCount);
    tab.classList.toggle('needs-reauth', Boolean(account.needsReauth));
    if (account.needsReauth) tab.title = `${account.email}: доступ Google истёк, нужно войти заново`;
    if (selected) tab.setAttribute('aria-haspopup', 'menu');
    tab.title = account.email || 'Аккаунт Gmail';
    tab.addEventListener('click', () => (account.id === shared.currentAccountId ? openAccountMenu(account, tab) : switchAccount(account.id)));
    tab.addEventListener('contextmenu', event => { event.preventDefault(); openAccountMenu(account, tab); });
    return tab;
  }));
  shared.accountIndicator.move();
  accountTabsSize.disconnect();
  for (const element of [tabs, ...tabs.querySelectorAll('.account-tab')]) accountTabsSize.observe(element);
  renderNotificationToggle();
}

// Gmail links open in the account the message belongs to, not in the browser's default one.
export function gmailUrl(url) {
  const prefix = 'https://mail.google.com/mail/u/0/';
  if (!url || !shared.currentEmail || !url.startsWith(prefix) || url.includes('authuser=')) return url;
  return `${prefix}?authuser=${encodeURIComponent(shared.currentEmail)}${url.slice(prefix.length)}`;
}
