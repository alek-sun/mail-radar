// First: the page starts in this order.
import './owl-bubble.js';
import { uiLocale } from '../i18n.js';
import { trackActivity } from './activity.js';
import { dayFactsBlock } from './calendar.js';
import { returnFocus, saveGoogleKey } from './connection.js';
import { capitalize, isoDate } from './event-row.js';
import { $ } from './language.js';
import { reducedMotion, shared } from './state.js';

// A tear-off calendar sheet under the today block: big date, holidays (NL, RU, world) and facts about the day.
export let todaySheet = null;
function closeTodaySheet() {
  const sheet = todaySheet;
  if (!sheet) return;
  todaySheet = null;
  $('#today-block').setAttribute('aria-expanded', 'false');
  if (reducedMotion.matches) return sheet.remove();
  sheet.classList.add('is-torn');
  sheet.addEventListener('animationend', () => sheet.remove(), { once: true });
}
function openTodaySheet() {
  trackActivity('sheet');
  const now = new Date();
  const date = isoDate(now);
  shared.dayFactsShown = false;
  const sheet = document.createElement('div');
  sheet.className = 'today-sheet';
  sheet.dataset.date = date;
  sheet.setAttribute('role', 'dialog');
  sheet.setAttribute('aria-label', 'Этот день');
  sheet.addEventListener('click', event => event.stopPropagation());
  const head = document.createElement('div');
  head.className = 'today-sheet-head';
  const day = document.createElement('strong');
  day.className = 'today-sheet-day';
  day.textContent = String(now.getDate());
  const label = document.createElement('span');
  label.className = 'today-sheet-label';
  label.innerHTML = '<b></b><span></span>';
  label.querySelector('b').textContent = new Intl.DateTimeFormat(uiLocale(), { day: 'numeric', month: 'long' }).format(now).replace(/^\d+\s*/, '');
  label.querySelector('span').textContent = capitalize(new Intl.DateTimeFormat(uiLocale(), { weekday: 'long' }).format(now));
  const title = document.createElement('span');
  title.className = 'today-sheet-title';
  title.textContent = 'Этот день';
  head.append(day, label, title);
  sheet.append(head, dayFactsBlock(date));
  const block = $('#today-block');
  block.after(sheet);
  block.setAttribute('aria-expanded', 'true');
  todaySheet = sheet;
}
$('#today-block').setAttribute('role', 'button');
$('#today-block').setAttribute('tabindex', '0');
$('#today-block').setAttribute('aria-expanded', 'false');
$('#today-block').setAttribute('aria-label', 'Что было в этот день');
$('#today-block').addEventListener('click', event => {
  event.stopPropagation();
  if (todaySheet) return closeTodaySheet();
  $('#calendar-today').click();
  openTodaySheet();
});
$('#today-block').addEventListener('keydown', event => {
  if (event.key !== 'Enter' && event.key !== ' ') return;
  event.preventDefault();
  event.currentTarget.click();
});
// «Отменить» in the toast brings a fact back into the open sheet. The path, not closest(): the pressed line may be gone already.
document.addEventListener('click', event => { if (!event.composedPath().includes($('#toast'))) closeTodaySheet(); });
document.addEventListener('keydown', event => { if (event.key === 'Escape') closeTodaySheet(); });
$('#calendar-title').title = 'Вернуться к текущему месяцу';
$('#setup').addEventListener('submit', async event => {
  event.preventDefault();
  const button = event.currentTarget.querySelector('button[type=submit]');
  button.disabled = true;
  $('#google-manual-error').textContent = '';
  try {
    if (await saveGoogleKey($('#clientId').value, $('#clientSecret').value)) $('#clientSecret').value = '';
  } catch (error) {
    // Next to the button: the message bar is far above step 6.
    $('#google-manual-error').textContent = error.message;
  } finally {
    button.disabled = false;
    returnFocus(button);
  }
});
