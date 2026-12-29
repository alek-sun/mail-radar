// First: the page starts in this order.
import './shortcuts.js';
import { languageInfo, tr } from '../i18n.js';
import { accountMenu, applyMailData } from './account-menu.js';
import { api, renderStartBlock, updateStatus } from './connection.js';
import { setAccountCount } from './filters.js';
import { loadRefreshSettings } from './header.js';
import { $, languageSwitchedKey } from './language.js';
import { moveTabIndicator, showInRow } from './list.js';
import { clearConnectionNotice, messageText, setMessage, showToast } from './notices.js';
import { mouseBubble, mouseBubbleAnchor, owlTrick, placeMouseBubble, placeOwlBubble } from './owl-bubble.js';
import { cellMode, cellStepper, owlPrefs, renderProgress, saveOwlPrefs } from './progress.js';
import { refresh, serverStopped } from './refresh.js';
import { jobCubes, jobRows, narrowPage, shared, skipAutoRefreshKey, storage } from './state.js';

export async function loadSavedMessages() {
  if (serverStopped) return;
  try {
    const epoch = shared.mailEpoch;
    const data = await api('/api/messages');
    if (epoch !== shared.mailEpoch) return;
    applyMailData(data);
    clearConnectionNotice();
  } catch (error) {
    if (shared.messagesLoaded) setMessage(error.message, 'error');
    else showLoadFailure(error);
  }
}

function showLoadFailure(error) {
  shared.loadFailure = error.message || String(error);
  renderStartBlock();
}

// The first load; «Повторить» and the minute poll run it again until the letters are loaded.
let pageLoad = null;
function loadPage() {
  pageLoad ??= initializePage().finally(() => { pageLoad = null; });
  return pageLoad;
}
let settingsLoaded = false;
async function initializePage() {
  if (!settingsLoaded) loadRefreshSettings().then(() => { settingsLoaded = true; }).catch(error => { if (!shared.loadFailure) setMessage(error.message, 'error'); });
  try {
    await updateStatus();
  } catch (error) {
    $('#gmail-state').textContent = 'Нет связи с локальным приложением';
    $('#refresh').disabled = true;
    showLoadFailure(error);
    return;
  }
  await loadSavedMessages();
  if (shared.loadFailure) return;
  const skipRefresh = storage.get('sessionStorage', skipAutoRefreshKey) === '1';
  storage.remove('sessionStorage', skipAutoRefreshKey);
  if (!$('#refresh').disabled && !skipRefresh) await refresh();
}

$('#start-retry').addEventListener('click', async event => {
  const button = event.currentTarget;
  button.disabled = true;
  await loadPage().catch(() => {});
  button.disabled = false;
  // A disabled button loses the focus: it comes back when the load has failed again.
  if (shared.loadFailure && document.activeElement === document.body) button.focus({ preventScroll: true });
});
loadPage();
setInterval(() => {
  if (shared.messagesLoaded) void loadSavedMessages();
  else if (!serverStopped) void loadPage();
}, 60_000);
// Other accounts' counters follow the server's own checks: every 15 s and right after a check ends.
export async function refreshAccountCounts() {
  if (serverStopped || shared.accounts.length < 2) return;
  try {
    const status = await api('/api/status');
    for (const account of status.accounts || []) {
      if (account.id !== shared.currentAccountId) setAccountCount(document.querySelector(`.account-count[data-account-id="${CSS.escape(account.id)}"]`), account.newCount);
    }
  } catch { }
}
setInterval(refreshAccountCounts, 15_000);

