// First: the page starts in this order.
import { scheduleOwlStatsReload } from './page/owl-log.js';
import { uiLocale } from './i18n.js';
import { createActiveTime, formatMinutes } from './mail-helpers.js';
import { capitalize } from './page/event-row.js';
import { currentUnreadCount } from './page/filters.js';
import { $ } from './page/language.js';
import { isTypingTarget } from './page/shortcuts.js';

// What the user does on the page, counted on the server for the owl's statistics (POST /api/activity; no content is sent).
// Activity for the owl's statistics: counts and times only, nothing of the mail itself.
const activityThrottle = {};
export function trackActivity(type, extra = {}) {
  // Repeated quick actions of one kind (arrow keys, tab hopping) count once per 3 seconds.
  if (['shortcut', 'calendar-click'].includes(type)) { if (Date.now() - (activityThrottle[type] || 0) < 3_000) return; activityThrottle[type] = Date.now(); }
  // Very fast clicks at the owl, the mouse or the bar are counted at most once per 0.4 s, so they do not flood the server.
  if (['owl-click', 'mouse-click', 'wave'].includes(type)) { if (Date.now() - (activityThrottle[type] || 0) < 400) return; activityThrottle[type] = Date.now(); }
  fetch('/api/activity', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type, ...extra }), keepalive: true }).then(() => scheduleOwlStatsReload(), () => {});
}
trackActivity('visit');
const pageOpenedAt = Date.now();
let firstActionSent = false;
document.addEventListener('click', event => {
  const tab = event.target.closest('.category-tab');
  if (tab) trackActivity('tab', { value: tab.dataset.category || '' });
  if (event.target.closest('.text-link, .details-link')) trackActivity('link');
  if (event.target.closest('#calendar-days')) trackActivity('calendar-click');
  if (event.target.closest('[data-theme-choice]')) trackActivity('theme');
  if (event.target.closest('[data-style-choice]')) trackActivity('style');
  // Seconds from opening the page to the first real action.
  if (!firstActionSent && event.target.closest('button, a, .card, summary, input')) { firstActionSent = true; trackActivity('first-action', { seconds: Math.round((Date.now() - pageOpenedAt) / 1000) }); }
}, true);
// A key handled by the page's shortcuts (they call preventDefault) counts as a shortcut use.
document.addEventListener('keydown', event => {
  if (event.defaultPrevented && !isTypingTarget(event.target)) trackActivity('shortcut');
});
// Time the page is visible: sent when it is hidden or closed and every 5 minutes.
let visibleSince = document.hidden ? 0 : Date.now();
function flushVisibleTime() {
  if (!visibleSince) return;
  const seconds = Math.round((Date.now() - visibleSince) / 1000);
  visibleSince = document.hidden ? 0 : Date.now();
  if (seconds >= 2) trackActivity('visible', { seconds });
}
document.addEventListener('visibilitychange', () => { if (document.hidden) flushVisibleTime(); else visibleSince = Date.now(); });
addEventListener('pagehide', flushVisibleTime);
setInterval(flushVisibleTime, 300_000);

// «Почта на этой неделе» under the clock: only active time, up to 2 minutes after each input (createActiveTime()); the
// server adds the windows up (POST /api/mail-time). An input only says «active»: no key, text or position is sent.
const activeTime = createActiveTime();
let pointerSpot = '';
function noteInput(event) {
  if (document.hidden) return;
  if (event.type.startsWith('pointer')) {
    // The browser repeats a move at the same spot when the page scrolls under a still mouse; the first spot is not a move yet.
    const spot = `${event.screenX}:${event.screenY}`;
    const moved = Boolean(pointerSpot) && spot !== pointerSpot;
    pointerSpot = spot;
    if (event.type === 'pointermove' && (!moved || !document.hasFocus())) return;
  }
  activeTime.touch(Date.now());
}
// No «scroll»: the page scrolls itself.
for (const type of ['pointerdown', 'pointermove', 'wheel', 'touchstart', 'touchmove', 'keydown']) addEventListener(type, noteInput, { capture: true, passive: true });

