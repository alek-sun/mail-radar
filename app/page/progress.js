// First: the page starts in this order.
import './notices.js';
import { owlSpeciesByKey } from '../owl-species.js';
import { sentences, tr } from '../i18n.js';
import { formatNextRefresh } from '../mail-helpers.js';
import { escapeText } from './event-row.js';
import { formatDate, formatRelativeDate, loadRefreshSettings } from './header.js';
import { $ } from './language.js';
import { loadSavedMessages, refreshAccountCounts } from './loading.js';
import { renderOwlLog } from './owl-log.js';
import { owlGrumble, owlLineQueue, prefetchOwlLine, prepareOwlMailFacts, showOwlFact } from './owl-talk.js';
import { clearCache } from './refresh.js';
import { reducedMotion, shared } from './state.js';

// Progress numbers in a bold monospace face: readable, and the digits keep their width while counting.
function setPixelNumber(element, value) {
  const text = String(value);
  if (element.textContent !== text) element.textContent = text;
}

// The owl's soft «ху, ху-хуу» (sounds/owl-hoot.m4a, CC0; source and processing in sounds/CREDITS.txt).
// It plays when a check ends and on a click on the owl.
// Browsers play sound only after the page has had a click or key press; until then it stays silent.
let owlHootAudio = null;
// Completion time of the last check the owl has hooted for; null until the first progress answer (no hoot on page load).
let lastHootedCheck = null;
// Bump when sounds/owl-hoot.m4a changes: old copies may sit in the browser cache (the file used to be cached for a week).
const owlHootVersion = 4;
const owlHoot = () => (owlHootAudio ??= Object.assign(new Audio(`/sounds/owl-hoot.m4a?v=${owlHootVersion}`), { volume: 0.7, preload: 'auto' }));
// «⋯ → Сова»: hoot and squeak on or off, their volume, and the owl scene or a plain bar; kept in localStorage.
const owlPrefsKey = 'mailRadar.owl';
export const owlPrefs = { hoot: true, squeak: true, props: true, volume: 70, scene: true, debug: false, color: 'brown' };
try { Object.assign(owlPrefs, JSON.parse(localStorage.getItem(owlPrefsKey) || '{}')); } catch { }
// The «night» colouring became the eagle-owl.
if (owlPrefs.color === 'night' || !owlSpeciesByKey[owlPrefs.color]) owlPrefs.color = owlPrefs.color === 'night' ? 'eagle' : 'brown';
export function applyOwlPrefs() {
  if (owlPrefs.scene) delete document.documentElement.dataset.owl; else document.documentElement.dataset.owl = 'off';
  // Colouring and shape of the owl.
  if (owlPrefs.color && owlPrefs.color !== 'brown') document.documentElement.dataset.owlColor = owlPrefs.color; else delete document.documentElement.dataset.owlColor;
  const species = document.querySelector('#owl-species');
  const info = owlSpeciesByKey[owlPrefs.color] || owlSpeciesByKey.brown;
  if (species) species.innerHTML = `<a class="owl-species-link" data-species="${info.key}" href="https://ru.wikipedia.org/wiki/${encodeURIComponent(info.article)}" target="_blank" rel="noopener">${escapeText(info.name)}</a>, <i>${escapeText(info.latin)}</i>`;
  for (const button of document.querySelectorAll('[data-owl-pref-key]')) button.setAttribute('aria-pressed', String(owlPrefs[button.dataset.owlPrefKey] === button.dataset.owlPrefValue));
  for (const button of document.querySelectorAll('[data-owl-pref]')) button.setAttribute('aria-pressed', String((owlPrefs[button.dataset.owlPref] ? 'on' : 'off') === button.dataset.value));
  const volume = document.querySelector('#owl-volume');
  if (volume) volume.value = String(owlPrefs.volume);
  if (owlHootAudio) owlHootAudio.volume = owlPrefs.volume / 100;
  document.querySelector('.owl-debug')?.toggleAttribute('hidden', !owlPrefs.debug);
}
export function saveOwlPrefs() {
  try { localStorage.setItem(owlPrefsKey, JSON.stringify(owlPrefs)); } catch { }
  applyOwlPrefs();
  if (!shared.mailRefreshActive && !progressHideTimer) showIdleOwl();
  renderOwlLog();
}
// The owl hoots when a check brought new letters and when she is clicked (and as the volume preview); her lines are silent.
export function playOwlHoot() {
  // «Классический» and the plain bar have no owl; the hoot can be switched off.
  if (document.documentElement.dataset.style !== 'mono' || !owlPrefs.scene || !owlPrefs.hoot) return;
  try {
    const audio = owlHoot();
    audio.volume = owlPrefs.volume / 100;
    audio.currentTime = 0;
    void audio.play().catch(() => {});
  } catch { }
}
// The first click or key press lets the page make sound later on its own; load the hoot then, so the end of a check can play it.
for (const type of ['pointerdown', 'keydown']) document.addEventListener(type, () => { try { owlHoot().load(); } catch { } }, { once: true, capture: true });