// The model at work (any call on the server, or one this page is waiting for): the header indicator comes alive.
export function renderModelBusy() {
  const busy = shared.modelBusyOnServer || shared.modelWorkHere > 0;
  $('#model-status')?.classList.toggle('is-thinking', busy);
  $('#model-status')?.classList.toggle('has-problem', Boolean(shared.modelProblem));
  // Hover over the model: what it is doing right now, one line per task (or why it cannot work).
  const lines = shared.modelTasksNow.length ? shared.modelTasksNow : busy ? [shared.modelWorkHere ? 'Пишет черновик ответа' : 'Проверяет почту'] : shared.modelProblem ? [shared.modelProblem] : [];
  const activity = $('#model-activity');
  if (activity && activity.textContent !== lines.map(tr).join('')) activity.replaceChildren(...lines.map(text => Object.assign(document.createElement('span'), { textContent: text })));
}
export async function withModelWork(promise) {
  shared.modelWorkHere++;
  renderModelBusy();
  try { return await promise; }
  finally { shared.modelWorkHere--; renderModelBusy(); }
}
// The model's current jobs by the owl, one quiet row each: a small pale bar (14 cubes of 4 px in «Моно», stepped like the
// main bar) and a line «Раскладываю «YouTrack» · 15 из 169». Jobs: preparing details and replies ahead (from
// /api/progress) and sorting each own category (from its decided/total). Not on the main bar, which is the mail check's.
function jobRow(key) {
  let entry = jobRows.get(key);
  if (entry) return entry;
  const row = document.createElement('span');
  row.className = 'model-job';
  row.dataset.job = key;
  row.innerHTML = '<i class="prefetch-mini" aria-hidden="true"><b></b></i><span class="progress-prefetch-text"></span>';
  const bar = row.querySelector('.prefetch-mini > b');
  const stepper = cellStepper((cells, pop) => {
    bar.style.width = `${Math.max(0, cells * 6 - 2)}px`;
    bar.classList.remove('is-popping');
    if (pop && cells) { void bar.offsetWidth; bar.classList.add('is-popping'); }
  });
  entry = { row, bar, stepper };
  jobRows.set(key, entry);
  return entry;
}
function modelJobs() {
  const jobs = [];
  const prefetch = shared.lastPrefetch;
  const total = prefetch?.total || 0;
  if (prefetch?.running && total > 0) {
    const text = prefetch.waiting
      ? `${prefetch.waitingFor === 'проверку почты' ? 'Пересказы и ответы ждут конца проверки' : prefetch.waitingFor === 'другой аккаунт' ? 'Сначала готовлю письма другого аккаунта' : 'Пересказы и ответы ждут своей очереди'} · ${prefetch.done} из ${total}`
      : `Готовлю пересказы и ответы · ${prefetch.done} из ${total}`;
    jobs.push({ key: 'prefetch', text, share: (prefetch.done + (prefetch.step || 0)) / total });
  }
  for (const category of shared.customCategories) {
    if (category.status === 'rule') jobs.push({ key: `custom:${category.id}`, text: `Придумываю правило для «${category.name}»`, share: 0 });
    else if (category.status === 'sorting') {
      const sortTotal = Math.max(category.total || 0, category.decided || 0);
      jobs.push({ key: `custom:${category.id}`, text: `Раскладываю письма в «${category.name}»${sortTotal ? ` · ${Math.min(category.decided, sortTotal)} из ${sortTotal}` : ''}`, share: sortTotal ? Math.min(category.decided, sortTotal) / sortTotal : 0 });
    }
  }
  return jobs;
}
export function renderModelJobs() {
  const panel = $('#progress');
  const host = $('#progress-prefetch');
  if (!panel || !host) return;
  // During a check the main bar speaks for the model.
  const jobs = shared.mailRefreshActive ? [] : modelJobs();
  panel.classList.toggle('is-prefetching', jobs.length > 0);
  for (const [key, entry] of jobRows) if (!jobs.some(job => job.key === key)) { entry.stepper.set(0); entry.row.remove(); jobRows.delete(key); }
  for (const job of jobs) {
    const entry = jobRow(job.key);
    if (entry.row.parentElement !== host) host.append(entry.row);
    entry.row.querySelector('.progress-prefetch-text').textContent = job.text;
    if (cellMode()) entry.stepper.to(Math.max(1, Math.round(job.share * jobCubes)), 1_200);
    else entry.bar.style.width = `${Math.max(3, Math.round(job.share * 100))}%`;
  }
}
function renderPrefetch(prefetch) {
  shared.lastPrefetch = prefetch || null;
  renderModelJobs();
}
// After a language switch: what happens now, and a word when the model has translated the cards.
let translationWatch = (() => { try { const code = sessionStorage.getItem(languageSwitchedKey); sessionStorage.removeItem(languageSwitchedKey); return code ? 'waiting' : ''; } catch { return ''; } })();
if (translationWatch) setTimeout(() => showToast(tr(`Язык: ${languageInfo().name}. Модель переводит уже готовые карточки писем во всех аккаунтах, это займёт несколько минут — ход виден у совы. Новые письма, реплики совы и «Этот день» сразу на новом языке.`), { actionLabel: 'Понятно', onAction: () => {}, ms: 15_000 }), 600);
function noticeTranslationDone() {
  if (!translationWatch) return;
  const translating = shared.modelTasksNow.some(task => /Переводит письма на язык интерфейса/.test(task));
  if (translating) translationWatch = 'running';
  else if (translationWatch === 'running') { translationWatch = ''; showToast('Карточки писем переведены.'); }
}
async function loadProgress() {
  try {
    const progress = await api('/api/progress');
    if (serverStopped) return location.reload();
    shared.modelBusyOnServer = Boolean(progress.modelBusy || progress.active);
    shared.modelTasksNow = Array.isArray(progress.modelTasks) ? progress.modelTasks : [];
    noticeTranslationDone();
    renderModelBusy();
    renderProgress(progress);
    renderPrefetch(progress.prefetch);
    const error = progress.phase === 'error' ? progress.error || progress.status : '';
    if (!error) shared.dismissedError = '';
    if (error && messageText() !== error && error !== shared.dismissedError) setMessage(error, 'error');
    // The server's own scheduled check went through: its earlier error goes away.
    else if (!error && shared.shownCheckError && messageText() === shared.shownCheckError) setMessage('');
    shared.shownCheckError = error;
    clearConnectionNotice();
  }
  catch { }
}