// Without `intervals` it only reads the week. An answer older than the one shown is left out; a report may be answered
// without the week (the request mocks of tools/), and only a failed reading hides the line.
let mailTimeAsked = 0;
let mailTimeShown = 0;
export async function askMailTime(intervals = null) {
  const turn = ++mailTimeAsked;
  let ok = false;
  let week = null;
  try {
    const response = await fetch('/api/mail-time', intervals ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ intervals }), keepalive: true } : undefined);
    ok = response.ok;
    if (ok) week = await response.json();
  } catch { }
  if (!Array.isArray(week?.days)) week = null;
  if ((week || !intervals) && turn > mailTimeShown) { mailTimeShown = turn; showMailTime(week); }
  return ok;
}
async function reportMailTime() {
  activeTime.flush(Date.now());
  for (let batch = activeTime.batch(); batch.length; batch = activeTime.batch()) {
    // Not taken: it stays for the next report.
    if (!await askMailTime(batch)) return;
    activeTime.confirm(batch);
  }
}
function leaveMailTime() {
  activeTime.close(Date.now());
  void reportMailTime();
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return leaveMailTime();
  activeTime.touch(Date.now());
  void askMailTime();
});
addEventListener('pagehide', leaveMailTime);
setInterval(reportMailTime, 60_000);

export let mailTimeOpen = false;
function setMailTimeOpen(open) {
  mailTimeOpen = open;
  $('#mail-time-line').setAttribute('aria-expanded', String(open));
  $('#mail-time-week').classList.toggle('hidden', !open);
}
function showMailTime(week) {
  $('#mail-time').classList.toggle('hidden', !week);
  if (!week) return setMailTimeOpen(false);
  $('#mail-time-text').textContent = `Почта на этой неделе: ${week.total ? formatMinutes(week.total) : 'меньше минуты'}`;
  const longest = Math.max(1, ...week.days.map(day => day.minutes || 0));
  $('#mail-time-days').replaceChildren(...week.days.map(({ date, minutes }) => {
    const row = document.createElement('li');
    row.classList.toggle('is-today', date === week.today);
    row.classList.toggle('is-future', date > week.today);
    const name = document.createElement('span');
    name.textContent = capitalize(new Intl.DateTimeFormat(uiLocale(), { weekday: 'short' }).format(new Date(`${date}T12:00:00`)));
    row.append(name);
    if (date > week.today) return row;
    const value = document.createElement('span');
    value.className = 'mail-time-value';
    if (minutes === null) {
      value.textContent = '—';
      value.title = 'Время ещё не считалось';
    } else {
      value.textContent = formatMinutes(minutes);
      const bar = document.createElement('span');
      bar.className = 'mail-time-bar';
      bar.append(document.createElement('span'));
      bar.firstChild.style.width = `${minutes / longest * 100}%`;
      row.append(bar);
    }
    row.append(value);
    return row;
  }));
}
$('#mail-time-line').addEventListener('click', () => setMailTimeOpen(!mailTimeOpen));
// In the capture phase: the clock block and some others stop their clicks.
document.addEventListener('click', event => { if (mailTimeOpen && !$('#mail-time').contains(event.target)) setMailTimeOpen(false); }, true);
document.addEventListener('keydown', event => { if (event.key === 'Escape' && mailTimeOpen) setMailTimeOpen(false); });

if (!document.hidden) activeTime.touch(Date.now());
void askMailTime();
// How long new unread mail waits: from the moment the page shows unread mail to the moment it is all read.
let unreadSince = 0;
setInterval(() => {
  const unread = currentUnreadCount();
  if (unread && !unreadSince) unreadSince = Date.now();
  else if (!unread && unreadSince) { trackActivity('to-zero', { seconds: Math.round((Date.now() - unreadSince) / 1000) }); unreadSince = 0; }
}, 5_000);
let searchTracked = 0;
document.querySelector('#mail-search, .list-search input')?.addEventListener('input', event => {
  // One search per typing session, not per key.
  if (event.target.value.trim().length >= 2 && Date.now() - searchTracked > 10_000) { searchTracked = Date.now(); trackActivity('search'); }
});