let owlLensTimer = 0;
function playOwlLens(name) {
  const scene = document.querySelector('.owl-scene');
  if (!scene || reducedMotion.matches) return;
  scene.classList.remove('is-drawing', 'is-stowing');
  void scene.getBoundingClientRect();
  scene.classList.add(name);
  clearTimeout(owlLensTimer);
  owlLensTimer = setTimeout(() => scene.classList.remove(name), 750);
}
// The fill follows the mouse; once she has stopped at the cheese (100%), the last cells under the cheese fill in.
let fillEndTimer = 0;
// Bars in «Моно» grow by whole cubes, one at a time, each new cube popping in (no smooth sliding). A stepper moves
// the shown count towards the target, spreading the steps over about the time a smooth transition took.
export function cellStepper(draw) {
  let shown = 0;
  let target = 0;
  let timer = 0;
  return {
    to(cells, durationMs = 1_500) {
      target = Math.max(0, cells);
      clearInterval(timer);
      const distance = Math.abs(target - shown);
      if (!distance) return;
      timer = setInterval(() => {
        shown += Math.sign(target - shown);
        draw(shown, true);
        if (shown === target) clearInterval(timer);
      }, Math.max(12, Math.min(160, durationMs / distance)));
    },
    set(cells) { clearInterval(timer); shown = target = Math.max(0, cells); draw(shown, false); },
    get shown() { return shown; }
  };
}
const progressCellPx = 7; // a 5 px cube and a 2 px gap
let progressFillEnd = false;
const progressCells = cellStepper((cells, pop) => {
  const fill = $('#progress-bar-fill');
  const bar = fill?.parentElement;
  if (!fill || !bar) return;
  fill.style.width = `${Math.max(0, cells * progressCellPx - 2)}px`;
  // The mouse rides the front cube, but stops with her nose at the cheese.
  $('#progress-marker').style.left = `${Math.min(cells * progressCellPx, bar.clientWidth - 44)}px`;
  // The popping cube sits at the fill's right edge: with no cells it would show as a lone filled cube at the start.
  fill.classList.remove('is-popping');
  if (pop && cells) { void fill.offsetWidth; fill.classList.add('is-popping'); }
});
export const cellMode = () => document.documentElement.dataset.style === 'mono' && document.documentElement.dataset.owl !== 'off';
function setProgressCells(percent, { reset = false } = {}) {
  const bar = $('#progress-bar-fill')?.parentElement;
  if (!bar) return;
  const width = bar.clientWidth;
  const cellsAt = px => Math.floor((px + 2) / progressCellPx);
  const mouseStop = cellsAt(Math.min(width * percent / 100, width - 44));
  if (reset || percent < 100) { clearTimeout(fillEndTimer); progressFillEnd = false; }
  if (reset) return progressCells.set(cellsAt(width * percent / 100));
  // Done: once the mouse is at the cheese, the last cubes under the cheese and the hole fill in — planned once
  // (the progress poll comes every 1.5 s and must not keep putting it off).
  if (percent >= 100) {
    if (progressFillEnd) return;
    progressFillEnd = true;
    progressCells.to(mouseStop);
    fillEndTimer = setTimeout(() => progressCells.to(cellsAt(width), 400), 1_600);
    return;
  }
  progressCells.to(mouseStop);
}
function setProgressFill(percent, width) {
  const bar = $('#progress-bar-fill');
  if (percent >= 100 && width !== '100%') {
    if (bar.dataset.full) return;
    bar.dataset.full = '1';
    bar.style.width = width;
    clearTimeout(fillEndTimer);
    fillEndTimer = setTimeout(() => { bar.style.transition = 'width .4s linear, opacity var(--dur) steps(2)'; bar.style.width = '100%'; }, 1_500);
    return;
  }
  clearTimeout(fillEndTimer);
  delete bar.dataset.full;
  bar.style.transition = '';
  bar.style.width = width;
}
export let lastProgress = null;
export function renderProgress(progress) {
  lastProgress = progress;
  const wasActive = shared.mailRefreshActive;
  shared.mailRefreshActive = Boolean(progress?.active);
  // The owl takes the magnifier out from behind her back at the start and puts it away at the end (not after an error).
  if (shared.mailRefreshActive !== wasActive && !(progress?.error || progress?.phase === 'error')) playOwlLens(shared.mailRefreshActive ? 'is-drawing' : 'is-stowing');
  if (shared.mailRefreshActive && !wasActive) {
    prefetchOwlLine('busy'); prefetchOwlLine('done');
    // A new check, a new cheese: it drops by the hole from just under the percent/stop plaque and bounces twice.
    // Measured on the next frame, when the panel is laid out for the check, then started.
    const cheese = $('#progress .cheese');
    if (cheese && !reducedMotion.matches) {
      cheese.classList.remove('is-dropping');
      requestAnimationFrame(() => {
        const stop = $('#progress-stop')?.getBoundingClientRect();
        const spot = cheese.getBoundingClientRect();
        if (stop?.height && spot.height) cheese.style.setProperty('--drop', `${Math.max(20, Math.round(spot.top - stop.bottom - 4))}px`);
        cheese.classList.add('is-dropping');
        cheese.addEventListener('animationend', event => { if (event.animationName === 'cheese-drop') cheese.classList.remove('is-dropping'); }, { once: true });
      });
    }
  }
  if (!shared.mailRefreshActive && wasActive) {
    // Проверка закончилась (в том числе фоновая по расписанию): подтянуть письма и время следующей.
    // Прочитанные письма уходят из секции «Новые» в свои дни только сейчас.
    shared.resetPinnedNew = true;
    if (shared.clearCachePending) void loadSavedMessages().then(clearCache);
    else void loadSavedMessages();
    loadRefreshSettings().catch(() => {});
    void refreshAccountCounts();
  }
  $('#refresh').classList.toggle('is-busy', Boolean(progress?.active));
  const panel = $('#progress');
  const finished = !shared.mailRefreshActive && wasActive && (progress?.phase === 'complete' || progress?.phase === 'cancelled');
  const failed = progress?.phase === 'error';
  // A finished check that brought new letters ends with a hoot (not when a check starts). A quick check can start and end
  // between two polls, so the trigger is a new completion time from the server, not the active→done change seen here.
  // The hoot waits 1.5 s: that is when the mouse reaches the cheese.
  if (lastHootedCheck === null) lastHootedCheck = progress?.lastUpdated || 0;
  else if (progress?.phase === 'complete' && progress.lastUpdated && progress.lastUpdated !== lastHootedCheck) {
    lastHootedCheck = progress.lastUpdated;
    if (progress.newMailTotal > 0) setTimeout(playOwlHoot, 1_500);
    setTimeout(() => { showOwlFact(owlLineQueue.done.shift() || owlGrumble('escaped')); prefetchOwlLine('asleep'); }, 1_700);
    setTimeout(prepareOwlMailFacts, 4_000);
  }
  if (shared.mailRefreshActive || finished || failed) {
    clearTimeout(progressHideTimer);
    panel.classList.remove('hidden', 'is-leaving', 'is-idle');
  } else {
    // Idle or a finished check seen on page load: the owl dozes on the strip, or the strip hides.
    if (!progressHideTimer) showIdleOwl();
    return;
  }
  panel.classList.toggle('is-active', shared.mailRefreshActive);
  // The mouse that went home into her hole stays out of sight until the next check starts.
  const mouse = panel.querySelector('.owlet');
  if (shared.mailRefreshActive) mouse?.classList.remove('is-gone');
  panel.classList.toggle('is-error', failed);
  panel.classList.toggle('is-cancelled', progress?.phase === 'cancelled');
  const note = progress.truncated ? `За период больше ${progress.maxMessages} писем, обработаны самые новые.` : '';
  // Only the owl's own words, without a final full stop.
  $('#progress-phase-text').textContent = (failed ? (progress.error || progress.status || 'Не получилось проверить почту')
    : shared.mailRefreshActive ? sentences(progress.status || 'Проверяю почту…', note)
    : progress.phase === 'cancelled' ? 'Проверка остановлена' : note ? `${tr('Почта проверена')}. ${tr(note)}` : 'Почта проверена').replace(/(?<!\.)\.$/, '');
  setPixelNumber($('#progress-percent'), `${Math.round(progress.percent || 0)}%`);
  setPixelNumber($('#stat-new'), progress.newMailTotal || 0);
  setPixelNumber($('#stat-headers'), progress.headerOnly || 0);
  setPixelNumber($('#stat-full'), progress.fullText || 0);
  const fill = Math.max(2, Math.min(100, progress.percent || 0));
  // The mouse stops with its nose at the cheese that lies at the end of the bar. The fill ends where she is,
  // with the same expression, so on a fast check it does not run past her (they share the 1.5 s transition).
  const mouseAt = `min(${fill}%, calc(100% - 44px))`;
  const withMouse = document.documentElement.dataset.style === 'mono' && document.documentElement.dataset.owl !== 'off';
  if (withMouse) setProgressCells(fill);
  else {
    setProgressFill(fill, `${fill}%`);
    $('#progress-marker').style.left = mouseAt;
  }
  if (finished) {
    progressHideTimer = setTimeout(function leave() {
      // Not while someone plays with the owl: the pointer is over the strip or she was poked a moment ago.
      if (panel.matches(':hover') || Date.now() - shared.lastOwlPoke < 4_000) { progressHideTimer = setTimeout(leave, 1_500); return; }
      if (owlAlwaysShown()) { progressHideTimer = 0; showIdleOwl(); return; }
      panel.classList.add('is-leaving');
      panel.addEventListener('animationend', () => {
        if (panel.classList.contains('is-leaving')) panel.classList.add('hidden');
        progressHideTimer = 0;
      }, { once: true });
      if (reducedMotion.matches) {
        panel.classList.add('hidden');
        progressHideTimer = 0;
      }
    }, 6_000);
  }
}

