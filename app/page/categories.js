// First: the page starts in this order.
import './tab-icon.js';
import { tr, uiLocale } from '../i18n.js';
import { api } from './connection.js';
import { customCategoryFor, isCustomCategory } from './filters.js';
import { categoryLabels, iconSvg, messageCategories, renderRefreshSettings } from './header.js';
import { $ } from './language.js';
import { render, switchCategory, syncList } from './list.js';
import { renderModelJobs } from './loading.js';
import { setMessage, showToast } from './notices.js';
import { setRollingText } from './progress.js';
import { categoryTabs, shared } from './state.js';
import { applyTabOrder } from './tabs.js';

// User categories: tabs before the archive, a quiet rule line with delete, polling while the model works.
export function setCustomCategories(list, { rerender = true } = {}) {
  shared.customCategories = list;
  const archiveTab = $('#category-tab-marketing');
  const existing = new Map([...categoryTabs.querySelectorAll('.custom-tab')].map(tab => [tab.dataset.category, tab]));
  for (const category of shared.customCategories) {
    const key = `custom:${category.id}`;
    let tab = existing.get(key);
    if (!tab) {
      tab = document.createElement('button');
      tab.type = 'button';
      tab.className = 'category-tab custom-tab';
      tab.dataset.category = key;
      tab.setAttribute('role', 'tab');
      tab.setAttribute('aria-controls', 'cards');
      tab.innerHTML = '<span class="custom-tab-icon"></span><span class="custom-tab-name"></span><span class="category-count">0</span>';
      categoryTabs.insertBefore(tab, archiveTab);
    }
    existing.delete(key);
    tab.querySelector('.custom-tab-name').textContent = category.name;
    // Until the model has picked an icon the tab shows the plain mail one.
    const iconName = category.icon || 'mail';
    const iconSlot = tab.querySelector('.custom-tab-icon');
    if (iconSlot.dataset.icon !== iconName) { iconSlot.dataset.icon = iconName; iconSlot.innerHTML = iconSvg(iconName); }
    tab.classList.toggle('is-sorting', category.status === 'rule' || category.status === 'sorting');
    tab.title = category.status === 'error' ? `Не удалось: ${category.error}` : categoryRuleText(category) || 'Модель придумывает правило…';
  }
  for (const tab of existing.values()) tab.remove();
  applyTabOrder();
  if (isCustomCategory(shared.activeCategory) && !customCategoryFor(shared.activeCategory)) shared.activeCategory = 'all';
  scheduleCustomPoll();
  renderModelJobs();
  if (rerender) render();
}

// 24 square pixels; the newest filled one blinks. Before the rule exists the amount of work is unknown.
function renderPixelBar(category) {
  const bar = $('#pixel-bar');
  if (bar.childElementCount !== 24) bar.replaceChildren(...Array.from({ length: 24 }, () => document.createElement('i')));
  const known = category.status === 'sorting' && category.total > 0;
  const filled = known ? Math.round(24 * Math.min(1, category.decided / category.total)) : 0;
  bar.classList.toggle('is-unknown', !known);
  [...bar.children].forEach((pixel, index) => {
    pixel.classList.toggle('is-on', index < filled);
    pixel.classList.toggle('is-head', known && index === filled - 1 && filled < 24);
  });
  setRollingText($('#sorting-count'), known ? `${Math.min(category.decided, category.total)} из ${category.total}` : '');
}

// The rule in words: exact rules first, then the description the model goes by.
function categoryRuleText(category) {
  const parts = [];
  if (category.subjectRules?.length) parts.push(tr(`тема содержит: ${category.subjectRules.join(', ')}`));
  if (category.senderRules?.length) parts.push(tr(`отправитель содержит: ${category.senderRules.join(', ')}`));
  if (category.description) parts.push(tr(`описание для модели: ${category.description}`));
  const text = parts.join(' · ');
  return text ? text[0].toLocaleUpperCase(uiLocale()) + text.slice(1) : '';
}
// While the model works, a banner sits where the sorted mail appears; afterwards a quiet rule line stays.
export function renderCustomRule() {
  const category = isCustomCategory(shared.activeCategory) ? customCategoryFor(shared.activeCategory) : null;
  const working = category?.status === 'rule' || category?.status === 'sorting';
  $('#sorting-banner').classList.toggle('hidden', !working);
  $('#custom-rule').classList.toggle('hidden', !category || working);
  if (!category) return;
  if (working) {
    renderPixelBar(category);
    $('#sorting-title').textContent = category.status === 'rule' ? 'Модель придумывает правило' : 'Модель раскладывает письма';
    $('#sorting-rule').textContent = category.description ? `Описание для модели: ${category.description}` : `По слову «${category.keyword}»`;
    return;
  }
  $('#custom-rule-text').textContent = category.status === 'error' ? `Не удалось создать правило: ${category.error}` : categoryRuleText(category);
}

let customPollTimer = 0;
function scheduleCustomPoll() {
  clearTimeout(customPollTimer);
  if (!shared.customCategories.some(category => category.status === 'rule' || category.status === 'sorting')) return;
  customPollTimer = setTimeout(async () => {
    try {
      const data = await api('/api/custom-categories');
      if (JSON.stringify(data.customCategories) !== JSON.stringify(shared.customCategories)) setCustomCategories(data.customCategories);
      else scheduleCustomPoll();
    } catch { scheduleCustomPoll(); }
  }, 2_500);
}

