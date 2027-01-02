// First: the page starts in this order.
import { deleteCategory, hiddenCategories, renderCustomRule, setCustomCategories } from './categories.js';
import { tr } from '../i18n.js';
import { endingSoon, filterMail, groupByDay } from '../mail-helpers.js';
import { renderCalendar } from './calendar.js';
import { clearSearchMatches, renderMailCard, showSearchMatches } from './cards.js';
import { api, renderStartBlock } from './connection.js';
import {
  customCategoryFor, customIds, isCustomCategory, openSender, renderReplyFilter, renderSearchElsewhere,
  renderSenderFilter, renderUnsentFilter, senderMessages, setUnsentFilter, unsentFilter, unsentShown,
  updateDocumentTitle, updateListSummary, visibleMessages
} from './filters.js';
import { categoryLabels, categoryOf, renderRefreshSettings } from './header.js';
import { $ } from './language.js';
import {
  announceMove, apiWhenIdle, applyServerLists, collapseCard, collapsingCards, dropFailure, failedMoves, findCard,
  forgetFailedMove, forgetMoveNotice, hasAttachments, leavingIds, outQueue, releaseLeaving, renderSoon,
  reportFailedAction, reportFailedMoves, restoreMails, setLeaving
} from './moves.js';
import { setMessage, showToast } from './notices.js';
import { setOdometer } from './progress.js';
import { observeUnreadCards } from './read-status.js';
import { modelMenu, moreMenu } from './refresh.js';
import { prefetchVisible } from './replies.js';
import {
  allWithTaken, cards, categoryTabs, createSlidingIndicator, customPool, marketingLevelKey, marketingLevelOptions,
  marketingVisible, narrowPage, reducedMotion, shared
} from './state.js';
import { renderSkeletons } from './tab-icon.js';
import { isMovableTab } from './tabs.js';

let animateListSwitch = false;
// Last count per day group, so a re-rendered heading rolls from the old number.
const groupCounts = new Map();

export const moveTabIndicator = createSlidingIndicator(categoryTabs, '.category-tab[aria-selected="true"]').move;

// In a narrow window the tabs are one row that scrolls sideways: a faded edge says there are more of them.
// The accounts in the header do the same.
export function markEdges(row) {
  const { scrollLeft, clientWidth, scrollWidth } = row;
  row.classList.toggle('has-more-left', narrowPage.matches && scrollLeft > 4);
  row.classList.toggle('has-more-right', narrowPage.matches && scrollLeft + clientWidth < scrollWidth - 4);
}
const markTabEdges = () => markEdges(categoryTabs);
// The tab comes into view with a bit of its neighbour, clear of the faded edge.
export function showInRow(row, tab, { margin, behavior }) {
  if (!narrowPage.matches || !tab?.offsetWidth) return;
  const first = tab.offsetLeft - margin;
  const last = tab.offsetLeft + tab.offsetWidth + margin - row.clientWidth;
  const left = Math.max(0, Math.min(first, Math.max(last, row.scrollLeft)));
  if (Math.abs(left - row.scrollLeft) > 1) row.scrollTo({ left, behavior });
}
export const showTab = (tab, behavior = reducedMotion.matches ? 'auto' : 'smooth') => showInRow(categoryTabs, tab, { margin: 40, behavior });
const showOpenTab = behavior => showTab(categoryTabs.querySelector('.category-tab[aria-selected="true"]'), behavior);
let shownTab = 'all';
categoryTabs.addEventListener('scroll', markTabEdges, { passive: true });
new ResizeObserver(() => { showOpenTab('auto'); markTabEdges(); }).observe(categoryTabs);

export function switchCategory(category) {
  if (category === shared.activeCategory) return;
  shared.activeCategory = category;
  animateListSwitch = !reducedMotion.matches;
  render();
}