export let progressHideTimer = 0;
// «⋯ → Сова → Показывать: Всегда»: between checks the owl dozes on the strip instead of the strip hiding.
// The owl strip stays between checks whenever the owl scene is on (the «Показывать» choice was dropped).
function owlAlwaysShown() {
  return owlPrefs.scene && document.documentElement.dataset.style === 'mono';
}
// The owl's line at rest carries the times of the checks: «Сова дремлет до 16:48 · проверено в 16:34».
export function renderIdlePhase() {
  const panel = $('#progress');
  if (!panel?.classList.contains('is-idle')) return;
  const next = formatNextRefresh(shared.nextRefreshAt);
  // How long ago, exactly to the minute: «только что», «7 мин назад», «1 ч 12 мин назад»; older than a day — the date.
  const minutes = shared.lastRefreshAtValue ? Math.floor((Date.now() - new Date(shared.lastRefreshAtValue).getTime()) / 60_000) : -1;
  const label = shared.lastRefreshAtValue ? formatRelativeDate(shared.lastRefreshAtValue) : '';
  const last = minutes < 0 ? '' : minutes < 1 ? 'только что' : minutes < 60 ? `${minutes} мин назад`
    : minutes < 1_440 ? `${Math.floor(minutes / 60)} ч${minutes % 60 ? ` ${minutes % 60} мин` : ''} назад`
    : label ? `${label[0].toLocaleLowerCase('ru-RU') + label.slice(1)}` : '';
  const text = `${next ? `Дремлю до ${next.replace(/^в /, '')}` : 'Дремлю до следующей проверки'}${last ? ` · последняя проверка ${last}` : ''}`;
  if ($('#progress-phase-text').textContent !== tr(text)) $('#progress-phase-text').textContent = text;
  $('#progress-phase-text').title = [shared.lastRefreshAtValue ? `Последняя проверка: ${formatDate(shared.lastRefreshAtValue)}` : '', shared.nextRefreshAt > Date.now() ? `Следующая автопроверка: ${formatDate(shared.nextRefreshAt)}` : ''].filter(Boolean).join('\n');
}
export function showIdleOwl() {
  const panel = $('#progress');
  if (shared.mailRefreshActive) return;
  if (!owlAlwaysShown()) { panel.classList.add('hidden'); panel.classList.remove('is-idle'); return; }
  panel.classList.remove('hidden', 'is-leaving', 'is-active', 'is-error', 'is-cancelled');
  panel.classList.add('is-idle');
  renderIdlePhase();
  if (cellMode()) setProgressCells(0, { reset: true }); else setProgressFill(0, '0%');
}
// Digits roll like a mechanical counter: each digit is a 0-9 strip shifted to the current value.
export function setOdometer(element, value, { from } = {}) {
  const text = String(value);
  if (element.dataset.value === text) return;
  element.dataset.value = text;
  element.classList.add('odometer');
  let columns = element.querySelector(':scope > .odo-columns');
  let label = element.querySelector(':scope > .visually-hidden');
  if (!columns) {
    columns = document.createElement('span');
    columns.className = 'odo-columns';
    columns.setAttribute('aria-hidden', 'true');
    label = document.createElement('span');
    label.className = 'visually-hidden';
    element.replaceChildren(columns, label);
  }
  label.textContent = text;
  const digits = [...text];
  const created = !columns.children.length;
  while (columns.children.length < digits.length) {
    const column = document.createElement('span');
    column.className = 'odo-digit';
    const strip = document.createElement('span');
    strip.className = 'odo-strip';
    strip.innerHTML = [...'0123456789'].map(digit => `<span>${digit}</span>`).join('');
    column.append(strip);
    columns.prepend(column);
  }
  while (columns.children.length > digits.length) columns.firstElementChild.remove();
  const place = (strip, digit) => { strip.style.transform = `translateY(calc(${-Number(digit)} * 1lh))`; };
  const strips = [...columns.children].map(column => column.firstElementChild);
  // A new counter starts from its previous value (when known) instead of rolling up from zero.
  if (created && from !== undefined) {
    const start = String(from).padStart(digits.length, '0').slice(-digits.length);
    strips.forEach((strip, index) => { strip.style.transition = 'none'; place(strip, start[index]); });
    void columns.offsetWidth;
    strips.forEach(strip => { strip.style.transition = ''; });
  }
  requestAnimationFrame(() => strips.forEach((strip, index) => place(strip, digits[index])));
}

// Any text with numbers: digit groups roll, words change in place. The layout is rebuilt only when the
// sequence of words and numbers changes.
export function setRollingText(element, text) {
  // Translated whole before it is split into rolling numbers: the pieces alone («Найдено », « из ») are not in the dictionary.
  text = tr(text);
  if (element.dataset.rolling === text) return;
  element.dataset.rolling = text;
  const parts = text.split(/(\d+)/).filter(Boolean);
  const shape = parts.map(part => /^\d+$/.test(part) ? 'n' : 's').join('');
  if (element.dataset.shape !== shape) {
    element.dataset.shape = shape;
    element.replaceChildren(...parts.map(() => document.createElement('span')));
  }
  parts.forEach((part, index) => {
    const span = element.children[index];
    if (/^\d+$/.test(part)) setOdometer(span, part);
    else if (span.textContent !== tr(part)) span.textContent = part;
  });
}
