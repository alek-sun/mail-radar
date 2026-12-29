// First: the page starts in this order.
import './refresh.js';
import { deleteCategory } from './categories.js';
import { api } from './connection.js';
import { $ } from './language.js';
import { moveTabIndicator, showTab, switchCategory } from './list.js';
import { setMessage } from './notices.js';
import { categoryTabs, narrowPage, reducedMotion } from './state.js';

categoryTabs.addEventListener('click', event => {
  const tab = event.target.closest('.category-tab');
  if (!tab || suppressTabClick) { suppressTabClick = false; return; }
  switchCategory(tab.dataset.category);
});

// Reordering: every tab except «Все» and «Архив» can be dragged with the mouse or moved with Alt+arrows.
export const isMovableTab = tab => tab?.classList.contains('category-tab') && !['all', 'archive', 'trash', 'marketing'].includes(tab.dataset.category);
const movableTabs = () => [...categoryTabs.querySelectorAll('.category-tab')].filter(isMovableTab);
let tabOrder = [];
let suppressTabClick = false;

export function applyTabOrder(order = tabOrder) {
  tabOrder = order;
  const archive = $('#category-tab-marketing');
  const tabs = movableTabs();
  const position = key => { const index = tabOrder.indexOf(key); return index < 0 ? tabOrder.length + tabs.findIndex(tab => tab.dataset.category === key) : index; };
  tabs.sort((a, b) => position(a.dataset.category) - position(b.dataset.category)).forEach(tab => categoryTabs.insertBefore(tab, archive));
  moveTabIndicator();
}

