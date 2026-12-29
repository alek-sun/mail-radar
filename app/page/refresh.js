// First: the page starts in this order.
import { render } from './list.js';
import { uiLocale } from '../i18n.js';
import { applyMailData } from './account-menu.js';
import { api, checkModel, updateStatus } from './connection.js';
import { escapeText } from './event-row.js';
import { markFrequency, renderRefreshSettings } from './header.js';
import { $ } from './language.js';
import { apiWhenIdle, withKnownReadStatus } from './moves.js';
import { messageText, setMessage, showToast } from './notices.js';
import { renderProgress } from './progress.js';
import { getVisibleMailIds } from './read-status.js';
import { isTypingTarget } from './shortcuts.js';
import { message, reducedMotion, refreshFrequencyOptions, shared, suppressAutoReadUntilExit } from './state.js';

// One check run at a time on the client; stopping and restarting awaits it.
export let refreshRun = null;
export function refresh(manual = false) {
  // Without the model the checklist says what is missing, and checkWaitingMail() starts the check once it is ready.
  if (serverStopped || shared.gmailStatus?.modelReady === false) return Promise.resolve();
  refreshRun ??= runRefresh(manual).finally(() => { refreshRun = null; });
  return refreshRun;
}

export async function stopRefresh() {
  await api('/api/refresh/cancel', { method: 'POST', signal: AbortSignal.timeout(60_000) });
  await refreshRun?.catch(() => {});
}

async function runRefresh(manual = false) {
  $('#refresh').disabled = true;
  try {
    await apiWhenIdle(manual ? '/api/refresh?manual=1' : '/api/refresh', { method: 'POST' });
    let progress;
    do {
      progress = await api('/api/progress');
      renderProgress(progress);
      if (progress.phase === 'error') throw new Error(progress.error || progress.status || 'Не удалось проверить почту. Попробуйте ещё раз.');
      if (progress.active) await new Promise(resolve => setTimeout(resolve, 750));
    } while (progress.active);
    const epoch = shared.mailEpoch;
    const data = await api('/api/messages');
    // Read across a mute or a hidden event: the page's own muted senders and hidden events are the newer ones.
    if (epoch !== shared.mailEpoch) { delete data.mutedSenders; delete data.hiddenEvents; }
    applyMailData({ ...data, lastRefreshAt: data.lastRefreshAt || new Date().toISOString() });
    // A check that went through clears an error left over from an earlier check (no network after sleep, etc.), not others.
    if (message.classList.contains('loading') || (shared.shownCheckError && messageText() === shared.shownCheckError)) setMessage('');
    shared.shownCheckError = '';
  } catch (error) {
    setMessage(error.message, 'error');
    shared.shownCheckError = error.message;
    void checkModel(); // the model may be what is missing: the checklist does not wait for its minute
  } finally {
    $('#refresh').disabled = shared.gmailStatus?.modelReady === false; // the model may have gone during the check
  }
}

$('#refresh').addEventListener('click', () => void refresh(true));

// Pull to refresh at the top of the page, like Apple Mail: touch drag on phones, two-finger scroll on trackpads.
// The gesture sets a target; a frame loop eases the page towards it, so discrete wheel steps still move smoothly.
const pullIndicator = $('#pull-indicator');
const pageRoot = document.documentElement;
const pullThreshold = 64;
const pullHold = 56;
let pullRaw = 0;
let pullTarget = 0;
let pullShown = 0;
let pullState = 'idle';
let pullFrame = 0;
// Rubber band: the further you pull, the tighter it gets.
const rubber = raw => 120 * (1 - Math.exp(-raw / 110));