loadProgress();
setInterval(loadProgress, 1_500);

// The sticky header: its height keeps the sticky calendar below it, and a line under it shows once the page scrolls.
// In a narrow window it then folds into one row (`.is-compact`).
{
  const header = document.querySelector('main > header');
  // How much lower the folded header is. It folds once the page has scrolled that far, so no gap opens under it.
  let saved = 0;
  const measure = () => {
    const [height, onScreen] = [header.offsetHeight, header.getBoundingClientRect().height];
    header.classList.add('is-compact');
    saved = onScreen - header.getBoundingClientRect().height;
    header.style.setProperty('--header-saved', `${height - header.offsetHeight}px`);
    header.classList.remove('is-compact');
  };
  const markStuck = () => {
    header.classList.toggle('is-stuck', window.scrollY > 24);
    // An open menu hangs from its button, so the header does not change under it.
    if (header.querySelector('.menu[open]') || !accountMenu.classList.contains('hidden')) return;
    const compact = narrowPage.matches && window.scrollY > Math.max(24, saved);
    if (compact === header.classList.contains('is-compact')) return;
    header.classList.toggle('is-compact', compact);
    showInRow($('#account-tabs'), header.querySelector('.account-tab[aria-selected="true"]'), { margin: 18, behavior: 'auto' });
  };
  new ResizeObserver(() => {
    if (narrowPage.matches && !header.classList.contains('is-compact')) measure();
    document.querySelector('main').style.setProperty('--header-h', `${header.offsetHeight}px`);
    // Cards scrolled into view by the keyboard must not end up under it.
    document.documentElement.style.scrollPaddingTop = `${header.getBoundingClientRect().height + 8}px`;
  }).observe(header);
  addEventListener('scroll', markStuck, { passive: true });
  narrowPage.addEventListener('change', markStuck);
  header.addEventListener('toggle', markStuck, true); // a menu has closed
  if (narrowPage.matches) measure();
  markStuck();
}
// Safari does not hold the page still when something above it changes height: when the owl's strip opens for a check
// (or gets low again) out of sight, the letters on screen stay where they are.
if (!CSS.supports('overflow-anchor', 'auto')) {
  const toolbar = document.querySelector('.toolbar');
  let height = 0;
  new ResizeObserver(() => {
    const rect = toolbar.getBoundingClientRect();
    const change = rect.height - height;
    const hidden = rect.bottom - change <= document.querySelector('main > header').getBoundingClientRect().bottom;
    if (height && change && hidden && narrowPage.matches && window.scrollY > 0) window.scrollBy({ top: change, behavior: 'instant' });
    height = rect.height;
  }).observe(toolbar);
}
// The strip changes its height in a narrow window: a bubble on show moves with the owl or the mouse.
new ResizeObserver(() => {
  if (!narrowPage.matches) return;
  const scene = document.querySelector('.owl-scene');
  if (shared.owlBubble?.isConnected && scene?.offsetWidth) placeOwlBubble(shared.owlBubble, scene);
  if (!mouseBubble?.isConnected || placeMouseBubble(mouseBubble, mouseBubbleAnchor)) return;
  mouseBubble.clock?.stop();
  mouseBubble.remove();
}).observe($('#progress'));
for (const section of document.querySelectorAll('.menu-owl, .menu-dev')) section.addEventListener('click', event => {
  event.stopPropagation();
  const choice = event.target.closest('[data-owl-pref-key]');
  if (choice) {
    owlPrefs[choice.dataset.owlPrefKey] = choice.dataset.owlPrefValue;
    saveOwlPrefs();
    // A new colouring is shown off with the owl's trick and a hoot.
    if (choice.dataset.owlPrefKey === 'color') { shared.lastOwlPoke = Date.now(); owlTrick(); }
    return;
  }
  const button = event.target.closest('[data-owl-pref]');
  if (!button) return;
  owlPrefs[button.dataset.owlPref] = button.dataset.value === 'on';
  saveOwlPrefs();
  // Let the new layout settle, then re-measure the sliding indicators.
  requestAnimationFrame(() => { moveTabIndicator(); shared.accountIndicator?.move(); });
});