async function saveTabOrder() {
  tabOrder = movableTabs().map(tab => tab.dataset.category);
  try { await api('/api/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ categoryOrder: tabOrder }) }); }
  catch (error) { setMessage(error.message, 'error'); }
}

// Neighbours glide to their new places instead of jumping (FLIP).
function flipTabs(change, skip) {
  const tabs = movableTabs().filter(tab => tab !== skip);
  const before = new Map(tabs.map(tab => [tab, [tab.offsetLeft, tab.offsetTop]]));
  change();
  if (reducedMotion.matches) return;
  for (const tab of tabs) {
    const dx = before.get(tab)[0] - tab.offsetLeft;
    const dy = before.get(tab)[1] - tab.offsetTop;
    if (!dx && !dy) continue;
    tab.style.transition = 'none';
    tab.style.transform = `translate(${dx}px, ${dy}px)`;
    requestAnimationFrame(() => { tab.style.transition = ''; tab.style.transform = ''; });
  }
}

let tabDrag = null;
categoryTabs.addEventListener('pointerdown', event => {
  const tab = event.target.closest('.category-tab');
  if (event.pointerType !== 'mouse' || event.button !== 0 || !isMovableTab(tab)) return;
  tabDrag = { tab, pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, active: false };
});
document.addEventListener('pointermove', event => {
  if (!tabDrag || event.pointerId !== tabDrag.pointerId) return;
  const { tab } = tabDrag;
  tabDrag.x = event.clientX;
  tabDrag.y = event.clientY;
  if (!tabDrag.active) {
    if (Math.hypot(tabDrag.x - tabDrag.startX, tabDrag.y - tabDrag.startY) < 6) return;
    tabDrag.active = true;
    tabDrag.originLeft = tab.offsetLeft;
    tabDrag.originTop = tab.offsetTop;
    tabDrag.startScroll = categoryTabs.scrollLeft;
    tabDrag.rowWidth = categoryTabs.scrollWidth;
    tab.classList.add('is-dragging');
    categoryTabs.classList.add('is-reordering');
    if (narrowPage.matches) requestAnimationFrame(scrollTabsByDrag);
  }
  dragTab();
});
// The narrow row of tabs scrolls while a tab is held at its edge, so it can reach the tabs that are out of sight.
function scrollTabsByDrag() {
  if (!tabDrag?.active) return;
  const row = categoryTabs.getBoundingClientRect();
  const past = tabDrag.x < row.left + 36 ? tabDrag.x - row.left - 36 : tabDrag.x > row.right - 36 ? tabDrag.x - row.right + 36 : 0;
  if (past) {
    const before = categoryTabs.scrollLeft;
    categoryTabs.scrollLeft += Math.max(-10, Math.min(10, past / 4));
    if (categoryTabs.scrollLeft !== before) dragTab();
  }
  requestAnimationFrame(scrollTabsByDrag);
}
// Puts the held tab under the pointer and makes room for it among the others.
function dragTab() {
  const { tab, x, y } = tabDrag;
  const oneRow = narrowPage.matches;
  const dx = x - tabDrag.startX + categoryTabs.scrollLeft - tabDrag.startScroll;
  const dy = y - tabDrag.startY;
  // Tabs wrap into rows, so the target is the tab under the pointer; its half decides before or after. In one row the height does not matter.
  const target = [...movableTabs()].find(other => {
    if (other === tab) return false;
    const rect = other.getBoundingClientRect();
    return x >= rect.left && x <= rect.right && (oneRow || (y >= rect.top && y <= rect.bottom));
  });
  if (target) {
    const rect = target.getBoundingClientRect();
    const after = x > rect.left + rect.width / 2;
    const tabs = movableTabs();
    const alreadyThere = after ? tabs[tabs.indexOf(target) + 1] === tab : tabs[tabs.indexOf(target) - 1] === tab;
    if (!alreadyThere) flipTabs(() => (after ? target.after(tab) : target.before(tab)), tab);
  }
  // The row that scrolls would cut off a tab pulled out of it, and grow with one pulled past its end.
  const left = tabDrag.originLeft + dx;
  const offsetX = (oneRow ? Math.max(0, Math.min(tabDrag.rowWidth - tab.offsetWidth, left)) : left) - tab.offsetLeft;
  const offsetY = oneRow ? 0 : tabDrag.originTop + dy - tab.offsetTop;
  tab.style.transform = `translate(${offsetX}px, ${offsetY}px)`;
  if (tab.getAttribute('aria-selected') === 'true') moveTabIndicator(offsetX, offsetY);
}
const endTabDrag = event => {
  if (!tabDrag || (event && event.pointerId !== tabDrag.pointerId)) return;
  const { tab, active } = tabDrag;
  tabDrag = null;
  if (!active) return;
  suppressTabClick = true;
  setTimeout(() => { suppressTabClick = false; }, 0);
  tab.classList.remove('is-dragging');
  categoryTabs.classList.remove('is-reordering');
  tab.style.transform = '';
  moveTabIndicator();
  const order = movableTabs().map(item => item.dataset.category);
  if (order.join() !== tabOrder.join()) void saveTabOrder();
};
document.addEventListener('pointerup', endTabDrag);
document.addEventListener('pointercancel', endTabDrag);
categoryTabs.addEventListener('keydown', event => {
  const tab = event.target.closest('.category-tab');
  if (!tab) return;
  if (event.altKey && (event.key === 'ArrowLeft' || event.key === 'ArrowRight') && isMovableTab(tab)) {
    event.preventDefault();
    const movable = movableTabs();
    const neighbour = movable[movable.indexOf(tab) + (event.key === 'ArrowRight' ? 1 : -1)];
    if (!neighbour) return;
    flipTabs(() => (event.key === 'ArrowRight' ? neighbour.after(tab) : neighbour.before(tab)));
    moveTabIndicator();
    tab.focus();
    showTab(tab);
    return void saveTabOrder();
  }
  if ((event.key === 'Delete' || event.key === 'Backspace') && !event.metaKey && isMovableTab(tab)) {
    event.preventDefault();
    return void deleteCategory(tab.dataset.category);
  }
  const tabs = [...categoryTabs.querySelectorAll('.category-tab:not([hidden])')];
  const index = tabs.indexOf(tab);
  let nextIndex = index;
  if (event.key === 'ArrowRight') nextIndex = (index + 1) % tabs.length;
  else if (event.key === 'ArrowLeft') nextIndex = (index - 1 + tabs.length) % tabs.length;
  else if (event.key === 'Home') nextIndex = 0;
  else if (event.key === 'End') nextIndex = tabs.length - 1;
  else return;
  event.preventDefault();
  switchCategory(tabs[nextIndex].dataset.category);
  tabs[nextIndex].focus();
  showTab(tabs[nextIndex]); // focus() has stopped the scroll that switchCategory() started
});
