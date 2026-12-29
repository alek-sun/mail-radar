// First: the page starts in this order.
import './details.js';
import { awaitsReply, filterMail, plural, searchElsewhere, senderOf } from '../mail-helpers.js';
import { accountMenuAnchor } from './account-menu.js';
import { mailTimeOpen } from './activity.js';
import { openedEventMenu } from './event-actions.js';
import { categoryLabels, categoryOf } from './header.js';
import { $ } from './language.js';
import { quietRender, switchCategory, syncRender } from './list.js';
import { archiveMails, findCard, leavingIds, restoringItems } from './moves.js';
import { owlDebug } from './owl-log.js';
import { setRollingText } from './progress.js';
import { replyInline, replyPopover, unsentReplies } from './replies.js';
import { isTypingTarget } from './shortcuts.js';
import { allWithTaken, categoryTabs, customPool, marketingVisible, shared } from './state.js';
import { setFaviconBadge } from './tab-icon.js';
import { todaySheet } from './today.js';

export const isCustomCategory = category => category.startsWith('custom:');
export const customCategoryFor = category => shared.customCategories.find(item => `custom:${item.id}` === category);
export const customIds = category => new Set(customCategoryFor(category)?.ids || []);

function categoryMessages(category = shared.activeCategory) {
  const custom = isCustomCategory(category) ? customIds(category) : null;
  const list = category === 'trash' ? shared.trashedMessages
    : category === 'archive' ? shared.hiddenMessages
    : category === 'marketing' ? marketingVisible()
    : category === 'all' ? allWithTaken()
    : custom ? customPool().filter(item => custom.has(item.id))
    : shared.allMessages.filter(item => categoryOf(item) === category);
  // Letters on their way out of this list are not drawn again (a tab switch before the batch folded showed them as
  // ordinary cards, and a second trash of the same letter followed).
  const away = item => {
    const kind = leavingIds.get(item.id);
    if (category === 'trash') return kind === 'restore';
    if (category === 'archive') return kind === 'trash' || (kind === 'restore' && restoringItems.get(item.id)?.target !== 'hidden');
    return kind === 'archive' || kind === 'trash';
  };
  return list.filter(item => !away(item)).sort((a, b) => String(b.date).localeCompare(String(a.date)));
}

// «Ждут ответа» above the list: only the letters that await a reply (`awaitsReply()`), within the open category.
// «Неотправленный ответ»: only the letters with a reply saved in this browser. One of the two switches is on at a time.
export let unsentFilter = false;
// Letters whose saved reply was emptied while this filter is on: they stay in the list until the reply box closes, or the
// card would go away under the hands of someone who clears the text to write it anew.
export const heldUnsent = new Set();
export const unsentShown = () => new Set([...unsentReplies(), ...[...heldUnsent].filter(id => replyInline.has(id) || replyPopover?.item.id === id)]);
const replyFilters = () => ({ replyOnly: shared.replyFilter, unsent: unsentFilter ? unsentShown() : null });
// The sender whose letters alone are shown: { name, category, id } (id — the letter it was opened from). It belongs to the
// tab it was opened in and goes away on a tab switch, or when the tab has no letter from them left.
export const openSender = () => (shared.senderFilter?.category === shared.activeCategory ? shared.senderFilter.name : '');
export const senderMessages = () => filterMail(categoryMessages(), { sender: openSender() });
export function visibleMessages() {
  return filterMail(categoryMessages(), { query: shared.searchQuery, sender: openSender(), ...replyFilters() });
}
export function renderReplyFilter() {
  const button = $('#reply-filter');
  const count = senderMessages().filter(awaitsReply).length;
  if (!count && shared.replyFilter) shared.replyFilter = false;
  button.classList.toggle('hidden', !count);
  button.setAttribute('aria-pressed', String(shared.replyFilter));
  button.querySelector('.reply-filter-count').textContent = count ? String(count) : '';
}
$('#reply-filter').addEventListener('click', () => {
  shared.replyFilter = !shared.replyFilter;
  if (shared.replyFilter) setUnsentFilter(false);
  quietRender();
});
export function setUnsentFilter(on) {
  unsentFilter = on;
  heldUnsent.clear();
}
export function renderUnsentFilter() {
  const button = $('#unsent-filter');
  const count = filterMail(senderMessages(), { unsent: unsentReplies() }).length;
  button.classList.toggle('hidden', !count && !unsentFilter);
  button.setAttribute('aria-pressed', String(unsentFilter));
  button.querySelector('.reply-filter-count').textContent = String(count);
}
// A reply was saved or removed: the count at once, the list (when this filter is on) a moment later.
export function syncUnsentFilter() {
  renderUnsentFilter();
  if (unsentFilter) syncRender();
}
$('#unsent-filter').addEventListener('click', () => {
  setUnsentFilter(!unsentFilter);
  if (unsentFilter) shared.replyFilter = false;
  quietRender();
});