// The mail that hotkeys act on: the focused card, else the first card on screen.
export function firstCardOnScreen() {
  return [...cards.querySelectorAll('.card[data-message-id]:not(.is-out)')].find(card => {
    const rect = card.getBoundingClientRect();
    return rect.bottom > 0 && rect.top < window.innerHeight;
  }) || null;
}
export function targetCard() {
  return document.activeElement?.closest?.('.card[data-message-id]') || (isIdleFocus() ? firstCardOnScreen() : null);
}
// Nothing else holds the keyboard: no field, menu, popover or dialog. A just-clicked category tab counts as idle too.
export function isIdleFocus() {
  const active = document.activeElement;
  return (!active || active === document.body || active === document.documentElement || Boolean(active.closest?.('#category-tabs'))) && !moreMenu.open && !modelMenu.open && !shared.dayPopover && !document.querySelector('dialog[open]');
}
// Re-rendering rebuilds the cards: give focus back to the same mail, or pick the first one on screen.
function restoreCardFocus(focusedId, hadIdleFocus) {
  const card = (focusedId && findCard(focusedId)) || (hadIdleFocus && isIdleFocus() ? firstCardOnScreen() : null);
  if (card && document.activeElement !== card) card.focus({ preventScroll: true });
}

// The offers «Маркетинг» gathers above its day groups.
const soonOffers = visible => (shared.activeCategory === 'marketing' ? endingSoon(visible) : []);