function drawPull() {
  pullFrame = 0;
  const instant = reducedMotion.matches;
  pullShown = instant ? pullTarget : pullShown + (pullTarget - pullShown) * 0.3;
  if (Math.abs(pullTarget - pullShown) < 0.3) pullShown = pullTarget;
  pageRoot.classList.toggle('is-pulling', pullShown > 0.3);
  // The indicator opens right under the header, in the gap the page leaves when it moves down.
  pageRoot.style.setProperty('--pull-top', `${Math.max(0, document.querySelector('main > header').getBoundingClientRect().bottom)}px`);
  pageRoot.style.setProperty('--pull', `${pullShown}px`);
  const progress = pullState === 'pulling' ? Math.min(1, pullShown / pullThreshold) : pullState === 'idle' ? Math.min(1, pullShown / pullThreshold) : 1;
  pullIndicator.style.setProperty('--progress', progress.toFixed(3));
  if (pullShown !== pullTarget) pullFrame = requestAnimationFrame(drawPull);
}
function setPullTarget(value) {
  pullTarget = value;
  if (!pullFrame) pullFrame = requestAnimationFrame(drawPull);
}
function setPullState(state, label) {
  pullState = state;
  pullIndicator.classList.toggle('is-loading', state === 'loading');
  pullIndicator.classList.toggle('is-done', state === 'done');
  if (state !== 'pulling') pullIndicator.classList.remove('is-ready');
  if (label) $('#pull-label').textContent = label;
}
function showPull(raw) {
  if (pullState !== 'idle' && pullState !== 'pulling') return;
  pullRaw = Math.max(0, raw);
  const distance = rubber(pullRaw);
  const ready = distance >= pullThreshold;
  if (pullState === 'idle') setPullState('pulling');
  if (ready !== pullIndicator.classList.contains('is-ready')) {
    pullIndicator.classList.toggle('is-ready', ready);
    $('#pull-label').textContent = ready ? 'Отпустите, чтобы проверить' : 'Потяните, чтобы проверить почту';
  }
  setPullTarget(distance);
}
async function releasePull() {
  if (pullState !== 'pulling') return;
  const ready = rubber(pullRaw) >= pullThreshold && !$('#refresh').disabled;
  pullRaw = 0;
  if (!ready) { setPullState('idle'); setPullTarget(0); return; }
  setPullState('loading', 'Проверяю почту…');
  setPullTarget(pullHold);
  let label = 'Готово';
  try {
    await refresh(true);
    const progress = await api('/api/progress').catch(() => null);
    if (progress?.phase === 'complete') label = progress.newMailTotal ? `Новых писем: ${progress.newMailTotal}` : 'Новых писем нет';
    else if (progress?.phase === 'cancelled') label = 'Проверка остановлена';
  } catch { label = 'Не удалось проверить'; }
  setPullState('done', label);
  await new Promise(resolve => setTimeout(resolve, 900));
  setPullState('idle');
  setPullTarget(0);
}
// Scrolling away while a check pulled from the top runs: the gap closes, so nothing shows above the content.
addEventListener('scroll', () => { if (window.scrollY > 0 && pullState !== 'pulling' && pullTarget) setPullTarget(0); }, { passive: true });
const pullBlocked = () => (pullState !== 'idle' && pullState !== 'pulling') || window.scrollY > 0 || Boolean(document.querySelector('dialog[open]')) || isTypingTarget(document.activeElement);
let touchStartY = null;
let touchStartX = 0;
addEventListener('touchstart', event => {
  touchStartY = !pullBlocked() && event.touches.length === 1 ? event.touches[0].clientY : null;
  touchStartX = event.touches[0].clientX;
}, { passive: true });
addEventListener('touchmove', event => {
  if (touchStartY === null) return;
  const dy = event.touches[0].clientY - touchStartY;
  // A sideways swipe scrolls the row of tabs (or moves a slider): it is not a pull.
  if (pullState !== 'pulling' && Math.abs(event.touches[0].clientX - touchStartX) > Math.abs(dy)) { touchStartY = null; return; }
  if (dy <= 0 || window.scrollY > 0) return;
  event.preventDefault();
  showPull(dy);
}, { passive: false });
addEventListener('touchend', () => { if (touchStartY !== null) void releasePull(); touchStartY = null; });
let wheelTimer = 0;
addEventListener('wheel', event => {
  if (event.deltaY >= 0 || event.ctrlKey || pullBlocked()) {
    if (pullState === 'pulling' && event.deltaY > 0) { pullRaw = 0; setPullState('idle'); setPullTarget(0); }
    return;
  }
  showPull(pullRaw + Math.min(-event.deltaY, 60));
  clearTimeout(wheelTimer);
  // The trackpad gesture has no release event: a short pause in scrolling counts as letting go.
  wheelTimer = setTimeout(() => void releasePull(), 160);
}, { passive: true });
$('#progress-stop').addEventListener('click', async () => {
  const button = $('#progress-stop');
  button.disabled = true;
  try { await stopRefresh(); }
  catch (error) { setMessage(error.message, 'error'); }
  finally { button.disabled = false; }
});
// Model picker: lists chat models installed in Ollama; the choice applies to new analysis right away.
export const modelMenu = $('#model-menu');
const formatSize = bytes => bytes ? `${(bytes / 1024 ** 3).toLocaleString(uiLocale(), { maximumFractionDigits: 1 })} ГБ` : '';
async function renderModelList() {
  const list = $('#model-list');
  list.innerHTML = '<p class="model-note">Загружаю список моделей…</p>';
  let data;
  try { data = await api('/api/models'); }
  catch (error) { list.innerHTML = `<p class="model-note">${escapeText(error.message)}</p>`; return; }
  shared.currentModelName = data.current;
  const items = data.models.map(model => `<button class="menu-item model-item" type="button" role="menuitemradio" aria-checked="${model.name === data.current}" data-model="${escapeText(model.name)}"><span class="model-item-name">${escapeText(model.name)}</span><span class="model-item-meta">${escapeText([model.parameterSize, formatSize(model.size)].filter(Boolean).join(' · '))}</span></button>`).join('');
  list.innerHTML = `${items || '<p class="model-note">В Ollama нет моделей. Скачайте модель кнопкой на странице.</p>'}
    <p class="model-note">Новая модель разберёт новые письма; уже разобранные не меняются.</p><hr>
    <a class="menu-item" href="https://ollama.com/library/${escapeText(encodeURIComponent(data.current).replace('%3A', ':'))}" target="_blank" rel="noreferrer">Открыть ${escapeText(data.current)} на ollama.com</a>`;
}
modelMenu.addEventListener('toggle', () => { if (modelMenu.open) void renderModelList(); });
$('#model-list').addEventListener('click', async event => {
  const item = event.target.closest('[data-model]');
  if (event.target.closest('.menu-item')) modelMenu.open = false;
  if (!item || item.dataset.model === shared.currentModelName) return;
  try {
    await api('/api/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ modelName: item.dataset.model }) });
    shared.currentModelName = item.dataset.model;
    await updateStatus();
    showToast(`Модель: ${item.dataset.model}. Новые письма разберёт она.`);
  } catch (error) {
    setMessage(error.message, 'error');
  }
});
document.addEventListener('click', event => {
  if (modelMenu.open && !modelMenu.contains(event.target)) modelMenu.open = false;
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && modelMenu.open) {
    modelMenu.open = false;
    modelMenu.querySelector('summary').focus();
  }
});