export function showSender(item) {
  shared.senderFilter = { name: senderOf(item), category: shared.activeCategory, id: item.id };
  quietRender();
  // From far down the list the page goes back up to the chip, or it would stay out of sight above.
  const row = $('#sender-filter');
  const above = document.querySelector('main > header').getBoundingClientRect().bottom + 8 - row.getBoundingClientRect().top;
  if (above > 0 && !row.classList.contains('hidden')) window.scrollBy({ top: -above, behavior: 'instant' });
}
// The full list again, at the letter in focus or the one the filter was opened from.
function clearSender() {
  const id = document.activeElement?.closest?.('.card[data-message-id]')?.dataset.messageId || shared.senderFilter?.id;
  shared.senderFilter = null;
  quietRender();
  const card = id && findCard(id);
  if (!card || card.classList.contains('is-out')) return;
  card.focus({ preventScroll: true });
  card.scrollIntoView({ block: 'nearest', behavior: 'instant' });
}
// «От: <имя> ×» above the list, and «Архивировать эти» for the letters shown right now.
let senderLetters = [];
export function renderSenderFilter() {
  const row = $('#sender-filter');
  // The keyboard must not stay on a button that is going away: the list takes it over.
  if (!shared.senderFilter && row.contains(document.activeElement)) document.activeElement.blur();
  row.classList.toggle('hidden', !shared.senderFilter);
  senderLetters = shared.senderFilter ? visibleMessages() : [];
  if (!shared.senderFilter) return;
  const name = row.querySelector('.sender-chip-name');
  name.textContent = shared.senderFilter.name;
  name.title = shared.senderFilter.name;
  row.querySelector('.sender-chip-count').textContent = String(senderLetters.length);
  const archive = $('#archive-sender');
  archive.disabled = false;
  archive.classList.toggle('hidden', senderLetters.length < 2 || shared.activeCategory === 'archive' || shared.activeCategory === 'trash');
}
$('#sender-clear').addEventListener('click', clearSender);
$('#archive-sender').addEventListener('click', event => {
  // Exactly the letters on screen; one already on its way out stays with its own move.
  const items = senderLetters.filter(item => !['archive', 'trash'].includes(leavingIds.get(item.id)));
  if (!items.length) return;
  event.currentTarget.disabled = true;
  void archiveMails(items);
});
// Escape brings the full list back, unless it has something else to close or a field to leave. Those are looked at before
// their own handlers run (the capture phase of the window), while they are still open.
window.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || event.repeat || !openSender() || isTypingTarget(event.target)) return;
  if (shared.dayPopover || replyPopover || todaySheet || mailTimeOpen || accountMenuAnchor || openedEventMenu || document.querySelector('details.menu[open], dialog[open], .shortcut-menu.is-open')) return;
  if (!owlDebug.classList.contains('is-collapsed') && owlDebug.contains(event.target)) return;
  clearSender();
}, true);

// «Ещё найдено:» under the list: the other tabs where the query finds letters. These four share no letters, and «Все»
// holds every category, so categories get no button of their own: a letter would be counted twice.
const searchTabs = ['all', 'marketing', 'archive', 'trash'];
let shownElsewhere = '[]';
export function renderSearchElsewhere() {
  const tabs = shared.searchQuery.trim() && shared.messagesLoaded ? searchTabs.filter(key => key !== shared.activeCategory).map(key => ({ key, items: categoryMessages(key) })) : [];
  const found = tabs.length ? searchElsewhere(shared.searchQuery, senderMessages(), tabs, replyFilters()) : [];
  // Unchanged buttons stay: a rebuild would take the keyboard focus from them.
  const next = JSON.stringify(found);
  if (next === shownElsewhere) return;
  shownElsewhere = next;
  const row = $('#search-elsewhere');
  row.classList.toggle('hidden', !found.length);
  row.replaceChildren(row.firstElementChild, ...found.map(({ key, count }) => {
    const button = document.createElement('button');
    button.type = 'button';
    const name = document.createElement('span');
    name.textContent = categoryLabels[key];
    const number = document.createElement('span');
    number.className = 'search-elsewhere-count';
    number.textContent = String(count);
    button.append(name, ' ', number);
    button.addEventListener('click', () => openSearchElsewhere(key));
    return button;
  }));
}
// The row is below the list: the page goes back up to the tabs, and the keyboard continues from there.
function openSearchElsewhere(category) {
  const above = document.querySelector('main > header').getBoundingClientRect().bottom + 8 - categoryTabs.getBoundingClientRect().top;
  if (above > 0) window.scrollBy({ top: -above, behavior: 'instant' });
  $(`#category-tab-${category}`).focus({ preventScroll: true });
  switchCategory(category);
}

export function updateListSummary() {
  updateDocumentTitle();
  const summary = $('#list-summary');
  if (!summary) return;
  const visible = visibleMessages();
  const unread = visible.filter(item => item.isRead !== true).length;
  // The tabs of these three are an icon with a number: the line names the open list, while searching too.
  const name = ['marketing', 'archive', 'trash'].includes(shared.activeCategory) ? categoryLabels[shared.activeCategory] : '';
  const text = shared.searchQuery.trim() ? `Найдено ${visible.length} из ${categoryMessages().length}`
    : name ? `${visible.length} ${plural(visible.length, 'письмо', 'письма', 'писем')}`
    : unread ? `${unread} ${plural(unread, 'новое', 'новых', 'новых')}` : '';
  setRollingText(summary, name ? `${name} · ${text}` : text);
}

export function currentUnreadCount() {
  return shared.allMessages.filter(item => item.isRead !== true).length;
}

// Badge with the number of new mails on an account tab; the open account counts live, the others come from /api/status.
export function setAccountCount(element, count) {
  if (!element) return;
  element.textContent = count > 0 ? String(count) : '';
  element.title = count > 0 ? `Новых писем: ${count}` : '';
}

export function updateDocumentTitle() {
  const unread = currentUnreadCount();
  setAccountCount(document.querySelector(`.account-count[data-account-id="${CSS.escape(shared.currentAccountId || '')}"]`), unread);
  document.title = unread ? `(${unread}) Mail Radar` : 'Mail Radar';
  void setFaviconBadge(unread > 0);
}