// What the list shows: the visible letters in order, their read state and the tab counts. Answers from the server
// after a deletion often change nothing of it — then the list is not rebuilt (each rebuild made it twitch).
const mailKeys = list => list.map(mail => `${mail.id}:${mail.isRead ? 1 : 0}:${mail.category || ''}:${mail.canReply ? 1 : 0}:${mail.replied ? 1 : 0}:${mail.replyDismissed ? 1 : 0}:${mail.signInCode || ''}:${hasAttachments(mail.id) ? 1 : 0}`);
export function listSignature() {
  const visible = visibleMessages();
  return JSON.stringify([shared.activeCategory, shared.messagesLoaded, shared.searchQuery, shared.replyFilter, unsentFilter, openSender(), [...hiddenCategories], [...(shared.pinnedNewIds || [])], mailKeys(visible), soonOffers(visible).map(item => item.id)]);
}
// Everything else the counters (tabs, summary, title) are made of: a change here only updates them in place.
function countsSignature() {
  return JSON.stringify([mailKeys(shared.allMessages), mailKeys(shared.hiddenMessages), mailKeys(shared.marketingMessages), mailKeys(shared.trashedMessages)]);
}
let renderedCounts = '';
let syncTimer = 0;
// Server answers to archive and trash: gathered into one re-render a moment after the last, and only if something changed.
export function syncRender() {
  clearTimeout(syncTimer);
  syncTimer = setTimeout(syncList, 350);
}
// Re-render only when what the list shows has changed, and then without replaying transitions.
export function syncList() {
  renderStartBlock();
  renderUnsentFilter(); // neither signature knows about replies: one was sent, or has passed its 14 days
  if (listSignature() !== shared.renderedSignature) return quietRender();
  if (countsSignature() === renderedCounts) return;
  if (collapsingCards || outQueue.length) return renderSoon();
  renderedCounts = countsSignature();
  renderTabCounts();
  updateListSummary();
  renderSearchElsewhere();
}
// A rebuild that should look like nothing happened: the new cards come without transitions, so the focused card
// does not lose its highlight and fade it in again (that blinked after every batch).
export function quietRender() {
  if (collapsingCards || outQueue.length) return renderSoon();
  cards.classList.add('is-quiet');
  render();
  requestAnimationFrame(() => requestAnimationFrame(() => cards.classList.remove('is-quiet')));
}
export function renderTabCounts() {
  for (const tab of categoryTabs.querySelectorAll('.category-tab')) {
    const category = tab.dataset.category;
    const custom = isCustomCategory(category) ? customIds(category) : null;
    const count = category === 'trash' ? shared.trashedMessages.length
      : category === 'archive' ? shared.hiddenMessages.length
      : category === 'marketing' ? marketingVisible().length
      : category === 'all' ? allWithTaken().length
      : custom ? customPool().filter(item => custom.has(item.id)).length
      : shared.allMessages.filter(item => categoryOf(item) === category).length;
    setOdometer(tab.querySelector('.category-count'), count);
    tab.querySelector('.category-count')?.classList.toggle('is-zero', count === 0);
    // New (unread) letters: a small accent badge after the total, as on the account tab.
    if (category === 'archive' || category === 'trash') continue;
    const unread = (category === 'marketing' ? marketingVisible()
      : category === 'all' ? allWithTaken()
      : custom ? customPool().filter(item => custom.has(item.id))
      : shared.allMessages.filter(item => categoryOf(item) === category)).filter(item => item.isRead !== true && leavingIds.get(item.id) !== 'archive' && leavingIds.get(item.id) !== 'trash').length;
    let badge = tab.querySelector('.category-new');
    if (!badge) { badge = document.createElement('span'); badge.className = 'category-new'; tab.querySelector('.category-count')?.after(badge); }
    badge.textContent = unread ? String(unread) : '';
    badge.title = unread ? `Новых писем: ${unread}` : '';
  }
  markTabEdges();
}
export function render() {
  renderStartBlock();
  // First: a filter drops itself when the category has no letter for it, before the list is taken. The sender goes before
  // «Ждут ответа» and «Неотправленный ответ», which count within it.
  if (!openSender() || !senderMessages().length) shared.senderFilter = null;
  renderReplyFilter();
  if (unsentFilter && !filterMail(senderMessages(), { unsent: unsentShown() }).length) setUnsentFilter(false);
  renderUnsentFilter();
  renderSenderFilter();
  shared.renderedSignature = listSignature();
  renderedCounts = countsSignature();
  const focusedId = document.activeElement?.closest?.('.card[data-message-id]')?.dataset.messageId || '';
  const hadIdleFocus = Boolean(focusedId) || isIdleFocus();
  const showingTrash = shared.activeCategory === 'trash';
  const showingArchive = shared.activeCategory === 'archive' || showingTrash;
  const visible = visibleMessages();
  const listActions = $('#list-actions');
  for (const tab of categoryTabs.querySelectorAll('.category-tab')) {
    const category = tab.dataset.category;
    tab.setAttribute('aria-selected', String(category === shared.activeCategory));
    tab.tabIndex = category === shared.activeCategory ? 0 : -1;
  }
  renderTabCounts();
  renderCustomRule();
  moveTabIndicator();
  // Only when another tab opens: a row scrolled by hand stays where it is.
  if (shownTab !== shared.activeCategory) showOpenTab();
  shownTab = shared.activeCategory;
  const switching = animateListSwitch;
  animateListSwitch = false;
  let switchIndex = 0;
  renderCalendar();
  updateDocumentTitle();
  renderSearchElsewhere();
  clearSearchMatches();
  cards.replaceChildren();
  listActions.replaceChildren();
  cards.setAttribute('aria-busy', String(!shared.messagesLoaded));
  if (!shared.messagesLoaded) {
    cards.append(...renderSkeletons(3));
    return;
  }
  const searching = Boolean(shared.searchQuery.trim());
  updateListSummary();
  $('#list-toolbar').classList.toggle('is-marketing', shared.activeCategory === 'marketing');
  if (shared.activeCategory === 'marketing') listActions.append(...createMarketingControls(visible));
  // Not offered while only one sender's letters or unsent replies show.
  else if (!showingArchive && visible.length && !openSender() && !unsentFilter) listActions.append(createArchiveReadButton());
  if (isCustomCategory(shared.activeCategory) && customCategoryFor(shared.activeCategory)) listActions.append(createEditCategoryButton());
  if (isMovableTab(categoryTabs.querySelector(`.category-tab[data-category="${CSS.escape(shared.activeCategory)}"]`))) listActions.append(createDeleteCategoryButton());
  const sortingNow = ['rule', 'sorting'].includes(customCategoryFor(shared.activeCategory)?.status);
  if (!visible.length && sortingNow && !searching) {
    // The sorting banner already explains the empty list.
  } else if (!visible.length) {
    const empty = document.createElement('div');
    empty.className = 'empty';
    empty.textContent = searching ? `По запросу «${shared.searchQuery.trim()}» ничего не найдено.`
      : showingTrash ? 'Удалённых писем нет. Здесь 30 дней хранятся письма, удалённые в корзину Gmail из Mail Radar, — их можно вернуть.'
      : showingArchive ? 'В архиве писем пока нет.'
      : shared.activeCategory === 'marketing' ? (shared.marketingEnabled ? 'Предложений пока нет. Модель ищет их в рассылках при каждой проверке почты.' : 'Поиск предложений приостановлен. Нажмите «Возобновить поиск предложений», чтобы снова искать предложения.')
      : shared.activeCategory === 'all' ? 'Важных писем не найдено.' : `В категории «${categoryLabels[shared.activeCategory] || customCategoryFor(shared.activeCategory)?.name || ''}» пока нет ${isCustomCategory(shared.activeCategory) && customCategoryFor(shared.activeCategory)?.status !== 'ready' ? 'писем: модель ещё раскладывает их' : 'важных писем'}.`;
    cards.append(empty);
  } else {
    const animateNew = shared.knownMessageIds && !reducedMotion.matches;
    const pinned = showingArchive || shared.activeCategory === 'marketing' || !shared.pinnedNewIds ? [] : visible.filter(item => shared.pinnedNewIds.has(item.id));
    const soon = soonOffers(visible);
    const topIds = new Set([...pinned, ...soon].map(item => item.id));
    const groups = [
      ...(pinned.length ? [{ key: 'new', label: 'Новые', items: pinned }] : []),
      ...(soon.length ? [{ key: 'soon', label: 'Скоро закончатся', items: soon }] : []),
      ...groupByDay(visible.filter(item => !topIds.has(item.id)))
    ];
    for (const group of groups) {
      const heading = document.createElement('h3');
      heading.className = `day-group-title${group.key === 'new' ? ' is-new' : ''}`;
      heading.textContent = group.label;
      const count = document.createElement('span');
      setOdometer(count, group.items.length, { from: groupCounts.get(group.key) ?? group.items.length });
      groupCounts.set(group.key, group.items.length);
      heading.append(count);
      cards.append(heading);
      for (const item of group.items) {
        const card = renderMailCard(item, showingArchive);
        if (showingTrash) adaptTrashedCard(card);
        if (searching) showSearchMatches(card, item, shared.searchQuery);
        if (animateNew && !shared.knownMessageIds.has(item.id)) card.classList.add('is-entering');
        else if (switching && switchIndex < 12) {
          card.classList.add('is-switching');
          card.style.setProperty('--i', String(switchIndex++));
          card.addEventListener('animationend', () => card.classList.remove('is-switching'), { once: true });
        }
        cards.append(card);
      }
    }
  }
  shared.knownMessageIds = new Set([...shared.allMessages, ...shared.hiddenMessages, ...shared.trashedMessages].map(item => item.id));
  observeUnreadCards();
  restoreCardFocus(focusedId, hadIdleFocus);
  prefetchVisible();
}