export const moreMenu = $('#more-menu');
moreMenu.addEventListener('click', event => {
  if (event.target.closest('.menu-item')) moreMenu.open = false;
});
document.addEventListener('click', event => {
  if (moreMenu.open && !moreMenu.contains(event.target)) moreMenu.open = false;
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && moreMenu.open) {
    moreMenu.open = false;
    moreMenu.querySelector('summary').focus();
  }
});
// After shutdown the polls stay quiet so the shutdown message stays visible.
export let serverStopped = false;
const powerMenu = $('#power-menu');
document.addEventListener('click', event => {
  if (powerMenu.open && !powerMenu.contains(event.target)) powerMenu.open = false;
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && powerMenu.open) {
    powerMenu.open = false;
    powerMenu.querySelector('summary').focus();
  }
});
$('#restart-server').addEventListener('click', async () => {
  const button = $('#power-button');
  powerMenu.open = false;
  button.classList.add('is-busy');
  try {
    await api('/api/restart', { method: 'POST' });
    setMessage('Перезапускаю сервер…', 'loading');
    await new Promise(resolve => setTimeout(resolve, 900));
    for (let attempt = 0; attempt < 20; attempt++) {
      try {
        await api('/api/status');
        location.reload();
        return;
      } catch {
        await new Promise(resolve => setTimeout(resolve, 500));
      }
    }
    throw new Error('Сервер не ответил после перезапуска. Обновите страницу через несколько секунд.');
  } catch (error) {
    setMessage(error.message, 'error');
  } finally {
    button.classList.remove('is-busy');
  }
});
$('#shutdown-server').addEventListener('click', async () => {
  powerMenu.open = false;
  try {
    await api('/api/shutdown', { method: 'POST' });
    serverStopped = true;
    setMessage('Сервер выключен. ', 'error');
    const start = document.createElement('a');
    start.href = 'mailradar://start';
    start.textContent = 'Включить сервер';
    start.title = 'Запускает приложение Mail Radar для macOS; страница обновится сама';
    message.append(start);
  } catch (error) {
    setMessage(error.message, 'error');
  }
});
// «Вернуть из архива и пометить непрочитанными» rewrites the whole list, so it cannot run inside a mail check; it waits for the check to end instead.
function deferClearCache() {
  if (!shared.clearCachePending) showToast('Верну письма из архива и помечу сохранённые непрочитанными, как только закончится проверка почты.');
  shared.clearCachePending = true;
  $('#clear-new-cache').disabled = true;
}

