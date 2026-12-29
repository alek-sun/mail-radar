// First: the page starts in this order.
import './accounts.js';
import { uiLocale } from '../i18n.js';
import { dayAndMonth, formatNextRefresh, plural } from '../mail-helpers.js';
import { applyNotifySettings } from './account-menu.js';
import { askMailTime } from './activity.js';
import { renderCalendar } from './calendar.js';
import { applyHiddenCategories } from './categories.js';
import { api } from './connection.js';
import { capitalize, isoDate } from './event-row.js';
import { $ } from './language.js';
import { render } from './list.js';
import { renderIdlePhase, setOdometer, setRollingText } from './progress.js';
import {
  categoryTabs, createSlidingIndicator, narrowPage, reducedMotion, refreshFrequencyOptions, shared
} from './state.js';
import { applyTabOrder } from './tabs.js';

export const messageCategories = ['security', 'appointments', 'finance', 'other'];
export const categoryLabels = { all: 'Все', security: 'Безопасность', appointments: 'События', finance: 'Финансы', other: 'Остальное', archive: 'Архив', trash: 'Удалённые', marketing: 'Маркетинг' };

export let mailPeriodDays = 7;
export const periodLabel = days => `${days} ${plural(days, 'день', 'дня', 'дней')}`;
export function showPeriod(days) {
  const slider = $('#mail-period');
  const min = Number(slider.min);
  const max = Number(slider.max);
  slider.value = String(days);
  slider.style.setProperty('--fill', `${(days - min) / (max - min) * 100}%`);
  slider.setAttribute('aria-valuetext', periodLabel(days));
  setRollingText($('#mail-period-value'), periodLabel(days));
  showPeriodStart(days);
}

// "с 5 декабря": the day rolls like the progress counters, the month slides in when it changes.
function showPeriodStart(days) {
  const start = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  const sameYear = start.getFullYear() === new Date().getFullYear();
  // In a narrow window «с 5 дек.» keeps the period on one row; the tooltip has the whole date.
  const { mark, month } = dayAndMonth(start, { withYear: !sameYear && !narrowPage.matches, short: narrowPage.matches });
  setOdometer($('#mail-period-since-day'), start.getDate());
  $('#mail-period-since-mark').textContent = mark;
  const monthElement = $('#mail-period-since-month');
  $('#mail-period-since').title = `Письма с ${new Intl.DateTimeFormat(uiLocale(), { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(start)}`;
  if (monthElement.textContent === month) return;
  const previous = Number(monthElement.dataset.days || days);
  monthElement.dataset.days = String(days);
  monthElement.textContent = month;
  if (reducedMotion.matches) return;
  monthElement.style.setProperty('--dir', days > previous ? '-1' : '1');
  monthElement.classList.remove('is-changing');
  void monthElement.offsetWidth;
  monthElement.classList.add('is-changing');
}
narrowPage.addEventListener('change', () => showPeriodStart(Number($('#mail-period').value)));

export function renderRefreshSettings({ intervalMinutes, nextRefreshAt: next, mailPeriodDays: period, hiddenCategories: hidden, categoryOrder: order, suggestCategories: suggest }) {
  shared.refreshIntervalMinutes = Number(intervalMinutes);
  if (typeof suggest === 'boolean') shared.suggestCategories = suggest;
  if (Array.isArray(hidden)) applyHiddenCategories(hidden);
  if (Array.isArray(order)) applyTabOrder(order);
  applyNotifySettings(arguments[0]);
  if (typeof arguments[0].marketingEnabled === 'boolean' && arguments[0].marketingEnabled !== shared.marketingEnabled) {
    shared.marketingEnabled = arguments[0].marketingEnabled;
    if (shared.activeCategory === 'marketing') render();
  }
  if (period) {
    mailPeriodDays = Number(period);
    if (!$('#mail-period').matches(':active')) showPeriod(mailPeriodDays);
  }
  shared.nextRefreshAt = Number(next) || 0;
  showLastUpdated();
  markFrequency(shared.refreshIntervalMinutes);
}

export function markFrequency(minutes) {
  for (const option of refreshFrequencyOptions.querySelectorAll('[data-interval-minutes]')) {
    const chosen = Number(option.dataset.intervalMinutes) === minutes;
    option.setAttribute('aria-pressed', String(chosen));
    // Alone in the folded toolbar, the chosen interval says what it is.
    option.title = chosen ? `Автообновление: ${option.textContent.trim()}` : '';
  }
  shared.frequencyIndicator ??= createSlidingIndicator(refreshFrequencyOptions, '[aria-pressed="true"]');
  shared.frequencyIndicator.move();
}