// A card in «Удалённые»: the action brings it back out of the Gmail Trash (restoreMails() knows the tab); there is no
// deleting further from here.
function adaptTrashedCard(card) {
  card.classList.add('trashed-mail');
  card.querySelector('.mail-trash')?.remove();
  const action = card.querySelector('.mail-action');
  if (!action) return;
  action.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/></svg>';
  action.setAttribute('aria-label', 'Вернуть из корзины');
  action.title = 'Вернуть из корзины туда, где письмо было';
}

// «Удалить категорию» sits with the list actions of the open category (shown on hover in the minimal mode), away
// from the tabs: a cross in the tab's corner was hit by a slip while switching tabs.
function createDeleteCategoryButton() {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'bulk-archive-button is-danger category-delete';
  button.title = 'Удалить эту категорию (её можно вернуть кнопкой «Отменить»)';
  button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16"/><path d="M9 7V4.5h6V7"/><path d="M6.5 7l1 12.5h9l1-12.5"/></svg><span>Удалить категорию</span>';
  button.addEventListener('click', () => void deleteCategory(shared.activeCategory));
  return button;
}

// «Изменить правило» for a user's category: name, the description the model sorts by, and exact rules by subject and
// sender (letters that match a rule go to the category without the model). Saving sorts all mail again.
function createEditCategoryButton() {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'bulk-archive-button category-edit';
  button.title = 'Изменить название, описание и правила этой категории';
  button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16v4Z"/><path d="m13.5 6.5 4 4"/></svg><span>Изменить правило</span>';
  button.addEventListener('click', () => openCategoryEditor(shared.activeCategory));
  return button;
}
function openCategoryEditor(key) {
  const category = customCategoryFor(key);
  if (!category) return;
  document.querySelector('.category-editor')?.remove();
  const dialog = document.createElement('dialog');
  dialog.className = 'dialog category-editor';
  dialog.setAttribute('aria-labelledby', 'category-editor-title');
  dialog.innerHTML = `<form method="dialog" class="category-editor-form">
    <h2 id="category-editor-title">Правило категории</h2>
    <label>Название<input name="name" maxlength="24" required></label>
    <label>Описание для модели<textarea name="description" rows="3" maxlength="200" placeholder="${tr('Опишите, какие письма относятся к этой категории')}"></textarea><small>Модель использует это описание для писем, которые не подошли под правила ниже.</small></label>
    <fieldset><legend>Правила совпадения — без модели</legend>
      <label>Тема содержит<input name="subjectRules" placeholder="например: Заказ №, Invoice"></label>
      <label>Отправитель содержит<input name="senderRules" placeholder="например: @shop.example, Служба доставки"></label>
      <small>Перечислите слова или части адреса через запятую. Регистр не важен. Письмо попадёт в эту категорию, если его тема, имя или адрес отправителя содержит один из фрагментов, в том числе из «Маркетинга».</small>
    </fieldset>
    <p class="category-editor-error" role="alert" hidden></p>
    <div class="category-editor-actions"><button type="button" class="bulk-archive-button" value="cancel">Отмена</button><button type="submit" class="bulk-archive-button is-primary">Сохранить и разложить заново</button></div>
  </form>`;
  const form = dialog.querySelector('form');
  form.elements.name.value = category.name || '';
  form.elements.description.value = category.description || '';
  form.elements.subjectRules.value = (category.subjectRules || []).join(', ');
  form.elements.senderRules.value = (category.senderRules || []).join(', ');
  dialog.querySelector('[value="cancel"]').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => dialog.remove());
  // A click on the backdrop (outside the form) closes it too.
  dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const error = dialog.querySelector('.category-editor-error');
    const save = form.querySelector('[type="submit"]');
    save.disabled = true;
    error.hidden = true;
    try {
      const updated = await api(`/api/custom-categories/${encodeURIComponent(category.id)}/update`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: form.elements.name.value, description: form.elements.description.value, subjectRules: form.elements.subjectRules.value, senderRules: form.elements.senderRules.value }) });
      setCustomCategories(shared.customCategories.map(item => item.id === updated.id ? updated : item));
      dialog.close();
      showToast(`Правило «${updated.name}» сохранено: письма раскладываются заново.`);
    } catch (problem) {
      error.textContent = problem.message;
      error.hidden = false;
      save.disabled = false;
    }
  });
  document.body.append(dialog);
  dialog.showModal();
  form.elements.name.focus();
}