function toggleCustomForm(open = $('#custom-form').classList.contains('hidden')) {
  $('#custom-form').classList.toggle('hidden', !open);
  $('#category-add').setAttribute('aria-expanded', String(open));
  if (open) { $('#custom-keyword').value = ''; $('#custom-keyword').focus(); }
}
$('#category-add').addEventListener('click', () => toggleCustomForm());
$('#custom-cancel').addEventListener('click', () => toggleCustomForm(false));
$('#custom-keyword').addEventListener('keydown', event => { if (event.key === 'Escape') { event.stopPropagation(); toggleCustomForm(false); } });
$('#custom-form').addEventListener('submit', async event => {
  event.preventDefault();
  const keyword = $('#custom-keyword').value.trim();
  if (!keyword) return;
  const submit = event.currentTarget.querySelector('button[type=submit]');
  submit.disabled = true;
  try {
    const category = await api('/api/custom-categories', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ keyword }) });
    toggleCustomForm(false);
    setCustomCategories([...shared.customCategories, category], { rerender: false });
    switchCategory(`custom:${category.id}`);
    showToast('Модель придумывает правило и раскладывает письма.');
  } catch (error) {
    setMessage(error.message, 'error');
  } finally {
    submit.disabled = false;
  }
});
// Built-in categories are only hidden: the model still assigns them, the mail stays in «Все».
// The server has hidden the removed tabs in the markup already; the settings bring the same list.
export let hiddenCategories = new Set(messageCategories.filter(category => $(`#category-tab-${category}`).hidden));
// A new install: the row that offers three basic tabs (the server drops it when all three are added).
export function applyHiddenCategories(list) {
  hiddenCategories = new Set(list);
  for (const category of messageCategories) $(`#category-tab-${category}`).hidden = hiddenCategories.has(category);
  if (hiddenCategories.has(shared.activeCategory)) shared.activeCategory = 'all';
  renderRestoreChips();
  renderCategorySuggest();
  syncList();
}

// The row under the tabs waits for a connected Gmail: before that there is nothing to sort.
const suggestChips = [...document.querySelectorAll('.suggest-chip')];
export function renderCategorySuggest() {
  for (const chip of suggestChips) chip.hidden = !hiddenCategories.has(chip.dataset.suggest);
  $('#category-suggest').classList.toggle('hidden', !shared.suggestCategories || !shared.gmailStatus?.connected || suggestChips.every(chip => chip.hidden));
}
for (const chip of suggestChips) chip.addEventListener('click', async event => {
  const key = chip.dataset.suggest;
  // The pressed button is gone: the keyboard goes on from the next one, or from the new tab after the last.
  if (await addCategory(key) && !event.detail) (suggestChips.find(item => !item.hidden) || $(`#category-tab-${key}`)).focus();
});
$('#suggest-close').addEventListener('click', async event => {
  if (await saveCategorySettings(() => ({ suggestCategories: false })) && !event.detail) $('#category-add').focus();
});

function renderRestoreChips() {
  const box = $('#custom-restore');
  box.replaceChildren();
  if (!hiddenCategories.size) return;
  const label = document.createElement('span');
  label.textContent = 'Готовые категории:';
  box.append(label, ...[...hiddenCategories].map(category => {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'restore-chip';
    chip.textContent = `+ ${tr(categoryLabels[category])}`;
    chip.title = 'Добавить вкладку';
    chip.addEventListener('click', () => addCategory(category));
    return chip;
  }));
}

// One after another, each from the list the previous one left: two quick presses must not undo each other.
let categorySaving = Promise.resolve();
function saveCategorySettings(change, toast) {
  categorySaving = categorySaving.then(async () => {
    try {
      renderRefreshSettings(await api('/api/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(change()) }));
      if (toast) showToast(toast);
      return true;
    } catch (error) {
      setMessage(error.message, 'error');
      return false;
    }
  });
  return categorySaving;
}
const showCategoryTab = (key, toast) => saveCategorySettings(() => ({ hiddenCategories: [...hiddenCategories].filter(item => item !== key) }), toast);
const addCategory = key => showCategoryTab(key, `Категория «${categoryLabels[key]}» добавлена.`);

// No confirmation: the toast offers «Отменить» instead.
export async function deleteCategory(key) {
  const wasActive = shared.activeCategory === key;
  const reopen = () => { if (wasActive) switchCategory(key); };
  if (messageCategories.includes(key)) {
    const label = categoryLabels[key];
    const ok = await saveCategorySettings(() => ({ hiddenCategories: [...hiddenCategories, key] }));
    if (ok) showToast(`Категория «${label}» удалена.`, { actionLabel: 'Отменить', onAction: async () => {
      if (await showCategoryTab(key)) reopen();
    } });
    return;
  }
  const category = customCategoryFor(key);
  if (!category) return;
  try {
    await api(`/api/custom-categories/${encodeURIComponent(category.id)}/delete`, { method: 'POST' });
    if (wasActive) shared.activeCategory = 'all';
    setCustomCategories(shared.customCategories.filter(item => item.id !== category.id));
    showToast(`Категория «${category.name}» удалена.`, { actionLabel: 'Отменить', onAction: async () => {
      try {
        const restored = await api(`/api/custom-categories/${encodeURIComponent(category.id)}/restore`, { method: 'POST' });
        setCustomCategories([...shared.customCategories, restored]);
        reopen();
      } catch (error) { setMessage(error.message, 'error'); }
    } });
  } catch (error) {
    setMessage(error.message, 'error');
  }
}