// No confirmation: this changes Gmail itself, so it starts only after the undo toast has expired.
let clearCacheTimer = 0;
$('#clear-new-cache').addEventListener('click', () => {
  if (clearCacheTimer || shared.clearCachePending) return;
  $('#clear-new-cache').disabled = true;
  showToast('Возвращаю письма из архива и помечаю сохранённые непрочитанными в Gmail.', { actionLabel: 'Отменить', onAction: () => {
    clearTimeout(clearCacheTimer);
    clearCacheTimer = 0;
    $('#clear-new-cache').disabled = !shared.gmailModifyEnabled;
    showToast('Отменено: письма не вернутся из архива и не станут непрочитанными.');
  } });
  clearCacheTimer = setTimeout(() => {
    clearCacheTimer = 0;
    if (shared.mailRefreshActive) deferClearCache();
    else void clearCache();
  }, 6_000);
});

export async function clearCache() {
  shared.clearCachePending = false;
  const visibleIdsBeforeReset = getVisibleMailIds();
  const button = $('#clear-new-cache');
  button.disabled = true;
  try {
    let result;
    try {
      result = await api('/api/new-marks/mark-all', { method: 'POST' });
    } catch (error) {
      if (error.status !== 409) throw error;
      // A check started a moment ago, or a short operation is running: wait instead of failing.
      if (shared.mailRefreshActive) deferClearCache();
      else setTimeout(() => { if (shared.mailRefreshActive) deferClearCache(); else void clearCache(); }, 1_500);
      return;
    }
    const data = await api('/api/messages');
    shared.newMessageIds = new Set(result.newMessageIds || data.newMessageIds || []);
    const resetUnreadIds = new Set(result.newMessageIds || []);
    const [nextMessages, nextHidden] = [data.messages, data.hiddenMessages].map(withKnownReadStatus);
    shared.allMessages = nextMessages.map(item => resetUnreadIds.has(item.id) ? { ...item, isRead: false } : item);
    shared.hiddenMessages = nextHidden.map(item => resetUnreadIds.has(item.id) ? { ...item, isRead: false } : item);
    suppressAutoReadUntilExit.clear();
    for (const id of visibleIdsBeforeReset) if (resetUnreadIds.has(id)) suppressAutoReadUntilExit.add(id);
    render();
    setMessage(result.restored ? `Из архива возвращено писем: ${result.restored}. Все ${result.marked} сохранённых писем помечены непрочитанными.` : result.marked ? `Все ${result.marked} сохранённых писем помечены непрочитанными.` : 'Сохранённых писем для отметки нет.', 'success');
  } catch (error) {
    setMessage(error.message, 'error');
  } finally {
    button.disabled = shared.clearCachePending || !shared.gmailModifyEnabled;
  }
}
let frequencySaving = false;
refreshFrequencyOptions.addEventListener('click', async event => {
  const option = event.target.closest('[data-interval-minutes]');
  if (!option || frequencySaving) return;
  const intervalMinutes = Number(option.dataset.intervalMinutes);
  if (intervalMinutes === shared.refreshIntervalMinutes) return;
  const previousMinutes = shared.refreshIntervalMinutes;
  // Optimistic: the pill moves at once and moves back if saving fails.
  markFrequency(intervalMinutes);
  frequencySaving = true;
  try {
    const settings = await api('/api/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ intervalMinutes })
    });
    renderRefreshSettings(settings);
  } catch (error) {
    markFrequency(previousMinutes);
    setMessage(error.message, 'error');
  } finally {
    frequencySaving = false;
  }
});