// «Показывать» slider and «Удалить все» for the «Маркетинг» tab.
function createMarketingControls(visible) {
  // Four discrete levels read better as a segmented switch than as a slider.
  const group = document.createElement('div');
  group.className = 'marketing-level';
  group.setAttribute('role', 'radiogroup');
  group.setAttribute('aria-label', 'Какие рассылки показывать');
  marketingLevelOptions.forEach((option, level) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'marketing-level-option';
    button.setAttribute('role', 'radio');
    button.setAttribute('aria-checked', String(level === shared.marketingLevel));
    button.textContent = option.label;
    button.title = option.hint;
    button.addEventListener('click', () => {
      if (level === shared.marketingLevel) return;
      shared.marketingLevel = level;
      try { localStorage.setItem(marketingLevelKey, String(shared.marketingLevel)); } catch { }
      render();
      $('.marketing-level-option[aria-checked="true"]')?.focus();
    });
    group.append(button);
  });
  const remove = document.createElement('button');
  remove.type = 'button';
  remove.className = 'bulk-archive-button is-danger';
  remove.disabled = !visible.length;
  remove.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16"/><path d="M9 7V4.5h6V7"/><path d="M6.5 7l1 12.5h9l1-12.5"/><path d="M10 11v5M14 11v5"/></svg><span>Удалить все</span>${visible.length ? `<span class="bulk-count">${visible.length}</span>` : ''}`;
  remove.title = 'Перенести в корзину Gmail все письма, которые сейчас видны в «Маркетинге»';
  // Exactly the letters on screen; one already on its way out stays with its own move.
  remove.addEventListener('click', () => trashAllMarketing(visible.filter(item => !['archive', 'trash'].includes(leavingIds.get(item.id))).map(item => item.id), remove));
  // Pausing skips the marketing stage of every check; the offers already picked stay in the list.
  const pause = document.createElement('button');
  pause.type = 'button';
  pause.className = `bulk-archive-button marketing-pause${shared.marketingEnabled ? '' : ' is-paused'}`;
  pause.setAttribute('aria-pressed', String(!shared.marketingEnabled));
  pause.innerHTML = shared.marketingEnabled
    ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6v12M15 6v12"/></svg><span>Приостановить поиск предложений</span>'
    : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m8 5 11 7-11 7Z"/></svg><span>Возобновить поиск предложений</span>';
  pause.title = shared.marketingEnabled ? 'Пропускать рассылки при проверке почты, чтобы ускорить её. Найденные предложения останутся.' : 'Снова отбирать выгодные предложения при каждой проверке почты';
  pause.addEventListener('click', async () => {
    pause.disabled = true;
    try {
      renderRefreshSettings(await api('/api/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ marketingEnabled: !shared.marketingEnabled }) }));
      showToast(shared.marketingEnabled ? 'Поиск предложений снова включён.' : 'Поиск предложений приостановлен. При проверке почты рассылки пропускаются.');
      render();
    } catch (error) {
      setMessage(error.message, 'error');
      pause.disabled = false;
    }
  });
  return [group, remove, pause];
}

export async function trashAllMarketing(ids, button = null) {
  if (!ids.length) return;
  if (button) button.disabled = true;
  const items = shared.marketingMessages.filter(item => ids.includes(item.id));
  const fail = (list, reason) => reportFailedMoves('trash', list.map(item => ({ item, home: 'marketing' })), reason);
  for (const { id } of items) { forgetFailedMove(id); forgetMoveNotice(id); }
  try {
    const result = await apiWhenIdle('/api/messages/trash-many', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ids }) });
    const trashed = result.trashed || [];
    shared.marketingMessages = shared.marketingMessages.filter(item => !trashed.includes(item.id));
    // Marked as gone, like a letter trashed by hand: the mark of an earlier return must not bring it back.
    for (const id of trashed) releaseLeaving(id, setLeaving(id, 'trash'));
    shared.mailEpoch++;
    applyServerLists(result);
    render();
    const gone = items.filter(item => trashed.includes(item.id));
    // The shared notice: after «Повторить» its «Отменить» still brings back the letters that had gone the first time.
    if (gone.length) announceMove('trash', gone.map(item => ({ item, target: 'marketing' })));
    if (result.failed) fail(items.filter(item => shared.marketingMessages.some(mail => mail.id === item.id)), '');
  } catch (error) {
    fail(items, error.message);
    if (button) button.disabled = false;
  }
}