export async function loadRefreshSettings() {
  renderRefreshSettings(await api('/api/settings'));
}

export function categoryOf(item) {
  return messageCategories.includes(item.category) ? item.category : 'other';
}

export function formatDate(value) {
  return new Intl.DateTimeFormat(uiLocale(), { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
}

function startOfDay(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function formatRelativeDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const time = new Intl.DateTimeFormat(uiLocale(), { hour: '2-digit', minute: '2-digit' }).format(date);
  const days = Math.round((startOfDay(new Date()) - startOfDay(date)) / 86_400_000);
  // No comma between the day and the time: «Сегодня 21:30», «Чт 11:49», «1 дек. 21:30».
  if (days === 0) return `Сегодня ${time}`;
  if (days === 1) return `Вчера ${time}`;
  if (days > 1 && days < 7) {
    const weekday = new Intl.DateTimeFormat(uiLocale(), { weekday: 'short' }).format(date);
    return `${weekday[0].toLocaleUpperCase(uiLocale())}${weekday.slice(1)} ${time}`;
  }
  return `${new Intl.DateTimeFormat(uiLocale(), { day: 'numeric', month: 'short' }).format(date)} ${time}`;
}

// Day and time for the two chips on a mail card: «Сегодня», «Вчера», a weekday in full, or «30 ноября» (with the year if it is not this one).
export function cardDateParts(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return { day: '', time: '' };
  const time = new Intl.DateTimeFormat(uiLocale(), { hour: '2-digit', minute: '2-digit' }).format(date);
  const days = Math.round((startOfDay(new Date()) - startOfDay(date)) / 86_400_000);
  if (days === 0) return { day: 'Сегодня', time };
  if (days === 1) return { day: 'Вчера', time };
  if (days > 1 && days < 7) return { day: capitalize(new Intl.DateTimeFormat(uiLocale(), { weekday: 'long' }).format(date)), time };
  const sameYear = date.getFullYear() === new Date().getFullYear();
  return { day: new Intl.DateTimeFormat(uiLocale(), { day: 'numeric', month: 'long', ...(sameYear ? {} : { year: 'numeric' }) }).format(date).replace(/\s?г\.$/, ''), time };
}

// Icon set for user categories: the model picks a name (categoryIconNames in server.js), the page draws it.
const categoryIcons = {
  book: '<path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3Z"/><path d="M5 17a3 3 0 0 1 3-3h11"/>',
  graduation: '<path d="m2 9 10-5 10 5-10 5Z"/><path d="M6 11v5c3 2 9 2 12 0v-5"/>',
  home: '<path d="m3 11 9-7 9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>',
  cart: '<path d="M3 4h2l2.4 11h10.2L20 8H6.2"/><circle cx="9" cy="19.5" r="1.2"/><circle cx="17" cy="19.5" r="1.2"/>',
  suitcase: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V5h8v2M3 12h18"/>',
  car: '<path d="M4 16 5.5 10.5A2 2 0 0 1 7.4 9h9.2a2 2 0 0 1 1.9 1.5L20 16v3H4Z"/><circle cx="7.5" cy="16" r="1"/><circle cx="16.5" cy="16" r="1"/>',
  heart: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10Z"/>',
  paw: '<circle cx="8" cy="7" r="1.6"/><circle cx="16" cy="7" r="1.6"/><circle cx="5" cy="11.5" r="1.5"/><circle cx="19" cy="11.5" r="1.5"/><path d="M12 12c-3 0-5 3-5 5.5 0 1.5 1.5 2 2.8 1.5L12 18l2.2 1c1.3.5 2.8 0 2.8-1.5C17 15 15 12 12 12Z"/>',
  briefcase: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5h6v2M3 13h18"/>',
  music: '<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>',
  ticket: '<path d="M4 7h16v3a2 2 0 0 0 0 4v3H4v-3a2 2 0 0 0 0-4Z"/><path d="M10 7v10" stroke-dasharray="2 2"/>',
  gift: '<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M5 12v8h14v-8M12 8v12M12 8c-2-4-6-3-5 0M12 8c2-4 6-3 5 0"/>',
  tool: '<path d="M15 4a5 5 0 0 0-4.6 6.9L4 17.3V20h2.7l6.4-6.4A5 5 0 0 0 20 9l-3 1-2-2 1-3Z"/>',
  leaf: '<path d="M5 19c0-8 6-14 15-14 0 9-6 15-14 15"/><path d="m5 19 7-7"/>',
  dumbbell: '<path d="M6 8v8M18 8v8M3 10v4M21 10v4M6 12h12"/>',
  food: '<path d="M7 3v8M5 3v5a2 2 0 0 0 4 0V3M7 11v10M16 3c-2 1-3 4-3 7h3v11"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>',
  language: '<path d="M4 5h8M8 3v2M5.5 5c.8 3 3 5.5 6 7M10.5 5c-.8 3-3 5.5-6 7M13 21l4-10 4 10M14.5 17.5h5"/>',
  chat: '<path d="M4 5h16v11H9l-5 4Z"/>',
  document: '<path d="M6 3h9l4 4v14H6Z"/><path d="M15 3v4h4M9 12h7M9 16h7"/>',
  coin: '<circle cx="12" cy="12" r="9"/><path d="M14.5 9.5c-.5-1-1.5-1.5-2.5-1.5-1.5 0-2.5.8-2.5 2s1 1.6 2.5 2 2.5.8 2.5 2-1 2-2.5 2c-1.1 0-2.1-.5-2.6-1.5M12 6.5V8M12 16v1.5"/>',
  star: '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9Z"/>',
  package: '<path d="M3 7.5 12 3l9 4.5v9L12 21l-9-4.5Z"/><path d="m3 7.5 9 4.5 9-4.5M12 12v9"/>',
  tag: '<path d="M3 12V4h8l10 10-8 8Z"/><circle cx="7.5" cy="7.5" r="1.3"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m4 7 8 6 8-6"/>'
};
export const iconSvg = name => `<svg viewBox="0 0 24 24" aria-hidden="true">${categoryIcons[name] || categoryIcons.mail}</svg>`;

export function categoryIcon(category) {
  return categoryTabs.querySelector(`[data-category="${category}"] svg`)?.outerHTML || '';
}

export function updateCurrentDateTime() {
  const now = new Date();
  const time = new Intl.DateTimeFormat(uiLocale(), { hour: '2-digit', minute: '2-digit' }).format(now);
  setRollingText($('#today-time'), time);
  $('#today-time').dateTime = now.toISOString();
  $('#today-weekday').textContent = capitalize(new Intl.DateTimeFormat(uiLocale(), { weekday: 'long' }).format(now));
  setRollingText($('#today-date'), new Intl.DateTimeFormat(uiLocale(), { day: 'numeric', month: 'long', year: 'numeric' }).format(now).replace(/\s?г\.$/, ''));
  $('#today-block').title = `Что было в этот день · часовой пояс: ${Intl.DateTimeFormat().resolvedOptions().timeZone}`;
}

let clockDate = isoDate(new Date());
export function scheduleClock() {
  const now = new Date();
  if (isoDate(now) !== clockDate) {
    clockDate = isoDate(now);
    renderCalendar();
    if (shared.messagesLoaded) render();
    // A new day, and on Monday a new week.
    void askMailTime();
  } else updateCurrentDateTime();
  showLastUpdated();
  setTimeout(scheduleClock, (60 - now.getSeconds()) * 1000 - now.getMilliseconds() + 50);
}

export function showLastUpdated(value = shared.lastRefreshAtValue) {
  if (value) shared.lastRefreshAtValue = value;
  const element = $('#last-updated');
  const next = formatNextRefresh(shared.nextRefreshAt);
  // Always shown: when mail was last checked («в 16:22» today); the next check shows on hover (see the CSS).
  const label = shared.lastRefreshAtValue ? formatRelativeDate(shared.lastRefreshAtValue) : '';
  const last = label ? `Обновлено ${label.startsWith('Сегодня ') ? `в ${label.slice(8)}` : `${label[0].toLocaleLowerCase('ru-RU') + label.slice(1)}`}` : '';
  setRollingText(element, last || (next ? `Следующая автопроверка ${next}` : ''));
  setRollingText($('#next-refresh'), last && next ? `· следующая ${next}` : '');
  renderIdlePhase();
  element.title = [shared.lastRefreshAtValue ? `Последняя проверка: ${formatDate(shared.lastRefreshAtValue)}` : '', shared.nextRefreshAt > Date.now() ? `Следующая автопроверка: ${formatDate(shared.nextRefreshAt)}` : ''].filter(Boolean).join('\n');
}