function createArchiveReadButton() {
  const button = document.createElement('button');
  button.className = 'bulk-archive-button';
  button.type = 'button';
  button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16l1 4H3l1-4Z"/><path d="M5 9v10h14V9"/><path d="M9 13h6"/></svg><span>Архивировать прочитанные</span>';
  button.addEventListener('click', () => void archiveReadMessages());
  return button;
}

// Only what the list shows: with a search or «Ждут ответа» the other letters of the tab stay where they are.
async function archiveReadMessages(category = shared.activeCategory, ids = visibleMessages().map(item => item.id)) {
  if (failedMoves && !failedMoves.entries.length) dropFailure();
  const buttons = [...document.querySelectorAll('.bulk-archive-button')];
  buttons.forEach(button => { button.disabled = true; });
  try {
    const result = await apiWhenIdle('/api/messages/archive-read', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ category, ids })
    });
    const nextMessages = result.messages || shared.allMessages;
    const remainingIds = new Set(nextMessages.map(item => item.id));
    const movedIds = shared.allMessages.map(item => item.id).filter(id => !remainingIds.has(id));
    await Promise.all(movedIds.map(id => collapseCard(findCard(id))));
    applyServerLists(result);
    if (result.newMessageIds) shared.newMessageIds = new Set(result.newMessageIds);
    quietRender();
    if (result.archivedCount && movedIds.length) {
      showToast(`В архив Gmail перемещено прочитанных писем: ${result.archivedCount}.`, {
        actionLabel: 'Отменить',
        onAction: () => restoreMails(movedIds)
      });
    } else setMessage(result.archivedCount
      ? `В архив Mail Radar перемещено прочитанных писем: ${result.archivedCount}.`
      : 'Прочитанных писем в этой категории нет.', 'success');
  } catch (error) {
    reportFailedAction(`Не удалось архивировать прочитанные письма: ${error.message}`, () => void archiveReadMessages(category, ids));
  } finally {
    buttons.forEach(button => { button.disabled = false; });
  }
}
