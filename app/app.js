import { owlLine, mouseReplies, owlFacts, owlFactTopics, fussLines, pixelFussLines } from './owl-lines.js';
import { feedbackStore, isRejected, pickWeighted, rateText, ratingOf, textWeight } from './feedback.js';
import { owlSpeciesByKey } from './owl-species.js';
import { languages, isLanguage, language, languageInfo, sentences, setLanguage, tr, uiLocale } from './i18n.js';

// Interface language: the choice in «⋯ → Вид → Язык» (kept in the browser and told to the server for the model), else
// Russian for an existing install, else the browser's language when it is one of ours.
const languageKey = 'mailRadar.lang';
const languageSwitchedKey = 'mailRadar.langSwitched'; // set before the reload, so the page says what happens next
const savedLanguage = (() => { try { return localStorage.getItem(languageKey); } catch { return null; } })();
const firstVisit = (() => { try { return !Object.keys(localStorage).some(key => key.startsWith('mailRadar.') && key !== languageKey); } catch { return true; } })();
const browserLanguage = (navigator.languages || [navigator.language]).map(code => String(code || '').slice(0, 2).toLowerCase()).find(isLanguage);
const pageLanguage = isLanguage(savedLanguage) ? savedLanguage : firstVisit && browserLanguage ? browserLanguage : 'ru';
if (pageLanguage !== 'ru') {
  try { setLanguage(pageLanguage, await (await fetch(`/i18n/${pageLanguage}.json`)).json()); }
  catch { setLanguage('ru'); }
}
document.documentElement.lang = language();
// The one interface text that lives in CSS (an empty «Кому» line in a reply draft).
if (language() !== 'ru') document.documentElement.style.setProperty('--to-empty', JSON.stringify(tr('Кому: …')));

// «⋯ → Вид → Язык»: the choice is kept here and sent to the server (the model writes in it), then the page reloads.
function renderLanguageOptions() {
  const box = document.getElementById('language-options');
  if (!box) return;
  box.replaceChildren(...languages.map(item => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = item.short;
    button.title = item.name;
    button.lang = item.code;
    button.setAttribute('aria-label', item.name);
    button.setAttribute('aria-pressed', String(item.code === language()));
    button.addEventListener('click', async () => {
      if (item.code === language()) return;
      try { localStorage.setItem(languageKey, item.code); sessionStorage.setItem(languageSwitchedKey, item.code); } catch { }
      try { await fetch('/api/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ uiLanguage: item.code }) }); } catch { }
      location.reload();
    });
    return button;
  }));
}
renderLanguageOptions();
// The server learns a language picked here without a click (the browser's), so the model writes in it too. Facts and lines
// are asked for after that, or they would come in the server's previous language.
const serverKnowsLanguage = fetch('/api/settings').then(response => response.json()).then(async settings => {
  if (settings.uiLanguage && settings.uiLanguage !== language()) await fetch('/api/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ uiLanguage: language() }) });
}).catch(() => {});
import { awaitsReply, replyNotNeeded, busyTimeText, isOtherLanguage, calendarOverlaps, cleanAddress, dayAndMonth, eventCountdown, formatNextRefresh, googleCalendarUrl, extractEventTime, filterMail, groupByDay, linkifyParts, mutedFilter, searchElsewhere, senderOf, updatePinnedNew, nearestUpcomingEvent, plural, inLanguage, replyTextLanguage, toLanguage } from './mail-helpers.js';
import { createActiveTime, formatMinutes, modelChecklist, parseGoogleClient, startState } from './mail-helpers.js';
import { calendarEventKey, isHiddenEvent, splitHiddenEvents, upcomingEvents } from './calendar-events.js';
import { readReplyDraft, removeReplyDraft, savedReplyDrafts, saveReplyDraft, settleReplyDrafts } from './mail-helpers.js';

const $ = selector => document.querySelector(selector);

// The page in another language: every interface text and its title / aria-label / placeholder / alt is translated as it
// appears (rendered later, a toast, an error from the server). What letters and the model wrote is left alone,
// with the attributes of those elements and of a textarea: an interface text there needs its own tr().
const untranslated = '[lang]:not(html), .ai-summary, .mail-headline, .mkt-headline, .mkt-details, .mail-sender-name, .sender-chip-name, .muted-sender, .details-body, .details-points li, .details-actions li, .details-original-text, .details-event-title, .details-attachment-name, .reply-draft-text, .calendar-event-title, .hidden-event-text, .calendar-overlap-list, .day-popover-name, .day-facts-list, .owl-debug-raw, .owl-debug pre, .owl-species-card, .custom-tab-name, textarea, [contenteditable], script, style';
const translatedAttributes = ['title', 'aria-label', 'placeholder', 'alt'];
const hasCyrillic = /[А-Яа-яЁё]/;
function translateText(node) {
  const text = node.data;
  if (!hasCyrillic.test(text) || node.parentElement?.closest(untranslated)) return;
  const core = text.replace(/\s+/g, ' ').trim();
  const done = tr(core);
  if (done !== core) node.data = `${/^\s/.test(text) ? ' ' : ''}${done}${/\s$/.test(text) ? ' ' : ''}`;
}
function translateAttributes(element) {
  if (element.closest(untranslated)) return;
  for (const name of translatedAttributes) {
    const value = element.getAttribute(name);
    if (value && hasCyrillic.test(value)) {
      const done = value.split('\n').map(line => tr(line.replace(/\s+/g, ' ').trim())).join('\n');
      if (done !== value) element.setAttribute(name, done);
    }
  }
}
function translateTree(root) {
  if (root.nodeType === Node.TEXT_NODE) return translateText(root);
  if (root.nodeType !== Node.ELEMENT_NODE) return;
  translateAttributes(root);
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
    acceptNode: node => node.nodeType === Node.ELEMENT_NODE && node.matches(untranslated) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT
  });
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.nodeType === Node.TEXT_NODE) translateText(node);
    else translateAttributes(node);
  }
}
if (language() !== 'ru') {
  translateTree(document.body);
  document.title = tr(document.title);
  new MutationObserver(records => {
    for (const record of records) {
      if (record.type === 'characterData') translateText(record.target);
      else if (record.type === 'attributes') translateAttributes(record.target);
      else record.addedNodes.forEach(translateTree);
    }
  }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: translatedAttributes });
}
const cards = $('#cards');
const message = $('#message');
const categoryTabs = $('#category-tabs');
const refreshFrequencyOptions = $('#refresh-frequency-options');
// What several modules change: an imported variable is read-only, a field of this object is not.
const shared = {
  allMessages: [],
  hiddenMessages: [],
  // «Маркетинг»: offers picked from unimportant mailings, kept apart from «Все», the calendar and the counters.
  marketingMessages: [],
  // «Удалённые»: letters moved to the Gmail Trash from Mail Radar in the last 30 days (`trashedFrom` says where «Вернуть» puts them).
  trashedMessages: [],
  // Senders muted in the open account: [{ email, name }], newest first (the server keeps the list).
  mutedSenders: [],
  // Events hidden from the calendar, as the server keeps them (hideEvent() in calendar-events.js).
  hiddenEvents: {},
  marketingEnabled: true,
  newMessageIds: new Set(),
  gmailModifyEnabled: false,
  readVisibilityObserver: undefined,
  readStatusQueue: Promise.resolve(),
  mailRefreshActive: false,
  accountIndicator: null,
  frequencyIndicator: null,
  clearCachePending: false,
  customCategories: [],
  lastPrefetch: null,
  refreshIntervalMinutes: 60,
  activeCategory: 'all',
  calendarMonth: new Date(new Date().getFullYear(), new Date().getMonth(), 1),
  selectedCalendarDate: '',
  messagesLoaded: false,
  gmailStatus: null, // the last answer of /api/status
  loadFailure: '', // why the first load failed; cleared once the letters are loaded
  startShown: '', // the state of the start block on screen (renderStartBlock())
  startBlockDrawn: '',
  searchQuery: '',
  // The model indicator: busy on the server, waited for here, why it cannot work.
  modelBusyOnServer: false,
  modelWorkHere: 0,
  modelProblem: '',
  modelTasksNow: [],
  // Mails held in the «Новые» section until the next check ends.
  pinnedNewIds: null,
  resetPinnedNew: false,
  knownMessageIds: null,
  lastRefreshAtValue: '',
  nextRefreshAt: 0,
  accounts: [],
  currentEmail: '',
  dismissedError: '', // a closed check error is not shown again by the progress poll until that check is over
  lastOwlPoke: 0,
  // Bumped when an archive or trash starts and ends: a list fetched across it is stale and would bring the mail back.
  mailEpoch: 0,
  hiddenEventsOpen: false,
  dayPopover: null,
  dayFactsShown: false,
  replyFilter: false,
  senderFilter: null,
  faviconBadgeShown: null,
  suggestCategories: false,
  renderedSignature: '',
  shownCheckError: '', // the failed-check text put in the message bar, cleared by the next good check
  currentModelName: '',
  owlBubble: null
};
// The model rates every mailing 0–3; the slider shows mailings from the chosen level up.
const marketingLevelOptions = [
  { label: 'Все', hint: 'Все рассылки, даже без выгоды' },
  { label: 'Акции', hint: 'Любые акции, в том числе слабые скидки' },
  { label: 'Выгодные', hint: 'Скидки от 20 %, бесплатное, промокоды, сгорающие баллы' },
  { label: 'Лучшие', hint: 'Скидки от 40 % и крупное бесплатное' }
];
const marketingLevelKey = 'mailRadar.marketingLevel';
shared.marketingLevel = (() => { try { const value = Number(localStorage.getItem(marketingLevelKey)); return Number.isInteger(value) && value >= 0 && value <= 3 && localStorage.getItem(marketingLevelKey) !== null ? value : 2; } catch { return 2; } })();
// A mailing that one of the user's categories took is shown in that tab, not in «Маркетинг».
const marketingVisible = () => { const taken = new Set(shared.customCategories.flatMap(category => category.ids || [])); return shared.marketingMessages.filter(item => (item.level ?? 2) >= shared.marketingLevel && !taken.has(item.id)); };
// The letters a user's category can hold: important mail and «Маркетинг».
const customPool = () => [...shared.allMessages, ...shared.marketingMessages];
// «Все»: important mail plus the mailings the user's categories took (they are letters there, not ads).
const allWithTaken = () => { const taken = new Set(shared.customCategories.flatMap(category => category.ids || [])); return [...shared.allMessages, ...shared.marketingMessages.filter(item => taken.has(item.id))]; };

// One pill slides under the selected item of a segmented control (categories, accounts, refresh frequency).
function createSlidingIndicator(container, selector) {
  const element = document.createElement('span');
  element.className = 'slide-indicator';
  element.setAttribute('aria-hidden', 'true');
  container.prepend(element);
  container.classList.add('has-indicator');
  const move = (extraX = 0, extraY = 0) => {
    const target = container.querySelector(selector);
    if (!target || !target.offsetWidth) return;
    element.style.width = `${target.offsetWidth}px`;
    element.style.height = `${target.offsetHeight}px`;
    element.style.transform = `translate(${target.offsetLeft + (Number(extraX) || 0)}px, ${target.offsetTop + (Number(extraY) || 0)}px)`;
    if (!element.classList.contains('is-ready')) requestAnimationFrame(() => element.classList.add('is-ready'));
  };
  new ResizeObserver(() => move()).observe(container);
  return { element, move };
}
// The model's job rows by the owl (renderModelJobs()); declared early, the category list renders them on load.
const jobCubes = 14;
const jobRows = new Map(); // key → { row, bar, stepper }
const pendingReadTimers = new Map();
const readStatusInFlight = new Set();
const suppressAutoReadUntilExit = new Set();
const calendarExpandedKey = 'mailRadar.calendarMonths';
shared.calendarExpanded = (() => { try { return localStorage.getItem(calendarExpandedKey) === '3'; } catch { return false; } })();
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
// The narrow layout of index.html: one row of tabs, a short period date, a folding header, a low strip of the dozing owl.
const narrowPage = window.matchMedia('(max-width: 620px)');
const accountKey = 'mailRadar.account';
const skipAutoRefreshKey = 'mailRadar.skipAutoRefresh';
const storage = {
  get(area, key) { try { return window[area].getItem(key); } catch { return null; } },
  set(area, key, value) { try { window[area].setItem(key, value); } catch { } },
  remove(area, key) { try { window[area].removeItem(key); } catch { } }
};
const urlAccount = new URLSearchParams(location.search).get('account');
shared.currentAccountId = urlAccount || storage.get('localStorage', accountKey) || '';
// The link «Вернуться к шагу N» of a sign-in error page: opens the Google key guide there, once the status is known.
shared.connectOnLoad = new URLSearchParams(location.search).get('connect') === 'google' ? { method: 'google', step: Number(new URLSearchParams(location.search).get('step')) || 0 } : null;
if (shared.connectOnLoad) history.replaceState(null, '', '/');
if (urlAccount) {
  storage.set('localStorage', accountKey, urlAccount);
  history.replaceState(null, '', '/');
}

// The page reloads on switch so that no response of the previous account can leak into the new view.
function switchAccount(id, { skipRefresh = true } = {}) {
  if (!id || id === shared.currentAccountId) return;
  storage.set('localStorage', accountKey, id);
  if (skipRefresh) storage.set('sessionStorage', skipAutoRefreshKey, '1');
  // Let the pill reach the new tab before the page reloads.
  const tabs = [...document.querySelectorAll('.account-tab')];
  const index = shared.accounts.findIndex(account => account.id === id);
  if (shared.accountIndicator && tabs[index] && !reducedMotion.matches) {
    tabs.forEach((tab, tabIndex) => tab.setAttribute('aria-selected', String(tabIndex === index)));
    shared.accountIndicator.move();
    setTimeout(() => location.reload(), 280);
  } else location.reload();
}

// The strip of accounts or a tab in it has changed its size: the pill and the faded edges follow.
const accountTabsSize = new ResizeObserver(() => {
  shared.accountIndicator?.move();
  markAccountEdges();
});
$('#account-tabs').addEventListener('scroll', markAccountEdges, { passive: true });
// Until the pill has reached its tab, it makes the row look longer than it is.
$('#account-tabs').addEventListener('transitionend', markAccountEdges);
// A counter is shown whole or not at all: one sliced by the edge of the row could be read as another number.
function markAccountEdges() {
  const row = $('#account-tabs');
  markEdges(row);
  // The outer pixels of the faded edge hide a digit, the inner ones do not.
  const fade = (parseFloat(getComputedStyle(row).getPropertyValue('--fade')) || 0) - 4;
  const left = row.scrollLeft + (row.classList.contains('has-more-left') ? fade : 0);
  const right = row.scrollLeft + row.clientWidth - (row.classList.contains('has-more-right') ? fade : 0);
  for (const count of row.querySelectorAll('.account-count')) {
    const start = count.parentElement.offsetLeft + count.offsetLeft;
    count.classList.toggle('is-cut', narrowPage.matches && (start < left || start + count.offsetWidth > right));
  }
}

function renderAccounts() {
  const tabs = $('#account-tabs');
  const several = shared.accounts.length > 1;
  tabs.classList.toggle('hidden', !several);
  $('#current-email').classList.toggle('hidden', several || !shared.currentEmail);
  $('#account-add').classList.toggle('hidden', !shared.accounts.length);
  shared.accountIndicator ??= createSlidingIndicator(tabs, '.account-tab[aria-selected="true"]');
  tabs.replaceChildren(shared.accountIndicator.element, ...shared.accounts.map((account, index) => {
    const tab = document.createElement('button');
    tab.type = 'button';
    tab.className = 'account-tab';
    tab.setAttribute('role', 'tab');
    const selected = account.id === shared.currentAccountId;
    tab.setAttribute('aria-selected', String(selected));
    const [local, domain] = (account.email || `Аккаунт ${index + 1}`).split(/(?=@)/);
    const name = document.createElement('span');
    name.className = 'account-name';
    name.textContent = local;
    const domainElement = document.createElement('span');
    domainElement.className = 'account-domain';
    domainElement.textContent = domain || '';
    const count = document.createElement('span');
    count.className = 'account-count';
    count.dataset.accountId = account.id;
    tab.append(name, domainElement, count, accountCaret());
    setAccountCount(count, account.id === shared.currentAccountId ? currentUnreadCount() : account.newCount);
    tab.classList.toggle('needs-reauth', Boolean(account.needsReauth));
    if (account.needsReauth) tab.title = `${account.email}: доступ Google истёк, нужно войти заново`;
    if (selected) tab.setAttribute('aria-haspopup', 'menu');
    tab.title = account.email || 'Аккаунт Gmail';
    tab.addEventListener('click', () => (account.id === shared.currentAccountId ? openAccountMenu(account, tab) : switchAccount(account.id)));
    tab.addEventListener('contextmenu', event => { event.preventDefault(); openAccountMenu(account, tab); });
    return tab;
  }));
  shared.accountIndicator.move();
  accountTabsSize.disconnect();
  for (const element of [tabs, ...tabs.querySelectorAll('.account-tab')]) accountTabsSize.observe(element);
  renderNotificationToggle();
}

// Gmail links open in the account the message belongs to, not in the browser's default one.
function gmailUrl(url) {
  const prefix = 'https://mail.google.com/mail/u/0/';
  if (!url || !shared.currentEmail || !url.startsWith(prefix) || url.includes('authuser=')) return url;
  return `${prefix}?authuser=${encodeURIComponent(shared.currentEmail)}${url.slice(prefix.length)}`;
}

const messageCategories = ['security', 'appointments', 'finance', 'other'];
const categoryLabels = { all: 'Все', security: 'Безопасность', appointments: 'События', finance: 'Финансы', other: 'Остальное', archive: 'Архив', trash: 'Удалённые', marketing: 'Маркетинг' };

let mailPeriodDays = 7;
const periodLabel = days => `${days} ${plural(days, 'день', 'дня', 'дней')}`;
function showPeriod(days) {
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

function renderRefreshSettings({ intervalMinutes, nextRefreshAt: next, mailPeriodDays: period, hiddenCategories: hidden, categoryOrder: order, suggestCategories: suggest }) {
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

function markFrequency(minutes) {
  for (const option of refreshFrequencyOptions.querySelectorAll('[data-interval-minutes]')) {
    const chosen = Number(option.dataset.intervalMinutes) === minutes;
    option.setAttribute('aria-pressed', String(chosen));
    // Alone in the folded toolbar, the chosen interval says what it is.
    option.title = chosen ? `Автообновление: ${option.textContent.trim()}` : '';
  }
  shared.frequencyIndicator ??= createSlidingIndicator(refreshFrequencyOptions, '[aria-pressed="true"]');
  shared.frequencyIndicator.move();
}

async function loadRefreshSettings() {
  renderRefreshSettings(await api('/api/settings'));
}

function categoryOf(item) {
  return messageCategories.includes(item.category) ? item.category : 'other';
}

function formatDate(value) {
  return new Intl.DateTimeFormat(uiLocale(), { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
}

function startOfDay(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function formatRelativeDate(value) {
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
function cardDateParts(value) {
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
const iconSvg = name => `<svg viewBox="0 0 24 24" aria-hidden="true">${categoryIcons[name] || categoryIcons.mail}</svg>`;

function categoryIcon(category) {
  return categoryTabs.querySelector(`[data-category="${category}"] svg`)?.outerHTML || '';
}

function updateCurrentDateTime() {
  const now = new Date();
  const time = new Intl.DateTimeFormat(uiLocale(), { hour: '2-digit', minute: '2-digit' }).format(now);
  setRollingText($('#today-time'), time);
  $('#today-time').dateTime = now.toISOString();
  $('#today-weekday').textContent = capitalize(new Intl.DateTimeFormat(uiLocale(), { weekday: 'long' }).format(now));
  setRollingText($('#today-date'), new Intl.DateTimeFormat(uiLocale(), { day: 'numeric', month: 'long', year: 'numeric' }).format(now).replace(/\s?г\.$/, ''));
  $('#today-block').title = `Что было в этот день · часовой пояс: ${Intl.DateTimeFormat().resolvedOptions().timeZone}`;
}

let clockDate = isoDate(new Date());
function scheduleClock() {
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

function showLastUpdated(value = shared.lastRefreshAtValue) {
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

// The toast has two lines, each with its own button and time: a failed move of letters («Повторить») above the ordinary
// notice («Отменить»), so neither takes the other away. The notice stays at the bottom edge, where its button was.
// When the other line takes the bottom edge, its button comes under the pointer: for a moment it ignores the pointer,
// or the second click of a double click on «Отменить» would press «Повторить» (and the other way round).
const toastLines = { failure: { live: false }, notice: { live: false } };
const toastSettleMs = 600;
let toastBottom = null; // the line last seen at the bottom edge, kept while the toast is hidden
let toastSeq = 0;
function showToast(text, { actionLabel = '', onAction, ms = 0, line = 'notice' } = {}) {
  if (line === 'notice') toastSeq++;
  const own = toastLines[line];
  const element = document.createElement('div');
  element.className = 'toast-line';
  const textElement = document.createElement('span');
  textElement.textContent = text;
  element.append(textElement);
  if (actionLabel && onAction) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'toast-action';
    button.textContent = actionLabel;
    let pressed = false; // once only: the pressed line may stay on screen while the toast fades out
    button.addEventListener('click', event => {
      // detail is 0 for the keyboard, which needs no wait.
      if (pressed || (event.detail && event.timeStamp < own.settledAt)) return;
      pressed = true;
      hideToastLine(line);
      onAction();
    });
    element.append(button);
  }
  own.element?.remove();
  own.element = element;
  own.live = true;
  clearTimeout(own.timer);
  own.timer = setTimeout(() => hideToastLine(line), ms || (actionLabel ? 6_000 : 4_500));
  drawToast();
}
function hideToastLine(line) {
  clearTimeout(toastLines[line].timer);
  toastLines[line].live = false;
  drawToast();
}
function drawToast() {
  const toast = $('#toast');
  const { failure, notice } = toastLines;
  const live = [failure, notice].filter(own => own.live);
  // The last line stays in place while the toast fades out. A line that stays is not touched: its button may hold the focus.
  if (live.length) for (const own of [failure, notice]) if (!own.live) own.element?.remove();
  if (failure.live && !failure.element.isConnected) toast.prepend(failure.element);
  if (notice.live && !notice.element.isConnected) toast.append(notice.element);
  const bottom = live.at(-1);
  if (bottom && bottom !== toastBottom) {
    if (toastBottom) bottom.settledAt = performance.now() + toastSettleMs;
    toastBottom = bottom;
  }
  toast.classList.toggle('is-visible', live.length > 0);
  toast.classList.toggle('has-action', live.some(own => own.element.querySelector('.toast-action')));
}

// The open account carries a caret: clicking it opens the account menu.
function accountCaret() {
  const caret = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  caret.setAttribute('viewBox', '0 0 24 24');
  caret.setAttribute('aria-hidden', 'true');
  caret.classList.add('account-caret');
  caret.innerHTML = '<path d="m7 10 5 5 5-5"/>';
  return caret;
}

function showCurrentEmail(emailAddress) {
  const element = $('#current-email');
  const visible = Boolean(emailAddress);
  const value = visible ? emailAddress : '';
  element.replaceChildren(value, ...(visible ? [accountCaret()] : []));
  element.title = visible ? `${value}: меню аккаунта` : '';
  element.classList.toggle('hidden', !visible);
}

function setMessage(text, kind = '') {
  if (kind === 'success') {
    if (text) showToast(text);
    text = '';
    kind = '';
  }
  message.textContent = text;
  message.dataset.raw = text; // the text as set: the page may show it translated
  message.classList.remove('error', 'success', 'loading');
  if (kind) message.classList.add(kind);
  // An error can be dismissed; the cross has no text, so message.textContent stays the error itself.
  if (kind === 'error' && text) {
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'message-close';
    close.setAttribute('aria-label', 'Закрыть');
    close.title = 'Закрыть';
    close.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';
    close.addEventListener('click', () => { shared.dismissedError = text; setMessage(''); });
    message.append(close);
  }
}

const messageText = () => message.dataset.raw ?? message.textContent;
function clearConnectionNotice() {
  const text = messageText();
  if (text === 'Failed to fetch' || text.includes('Нет связи с локальным сервером')) setMessage('');
}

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
const owlPrefs = { hoot: true, squeak: true, props: true, volume: 70, scene: true, debug: false, color: 'brown' };
try { Object.assign(owlPrefs, JSON.parse(localStorage.getItem(owlPrefsKey) || '{}')); } catch { }
// The «night» colouring became the eagle-owl.
if (owlPrefs.color === 'night' || !owlSpeciesByKey[owlPrefs.color]) owlPrefs.color = owlPrefs.color === 'night' ? 'eagle' : 'brown';
function applyOwlPrefs() {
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
function saveOwlPrefs() {
  try { localStorage.setItem(owlPrefsKey, JSON.stringify(owlPrefs)); } catch { }
  applyOwlPrefs();
  if (!shared.mailRefreshActive && !progressHideTimer) showIdleOwl();
  renderOwlLog();
}
// The owl hoots when a check brought new letters and when she is clicked (and as the volume preview); her lines are silent.
function playOwlHoot() {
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
function cellStepper(draw) {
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
const cellMode = () => document.documentElement.dataset.style === 'mono' && document.documentElement.dataset.owl !== 'off';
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
let lastProgress = null;
function renderProgress(progress) {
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

let progressHideTimer = 0;
// «⋯ → Сова → Показывать: Всегда»: between checks the owl dozes on the strip instead of the strip hiding.
// The owl strip stays between checks whenever the owl scene is on (the «Показывать» choice was dropped).
function owlAlwaysShown() {
  return owlPrefs.scene && document.documentElement.dataset.style === 'mono';
}
// The owl's line at rest carries the times of the checks: «Сова дремлет до 16:48 · проверено в 16:34».
function renderIdlePhase() {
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
function showIdleOwl() {
  const panel = $('#progress');
  if (shared.mailRefreshActive) return;
  if (!owlAlwaysShown()) { panel.classList.add('hidden'); panel.classList.remove('is-idle'); return; }
  panel.classList.remove('hidden', 'is-leaving', 'is-active', 'is-error', 'is-cancelled');
  panel.classList.add('is-idle');
  renderIdlePhase();
  if (cellMode()) setProgressCells(0, { reset: true }); else setProgressFill(0, '0%');
}
// Digits roll like a mechanical counter: each digit is a 0-9 strip shifted to the current value.
function setOdometer(element, value, { from } = {}) {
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
function setRollingText(element, text) {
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

// Escaped text with clickable links; links open in a new tab.
function linkifyText(value) {
  return linkifyParts(value).map(part => part.href
    ? `<a class="text-link" href="${escapeText(part.href)}" title="${escapeText(part.title)}"${part.href.startsWith('mailto:') ? '' : ' target="_blank" rel="noreferrer noopener"'}>${escapeText(part.label)}</a>`
    : escapeText(part.text)).join('');
}

// Summary on the card: links as in linkifyText(), and dates, times and amounts marked so the eye finds them.
// Month names of the interface language as they stand after a day number («14 January», «14. Januar», «14 de enero»).
const localMonths = [...new Set(Array.from({ length: 12 }, (_, month) => new Intl.DateTimeFormat(uiLocale(), { day: 'numeric', month: 'long' })
  .formatToParts(new Date(2026, month, 14)).find(part => part.type === 'month').value))].join('|');
const summaryFactPattern = new RegExp([
  String.raw`\b\d{1,2}(?:[–-]\d{1,2})?\s+(?:января|февраля|марта|апреля|мая|июня|июля|августа|сентября|октября|ноября|декабря)(?:\s+\d{4}(?:\s+года?)?)?`,
  String.raw`\b\d{1,2}\.?\s+(?:de\s+)?(?:${localMonths})(?:\s+(?:de\s+)?\d{4})?|\b(?:${localMonths})\s+\d{1,2}(?:,\s+\d{4})?\b`,
  String.raw`\b\d{1,2}\.\d{1,2}(?:\.\d{2,4})?\b`,
  String.raw`\b\d{1,2}:\d{2}\b`,
  String.raw`(?:€|\$|£)\s?\d[\d\s.,]*\d|\b\d[\d\s]*(?:[.,]\d+)?\s?(?:€|евро|EUR|USD|\$|₽|руб(?:\.|лей|ля)?)`
].join('|'), 'giu');
function summaryHtml(value) {
  return linkifyParts(value).map(part => part.href
    ? `<a class="text-link" href="${escapeText(part.href)}" title="${escapeText(part.title)}"${part.href.startsWith('mailto:') ? '' : ' target="_blank" rel="noreferrer noopener"'}>${escapeText(part.label)}</a>`
    : escapeText(part.text).replace(summaryFactPattern, match => `<mark class="fact">${match}</mark>`)).join('');
}

function escapeText(value) {
  return String(value || '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
}

const eventKinds = { deadline: 'Дедлайн', appointment: 'Запись', meeting: 'Встреча', reminder: 'Напоминание' };

function isoDate(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function capitalize(text) {
  return text ? text[0].toLocaleUpperCase(uiLocale()) + text.slice(1) : text;
}

// A new event is marked only briefly: from the moment this page first sees it as new.
const newEventMarkMs = 6_000;
const newEventSeenAt = new Map();
function newEventAge(event) {
  if (!event.isNew) return Infinity;
  const key = `${event.mail.id}|${event.date}|${event.title}`;
  if (!newEventSeenAt.has(key)) newEventSeenAt.set(key, Date.now());
  return Date.now() - newEventSeenAt.get(key);
}
// Continues a running CSS animation across re-renders and removes the mark when its time is up.
function markBriefly(element, className, age, durationMs, onEnd = () => element.classList.remove(className)) {
  if (age >= durationMs) return;
  element.classList.add(className);
  element.style.animationDelay = `${-age}ms`;
  setTimeout(onEnd, durationMs - age);
}

function renderCalendarEvent(event) {
  const date = new Date(`${event.date}T12:00:00`);
  const countdown = eventCountdown(event.date);
  const inGoogle = calendarSync.status === 'ok' && Boolean(calendarMatch(event.mail, event));
  const row = document.createElement('article');
  row.className = `calendar-event${inGoogle ? ' in-calendar' : ''}${countdown?.soon ? ' is-soon' : ''}`;
  row.dataset.category = categoryOf(event.mail);
  row.dataset.eventKey = eventRowKey(event.mail, event);
  const dateBlock = document.createElement('div');
  dateBlock.className = 'calendar-event-day';
  const dayNumber = document.createElement('strong');
  dayNumber.textContent = String(date.getDate());
  const weekday = document.createElement('span');
  weekday.textContent = new Intl.DateTimeFormat(uiLocale(), { weekday: 'short' }).format(date);
  dateBlock.append(dayNumber, weekday);
  const body = document.createElement('div');
  body.className = 'calendar-event-body';
  const title = document.createElement('p');
  title.className = 'calendar-event-title';
  const titleButton = document.createElement('button');
  titleButton.type = 'button';
  titleButton.className = 'calendar-event-open';
  titleButton.textContent = event.title;
  titleButton.title = tr('Показать письмо в списке');
  titleButton.addEventListener('click', () => openMailCard(event.mail.id));
  title.append(titleButton);
  const meta = document.createElement('p');
  meta.className = 'calendar-event-meta';
  if (countdown) {
    const badge = document.createElement('span');
    badge.className = 'event-countdown';
    badge.textContent = capitalize(countdown.label);
    meta.append(badge);
  }
  meta.append([tr(eventKinds[event.kind] || 'Событие'), event.mail.senderName].filter(Boolean).join(' · '));
  const age = newEventAge(event);
  if (age < newEventMarkMs) {
    const badge = document.createElement('span');
    badge.className = 'event-new-badge';
    // Inside the event title, which the page does not translate: translated here.
    badge.textContent = tr('Новое');
    title.append(badge);
    markBriefly(badge, 'is-fading', age, newEventMarkMs, () => badge.remove());
  }
  body.append(title, meta);
  if (!inGoogle) {
    const overlap = overlapLine();
    showOverlap(overlap, event.date, eventTimeText(event.mail, event));
    body.append(overlap);
  }
  const links = document.createElement('div');
  links.className = 'calendar-event-links';
  const calendarAction = renderCalendarAction(event.mail, event, 'calendar');
  if (calendarAction) links.append(calendarAction);
  if (event.location) {
    const mapLink = document.createElement('a');
    mapLink.className = 'calendar-event-location';
    mapLink.href = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(event.location)}`;
    mapLink.target = '_blank';
    mapLink.rel = 'noreferrer';
    mapLink.textContent = `На карте · ${event.location}`;
    links.append(mapLink);
  }
  if (links.childElementCount) body.append(links);
  const hideButton = document.createElement('button');
  hideButton.className = 'calendar-event-button calendar-event-hide';
  hideButton.type = 'button';
  hideButton.title = 'Скрыть из календаря';
  hideButton.setAttribute('aria-label', hideButton.title);
  hideButton.innerHTML = hideEventIcon;
  hideButton.addEventListener('click', clickEvent => void hideCalendarEvent(hideButton, event.mail, event, { byKeyboard: !clickEvent.detail }));
  const actions = document.createElement('div');
  actions.className = 'calendar-event-actions';
  actions.append(hideButton, eventMenuButton(event.mail, event));
  row.append(dateBlock, body, actions);
  // The whole row leads to the mail; its own links and buttons keep their actions.
  row.addEventListener('click', clickEvent => {
    if (clickEvent.target.closest('a, button')) return;
    openMailCard(event.mail.id);
  });
  return row;
}

// Ответы hide/restore/archive-read собраны из сохранённых данных и могут не знать прочитанность по Gmail.
// Answers to archive, trash and the like carry the saved letters without the read state, «can reply», «replied» and the
// one-time code: all are taken from what the page already knows. «Replied» never goes back, so a late answer cannot undo it.
// «Ответ не нужен» goes both ways: the server's value wins, but not over a mark just made here (`replyMarks`).
function withKnownReadStatus(list) {
  const known = new Map([...shared.allMessages, ...shared.hiddenMessages, ...shared.marketingMessages, ...shared.trashedMessages].map(item => [item.id, item]));
  return (list || []).map(item => ({ ...item, isRead: typeof item.isRead === 'boolean' ? item.isRead : known.get(item.id)?.isRead, canReply: typeof item.canReply === 'boolean' ? item.canReply : known.get(item.id)?.canReply, signInCode: item.signInCode ?? known.get(item.id)?.signInCode, replied: item.replied === true || known.get(item.id)?.replied === true, replyDismissed: replyMarks.get(item.id)?.dismissed ?? (typeof item.replyDismissed === 'boolean' ? item.replyDismissed : known.get(item.id)?.replyDismissed), senderEmail: item.senderEmail || known.get(item.id)?.senderEmail || '' }));
}

function findCard(id) {
  return [...document.querySelectorAll('.card[data-message-id]')].find(card => card.dataset.messageId === id);
}

// Mail being archived or trashed: id → 'archive' | 'trash'. It leaves the list as soon as its card has folded,
// and answers that arrive meanwhile (another deletion, a poll) must not bring it back.
const leavingIds = new Map();
const notLeaving = (list, kinds = ['archive', 'trash']) => list.filter(mail => !kinds.includes(leavingIds.get(mail.id)));
// The server's archive lacks mails whose archiving is still on the way; those already folded away stay in it,
// otherwise the archive counter steps back and forth with every answer.
function withPendingArchive(list) {
  const ids = new Set(list.map(mail => mail.id));
  const pending = shared.hiddenMessages.filter(mail => leavingIds.get(mail.id) === 'archive' && !ids.has(mail.id));
  return pending.length ? [...list, ...pending].sort((a, b) => String(b.date).localeCompare(String(a.date))) : list;
}
// Mails being brought back ('restore' in leavingIds: from the archive, or out of the trash by «Отменить»): already in
// their list ('messages', 'marketing' or 'hidden') even when an answer does not have them yet, and out of the other lists.
const restoringItems = new Map(); // id → { item, target }
const byDateDesc = (a, b) => String(b.date).localeCompare(String(a.date));
function withPendingRestore(list, target = 'messages') {
  const ids = new Set(list.map(mail => mail.id));
  const pending = [...restoringItems.values()].filter(entry => entry.target === target && leavingIds.get(entry.item.id) === 'restore' && !ids.has(entry.item.id)).map(entry => entry.item);
  return pending.length ? [...list, ...pending].sort(byDateDesc) : list;
}
const restoreTarget = item => item.marketing ? 'marketing' : 'messages';
// Attachments: id → the server's rough flag. Kept apart from the lists, because answers to archive, trash and the like
// come without it. The attachment list in the loaded details is exact and wins.
const attachFlags = new Map();
function hasAttachments(id) {
  const details = detailsById.get(id);
  return details?.status === 'ready' ? Boolean(details.data.attachments?.length) : attachFlags.get(id) === true;
}
// The lists from a server answer (or the local ones again), with everything still on its way kept where it is going.
function applyServerLists(result = {}) {
  const outOf = list => notLeaving(list, ['archive', 'trash', 'restore']);
  for (const list of [result.messages, result.hiddenMessages, result.marketingMessages, result.trashedMessages]) {
    for (const mail of list || []) if (typeof mail.attach === 'boolean') attachFlags.set(mail.id, mail.attach);
  }
  shared.allMessages = withKnownReadStatus(withPendingRestore(outOf(result.messages || shared.allMessages), 'messages'));
  shared.hiddenMessages = withKnownReadStatus(withPendingRestore(withPendingArchive(outOf(result.hiddenMessages || shared.hiddenMessages).concat()), 'hidden'));
  shared.marketingMessages = withKnownReadStatus(withPendingRestore(outOf(result.marketingMessages || shared.marketingMessages), 'marketing'));
  // The trash: without letters being brought back, with letters still on their way in (already folded away here).
  const trashedIds = new Set((result.trashedMessages || shared.trashedMessages).map(mail => mail.id));
  shared.trashedMessages = withKnownReadStatus([
    ...(result.trashedMessages || shared.trashedMessages).filter(mail => leavingIds.get(mail.id) !== 'restore'),
    ...shared.trashedMessages.filter(mail => leavingIds.get(mail.id) === 'trash' && !trashedIds.has(mail.id))
  ]).sort((a, b) => String(b.trashedAt).localeCompare(String(a.trashedAt)));
  // The server leaves muted senders out by itself; an answer sent before the mute, or a letter still on its way, does not.
  if (shared.mutedSenders.length) {
    const isMuted = mutedFilter(shared.mutedSenders);
    [shared.allMessages, shared.hiddenMessages, shared.marketingMessages, shared.trashedMessages] = [shared.allMessages, shared.hiddenMessages, shared.marketingMessages, shared.trashedMessages].map(list => list.filter(mail => !isMuted(mail)));
  }
  settleReplies();
}
// A done move stays in leavingIds for a while: answers to earlier requests come back out of order and still show the
// mail where it was, which then flashed back for a moment. «Отменить» replaces it at once.
// Each move marks the letter with its own token, so the timer of an earlier move never clears a later one of the same kind.
const leavingTokens = new Map();
function setLeaving(id, kind) {
  forgetFailedMove(id);
  const token = Symbol(kind);
  leavingIds.set(id, kind);
  leavingTokens.set(id, token);
  return token;
}
const ownsLeaving = (id, token) => leavingTokens.get(id) === token;
// The move is over: its mark stays a while against late answers, unless a newer move of the letter owns it already.
function releaseLeaving(id, token) {
  if (!ownsLeaving(id, token)) return;
  const kind = leavingIds.get(id);
  setTimeout(() => {
    if (leavingTokens.get(id) !== token) return;
    leavingTokens.delete(id);
    leavingIds.delete(id);
    if (kind === 'restore') restoringItems.delete(id);
  }, 30_000);
}
// While a card folds, a re-render would rebuild the list under it (a jump, a flash): it waits until the folding ends.
let collapsingCards = 0;
let renderAfterCollapse = false;
function renderSoon() {
  if (collapsingCards || outQueue.length) renderAfterCollapse = true;
  else render();
}
// Deleting or archiving several letters in a row: each card dims at once and the selection moves to the next letter,
// the list stays still, and half a second after the last one all dimmed cards fold away together.
const outQueue = [];
let outTimer = 0;
function nextLiveCard(card) {
  const live = [...cards.querySelectorAll('.card[data-message-id]')].filter(element => element === card || !element.classList.contains('is-out'));
  const index = live.indexOf(card);
  return live[index + 1] || live[index - 1] || null;
}
// The selection on a card that leaves the list goes to its neighbour.
function moveSelectionFrom(card) {
  if (card !== document.activeElement && !card.contains(document.activeElement) && card !== targetCard()) return;
  const next = nextLiveCard(card);
  // The last letter: the keys must not act on it a second time.
  if (!next) return card.blur();
  // No scrolling while the next letter is on screen: it moves up into the place of the folded ones by itself
  // (a scroll first made it two moves). Past the bottom edge the list scrolls just enough to show it.
  next.focus({ preventScroll: true });
  const rect = next.getBoundingClientRect();
  if (rect.bottom > window.innerHeight - 8 || rect.top < document.querySelector('main > header').getBoundingClientRect().bottom) next.scrollIntoView({ block: 'nearest', behavior: reducedMotion.matches ? 'auto' : 'smooth' });
}
// A whole batch (`moveSelection: false`) does not walk the selection through its own letters, which would scroll the list.
function sendOff(item, { moveSelection = true } = {}) {
  const card = findCard(item.id);
  if (card) {
    if (!moveSelection) {
      if (card.contains(document.activeElement)) document.activeElement.blur();
    } else moveSelectionFrom(card);
    card.classList.add('is-out');
    card.tabIndex = -1;
  }
  return new Promise(resolve => {
    outQueue.push({ item, resolve });
    clearTimeout(outTimer);
    outTimer = setTimeout(flushOut, 500);
  });
}
async function flushOut() {
  const batch = outQueue.splice(0);
  collapsingCards++;
  // Headings whose whole group goes fold along, and the heading that will open the list drops its top margin,
  // so the list after the re-render stands exactly where the folding left it.
  const goingIds = new Set(batch.map(({ item }) => item.id));
  const children = [...cards.children];
  const going = new Set(children.filter(element => goingIds.has(element.dataset?.messageId)));
  children.forEach((element, index) => {
    if (!element.classList.contains('day-group-title')) return;
    const group = [];
    for (let next = index + 1; next < children.length && !children[next].classList.contains('day-group-title'); next++) group.push(children[next]);
    if (group.length && group.every(card => going.has(card))) going.add(element);
  });
  // Sent-off letters already scrolled away above the header go at once, and the scroll is moved by the same amount,
  // so the letter in focus stays where it is; only the ones on screen fold.
  const viewTop = document.querySelector('main > header').getBoundingClientRect().bottom;
  const above = [...going].filter(element => element.getBoundingClientRect().bottom <= viewTop);
  if (above.length) {
    const anchor = children.find(element => !going.has(element) && element.getBoundingClientRect().bottom > viewTop);
    const before = anchor?.getBoundingClientRect().top;
    for (const element of above) { element.style.display = 'none'; going.delete(element); }
    if (anchor) window.scrollBy({ top: anchor.getBoundingClientRect().top - before, behavior: 'instant' });
  }
  // A sent-off letter half hidden under the header would fold whole and pull the list up under the header: its hidden
  // part goes at once (the box is cut to what shows) and the scroll moves back by as much, so nothing on screen moves.
  for (const element of going) {
    const rect = element.getBoundingClientRect();
    const hidden = Math.min(rect.bottom, viewTop) - rect.top;
    if (hidden <= 0.5 || rect.bottom <= viewTop) continue;
    const scale = rect.height / parseFloat(getComputedStyle(element).height) || 1;
    element.style.height = `${(rect.bottom - viewTop) / scale}px`;
    element.style.overflow = 'hidden';
    window.scrollBy({ top: -hidden, behavior: 'instant' });
  }
  // The longer the way the list has to close up, the longer it takes: 0.3 s for one letter, up to 0.7 s for a dozen.
  const distance = [...going].reduce((sum, element) => sum + element.offsetHeight + 10, 0);
  collapseMs = Math.round(Math.min(700, Math.max(300, 220 + distance * 0.22)));
  cards.style.setProperty('--collapse-dur', `${collapseMs}ms`);
  const firstStaying = children.find(element => !going.has(element));
  if (firstStaying?.classList.contains('day-group-title') && firstStaying !== children[0]) firstStaying.classList.add('is-first-now');
  await Promise.all([...going].map(element => (element.classList.contains('day-group-title') && !element.classList.contains('is-leaving') ? collapseCard(element) : element.classList.contains('card') ? collapseCard(element) : null)));
  // Out of the list (archived ones into the archive) right away; the server answers only bring the rest in sync.
  for (const { item } of batch) {
    const kind = leavingIds.get(item.id);
    if (kind === 'restore') {
      applyServerLists();
      continue;
    }
    shared.allMessages = shared.allMessages.filter(mail => mail.id !== item.id);
    shared.marketingMessages = shared.marketingMessages.filter(mail => mail.id !== item.id);
    if (kind === 'trash' && !shared.trashedMessages.some(mail => mail.id === item.id)) shared.trashedMessages = [{ ...item, trashedAt: new Date().toISOString(), trashedFrom: trashOrigins.get(item.id) || 'messages' }, ...shared.trashedMessages];
    if (kind === 'trash') shared.hiddenMessages = shared.hiddenMessages.filter(mail => mail.id !== item.id);
    else if (!shared.hiddenMessages.some(mail => mail.id === item.id)) shared.hiddenMessages = [...shared.hiddenMessages, item];
  }
  settleReplies();
  collapsingCards--;
  renderAfterCollapse = false;
  cards.style.removeProperty('--collapse-dur');
  collapseMs = 300;
  // The rebuilt list must stand exactly where the folded one stood: the letter in focus keeps its place on screen.
  const anchorId = document.activeElement?.closest?.('.card[data-message-id]')?.dataset.messageId;
  const anchorTop = anchorId ? findCard(anchorId)?.getBoundingClientRect().top : undefined;
  quietRender();
  const anchorAfter = anchorTop !== undefined ? findCard(anchorId)?.getBoundingClientRect().top : undefined;
  if (anchorAfter !== undefined && Math.abs(anchorAfter - anchorTop) > 0.5) window.scrollBy({ top: anchorAfter - anchorTop, behavior: 'instant' });
  for (const { resolve } of batch) resolve();
}
let collapseMs = 300;
function collapseCard(card) {
  if (!card?.isConnected || reducedMotion.matches) return Promise.resolve();
  collapsingCards++;
  return new Promise(resolve => {
    let finished = false;
    const done = () => {
      if (finished) return;
      finished = true;
      collapsingCards--;
      if (!collapsingCards && renderAfterCollapse) { renderAfterCollapse = false; render(); }
      resolve();
    };
    // The last card of a day group takes its heading along, so nothing jumps after the re-render.
    const heading = card.previousElementSibling;
    const lastInGroup = heading?.classList.contains('day-group-title') && !card.nextElementSibling?.classList.contains('card');
    const leaving = lastInGroup ? [card, heading] : [card];
    // The exact (fractional) height: offsetHeight rounds, and a dozen rounded cards pushed the list down a few pixels first.
    for (const element of leaving) element.style.height = getComputedStyle(element).height;
    card.getBoundingClientRect();
    for (const element of leaving) {
      element.classList.add('is-leaving');
      element.style.height = '0px';
    }
    card.addEventListener('transitionend', event => { if (event.propertyName === 'height') done(); });
    setTimeout(done, collapseMs + 220);
  });
}


// Requests about one mail go one after another: a return from the archive sent while its archiving still waits
// for the server would find nothing in the archive («Письмо больше не находится в архиве»).
const mailRequests = new Map();
function mailRequest(id, run) {
  const request = (mailRequests.get(id) || Promise.resolve()).catch(() => {}).then(run);
  mailRequests.set(id, request);
  request.catch(() => {}).finally(() => { if (mailRequests.get(id) === request) mailRequests.delete(id); });
  return request;
}
// The same request for many letters: the server takes one at a time, so each waits for the one before it (sent together,
// they would only meet each other's 409 until the retries run out). Every letter's place in its own queue is taken now.
// Someone else waiting for the server (a letter trashed meanwhile) is let through between two letters.
function mailRequestsInTurn(items, endpoint) {
  let before = Promise.resolve();
  return items.map(({ id }) => {
    const turn = before;
    const request = mailRequest(id, async () => {
      await turn;
      if (waitingForIdle) await new Promise(resolve => setTimeout(resolve, idleRetryMs));
      return apiWhenIdle(`/api/messages/${encodeURIComponent(id)}/${endpoint}`, { method: 'POST' });
    });
    before = request.then(() => {}, () => {});
    return request;
  });
}
// The server answers 409 while a refresh or another mail operation is running; wait and retry.
const idleRetryMs = 1_500;
let waitingForIdle = 0;
async function apiWhenIdle(url, options) {
  for (let attempt = 0; ; attempt++) {
    try { return await api(url, options); }
    catch (error) {
      if (error.status !== 409 || attempt >= 40) throw error;
      waitingForIdle++;
      await new Promise(resolve => setTimeout(resolve, idleRetryMs));
      waitingForIdle--;
    }
  }
}

// What happened to the mail's Google Calendar events, a sentence for the toast; a calendar error goes to the message bar.
function calendarNote(calendar) {
  if (!calendar) return '';
  if (calendar.error) setMessage(calendar.error, 'error');
  if (calendar.removed || calendar.restored) void loadCalendarSync();
  if (calendar.removed) return calendar.removed === 1 ? 'Событие удалено из Google Календаря.' : `Событий удалено из Google Календаря: ${calendar.removed}.`;
  if (calendar.restored) return calendar.restored === 1 ? 'Событие возвращено в Google Календарь.' : `Событий возвращено в Google Календарь: ${calendar.restored}.`;
  return '';
}

// Delete = Gmail Trash; the toast can bring the mail back.
// Like Apple Mail, the card leaves at once and the ones below move up while the request runs.
// Where each trashed letter came from: «Отменить» and «Вернуть» in «Удалённые» put it back there.
const trashOrigins = new Map();
// trashMail(), archiveMail() and the returns report a failure themselves and answer whether the letter has moved.
async function trashMail(item, { lead = '' } = {}) {
  const from = shared.hiddenMessages.some(mail => mail.id === item.id) ? 'hidden' : shared.marketingMessages.some(mail => mail.id === item.id) ? 'marketing' : 'messages';
  trashOrigins.set(item.id, from);
  forgetMoveNotice(item.id);
  const token = setLeaving(item.id, 'trash');
  shared.mailEpoch++;
  const request = mailRequest(item.id, () => apiWhenIdle(`/api/messages/${encodeURIComponent(item.id)}/trash`, { method: 'POST' })).then(result => ({ result }), error => ({ error }));
  const [{ result, error }] = await Promise.all([request, sendOff(item)]);
  if (error) { await failMoves('trash', [{ item, home: from, token }], error.message); return false; }
  releaseLeaving(item.id, token);
  shared.mailEpoch++;
  applyServerLists(result);
  syncRender();
  // Not when the letter has been moved again meanwhile: «Отменить» would undo the wrong move.
  if (ownsLeaving(item.id, token)) announceMove('trash', { item, target: from }, { lead, note: calendarNote(result.calendar) });
  return true;
}

const archiveHome = item => shared.marketingMessages.some(mail => mail.id === item.id) ? 'marketing' : 'messages';
async function archiveMail(item, text = '') {
  const home = archiveHome(item);
  forgetMoveNotice(item.id);
  const token = setLeaving(item.id, 'archive');
  shared.mailEpoch++;
  const request = mailRequest(item.id, () => apiWhenIdle(`/api/messages/${encodeURIComponent(item.id)}/hide`, { method: 'POST' })).then(result => ({ result }), error => ({ error }));
  const [{ result, error }] = await Promise.all([request, sendOff(item)]);
  if (error) { await failMoves('archive', [{ item, home, token }], error.message); return false; }
  releaseLeaving(item.id, token);
  shared.mailEpoch++;
  applyServerLists(result);
  syncRender();
  if (ownsLeaving(item.id, token)) announceMove('archive', { item, target: restoreTarget(item) }, { text, note: calendarNote(result.calendar) });
  return true;
}

// «Архивировать эти»: every letter is archived as by hand (with its calendar events), but the cards fold away together and
// one notice with one «Отменить» covers the batch. Letters the server refused come back to the list, and «Повторить»
// archives only them.
async function archiveMails(items) {
  const tokens = new Map();
  const homes = new Map();
  for (const item of items) {
    homes.set(item.id, archiveHome(item));
    forgetMoveNotice(item.id);
    tokens.set(item.id, setLeaving(item.id, 'archive'));
  }
  shared.mailEpoch++;
  const requests = mailRequestsInTurn(items, 'hide');
  await Promise.all(items.map(item => sendOff(item, { moveSelection: false })));
  const entries = [];
  let removed = 0;
  let calendarError = '';
  const failed = [];
  let reason = '';
  for (const [index, item] of items.entries()) {
    const token = tokens.get(item.id);
    try {
      const result = await requests[index];
      releaseLeaving(item.id, token);
      applyServerLists(result);
      removed += result.calendar?.removed || 0;
      calendarError ||= result.calendar?.error || '';
      entries.push({ item, target: restoreTarget(item) });
    } catch (error) {
      failed.push({ item, home: homes.get(item.id), token });
      reason = error.message;
    }
  }
  shared.mailEpoch++;
  syncRender();
  const note = calendarNote({ removed, error: calendarError });
  // A letter moved again meanwhile is not in the notice: «Отменить» would undo the wrong move.
  const moved = entries.filter(({ item }) => ownsLeaving(item.id, tokens.get(item.id)));
  if (moved.length) announceMove('archive', moved, { note });
  if (failed.length) await failMoves('archive', failed, reason);
}

// One letter returned from the «Архив» tab goes the way of archive and trash: it dims at once, the selection moves on,
// and the returned letters fold away together half a second after the last one.
async function restoreFromArchive(item, { endpoint = 'restore', target = restoreTarget(item) } = {}) {
  forgetMoveNotice(item.id);
  const token = setLeaving(item.id, 'restore');
  restoringItems.set(item.id, { item, target });
  shared.mailEpoch++;
  const request = mailRequest(item.id, () => apiWhenIdle(`/api/messages/${encodeURIComponent(item.id)}/${endpoint}`, { method: 'POST' })).then(result => ({ result }), error => ({ error }));
  const [{ result, error }] = await Promise.all([request, sendOff(item)]);
  if (error) {
    await failMoves(endpoint, [{ item, target, home: returnHome(endpoint), token }], error.message);
    return 0;
  }
  shared.mailEpoch++;
  releaseLeaving(item.id, token);
  applyServerLists(result);
  syncRender();
  if (result.calendar?.restored) void loadCalendarSync();
  if (result.calendar?.error) setMessage(result.calendar.error, 'error');
  if (ownsLeaving(item.id, token)) announceMove('restore', { item }, { note: calendarNote({ restored: result.calendar?.restored || 0 }) });
  return 1;
}

// Moves done one after another share one notice: «В архив перемещено писем: 5» with one «Отменить» that brings all
// five back (each letter used to replace the notice, so only the last one could be undone).
let moveNotice = null;
function announceMove(kind, moved, { text = '', lead = '', note = '' } = {}) {
  if (!moveNotice || moveNotice.kind !== kind || moveNotice.toast !== toastSeq || !toastLines.notice.live) moveNotice = { kind, entries: [] };
  moveNotice.entries.push(...[moved].flat());
  const notice = moveNotice;
  const n = notice.entries.length;
  const message = n === 1 && text ? text
    : kind === 'archive' ? (n === 1 ? 'Письмо перемещено в архив Gmail.' : `В архив перемещено писем: ${n}.`)
    : kind === 'trash' ? (n === 1 ? 'Письмо удалено в корзину Gmail.' : `В корзину удалено писем: ${n}.`)
    : n === 1 ? 'Письмо возвращено в список.' : `Возвращено писем: ${n}.`;
  // The letters are read at the click: one moved again since then (say, trashed from «Архив») is no longer undone here.
  const undo = kind === 'archive' ? () => returnMails(notice.entries, 'restore') : kind === 'trash' ? () => returnMails(notice.entries, 'untrash') : null;
  showToast(sentences(n === 1 ? lead : '', message, note), undo ? { actionLabel: 'Отменить', onAction: () => { moveNotice = null; void undo(); } } : {});
  moveNotice.toast = toastSeq;
}

// A letter moved again leaves the notice of its previous move.
function forgetMoveNotice(id) {
  if (moveNotice) moveNotice.entries = moveNotice.entries.filter(entry => entry.item.id !== id);
}

// Moves the server refused: the letters are back where they were, the reason is in the message bar and, as that may be
// scrolled away, in the toast with «Повторить». Failures that come while it is on screen are added to it.
// kind: 'archive' | 'trash' | 'restore' | 'untrash'; home: the list the letter was leaving; target: where a return puts it.
let failedMoves = null; // { entries: [{ kind, item, home, target }], reason, text }, or { entries: [], text } of «Архивировать прочитанные»
const returnHome = endpoint => endpoint === 'untrash' ? 'trash' : 'hidden';
const homeLists = { messages: () => shared.allMessages, marketing: () => shared.marketingMessages, hidden: () => shared.hiddenMessages, trash: () => shared.trashedMessages };
const atHome = ({ item, home }) => homeLists[home]().find(mail => mail.id === item.id);
async function failMoves(kind, moves, reason) {
  // A letter moved again meanwhile stays with its newer move, which reports for itself.
  const own = () => moves.filter(({ item, token }) => ownsLeaving(item.id, token));
  for (const { item, home, target } of own()) {
    leavingIds.delete(item.id);
    restoringItems.delete(item.id);
    putBack(item, home, target);
  }
  shared.mailEpoch++;
  syncRender();
  await loadSavedMessages();
  reportFailedMoves(kind, own(), reason);
}
// Without waiting for the server's lists: it may be the server that cannot be reached.
function putBack(item, home, target = 'messages') {
  const back = list => [item, ...list].sort(byDateDesc);
  const without = list => list.filter(mail => mail.id !== item.id);
  shared.allMessages = home === 'messages' ? back(without(shared.allMessages)) : without(shared.allMessages);
  shared.marketingMessages = home === 'marketing' ? back(without(shared.marketingMessages)) : without(shared.marketingMessages);
  shared.hiddenMessages = home === 'hidden' ? back(without(shared.hiddenMessages)) : without(shared.hiddenMessages);
  shared.trashedMessages = without(shared.trashedMessages);
  if (home === 'trash') shared.trashedMessages = [{ ...item, trashedAt: item.trashedAt || new Date().toISOString(), trashedFrom: target }, ...shared.trashedMessages].sort((a, b) => String(b.trashedAt).localeCompare(String(a.trashedAt)));
}
function reportFailedMoves(kind, moves, reason) {
  if (!moves.length) return setMessage(reason, 'error');
  if (!failedMoves?.entries.length || !toastLines.failure.live) failedMoves = { entries: [] };
  failedMoves.entries.push(...moves.map(({ item, home, target }) => ({ kind, item, home, target })));
  failedMoves.reason = reason || failedMoves.reason || '';
  // A letter that is no longer where it was cannot be moved again: then there is nothing to repeat.
  showFailure(failedMovesText(failedMoves), failedMoves.entries.some(atHome) ? retryFailedMoves : null);
}
function failedMovesText({ entries, reason }) {
  const n = entries.length;
  const kinds = new Set(entries.map(({ kind }) => kind === 'untrash' ? 'restore' : kind));
  const kind = kinds.size === 1 ? [...kinds][0] : '';
  if (kind === 'trash' && !reason) return `Не перемещено в корзину писем: ${n}.`;
  if (n === 1) return kind === 'archive' ? `Не удалось перенести письмо в архив: ${reason}` : kind === 'trash' ? `Не удалось удалить письмо в корзину: ${reason}` : `Не удалось вернуть письмо: ${reason}`;
  return kind === 'archive' ? `Не удалось перенести в архив писем: ${n}. ${reason}`
    : kind === 'trash' ? `Не удалось удалить в корзину писем: ${n}. ${reason}`
    : kind ? `Не удалось вернуть писем: ${n}. ${reason}` : `Не удалось переместить писем: ${n}. ${reason}`;
}
function showFailure(text, retry) {
  failedMoves.text = text;
  setMessage(text, 'error');
  showToast(text, { line: 'failure', ms: 10_000, ...(retry ? { actionLabel: 'Повторить', onAction: retry } : {}) });
}
// «Архивировать прочитанные» failed: the server picks the letters itself, so «Повторить» repeats the whole request.
function reportFailedAction(text, retry) {
  failedMoves = { entries: [] };
  showFailure(text, () => { dropFailure(); retry(); });
}
function dropFailure() {
  if (!failedMoves) return;
  if (messageText() === failedMoves.text) setMessage('');
  failedMoves = null;
  if (toastLines.failure.live) hideToastLine('failure');
}
// A new move of the letter replaces its failed one.
function forgetFailedMove(id) {
  if (!failedMoves?.entries.some(({ item }) => item.id === id)) return;
  failedMoves.entries = failedMoves.entries.filter(({ item }) => item.id !== id);
  if (!failedMoves.entries.length) return dropFailure();
  const text = failedMovesText(failedMoves);
  if (messageText() === failedMoves.text) setMessage(text, 'error');
  failedMoves.text = text;
  toastLines.failure.element.querySelector('span').textContent = text;
}
// The same moves of the same letters; one that has left its list meanwhile is left alone.
function retryFailedMoves() {
  const moves = (failedMoves?.entries || []).map(entry => ({ ...entry, item: atHome(entry) })).filter(({ item }) => item);
  dropFailure();
  const of = kind => moves.filter(entry => entry.kind === kind);
  const archive = of('archive').map(({ item }) => item);
  if (archive.length > 1) void archiveMails(archive);
  else if (archive.length) void archiveMail(archive[0]);
  // «Удалить все» in «Маркетинг» is one request; other letters go one by one, as they did.
  const mailings = of('trash').filter(({ home }) => home === 'marketing').map(({ item }) => item.id);
  if (mailings.length > 1) void trashAllMarketing(mailings);
  for (const { item, home } of of('trash')) if (home !== 'marketing' || mailings.length === 1) void trashMail(item);
  for (const endpoint of ['restore', 'untrash']) if (of(endpoint).length) void returnMails(of(endpoint), endpoint);
}

// «Отменить» after archive or trash: every letter is back on screen at once, the server is told one letter at a time.
async function returnMails(entries, endpoint, { silent = false } = {}) {
  const tokens = new Map();
  for (const entry of entries) {
    tokens.set(entry.item.id, setLeaving(entry.item.id, 'restore'));
    restoringItems.set(entry.item.id, entry);
  }
  shared.mailEpoch++;
  applyServerLists();
  syncList();
  let returned = 0;
  let calendarBack = 0;
  const failed = [];
  let reason = '';
  // Every request takes its place in its letter's queue right now: an archive or trash of the same letter done
  // meanwhile must reach the server after its return, not before.
  const requests = mailRequestsInTurn(entries.map(({ item }) => item), endpoint);
  for (const [index, { item, target }] of entries.entries()) {
    try {
      const result = await requests[index];
      releaseLeaving(item.id, tokens.get(item.id));
      applyServerLists(result);
      if (result.calendar?.error) setMessage(result.calendar.error, 'error');
      calendarBack += result.calendar?.restored || 0;
      returned++;
    } catch (error) {
      failed.push({ item, target, home: returnHome(endpoint), token: tokens.get(item.id) });
      reason = error.message;
    }
  }
  shared.mailEpoch++;
  syncRender();
  if (calendarBack) void loadCalendarSync();
  if (returned && !silent) showToast(sentences(returned === 1 ? (endpoint === 'untrash' ? 'Письмо возвращено из корзины.' : 'Письмо возвращено в список.') : `Возвращено писем: ${returned}.`, calendarNote({ restored: calendarBack })));
  if (failed.length) await failMoves(endpoint, failed, reason);
  return returned;
}

async function restoreMails(ids, { silent = false } = {}) {
  if (ids.length === 1 && !silent && ['archive', 'trash'].includes(shared.activeCategory) && findCard(ids[0]) && !reducedMotion.matches) {
    const item = getMailById(ids[0]);
    if (item && shared.activeCategory === 'trash') return restoreFromArchive(item, { endpoint: 'untrash', target: item.trashedFrom || 'messages' });
    if (item) return restoreFromArchive(item);
  }
  const entries = ids.map(id => shared.hiddenMessages.find(mail => mail.id === id)).filter(Boolean).map(item => ({ item, target: restoreTarget(item) }));
  return returnMails(entries, 'restore', { silent });
}

// «Скрыть из календаря»: one event leaves the grid, the list and the day popover. The letter, Gmail and Google Calendar
// stay as they are, so it can always come back: «Отменить» or «Скрытые события» under the list.
const hideEventIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12s3.3-6 9-6 9 6 9 6-3.3 6-9 6-9-6-9-6Z"/><circle cx="12" cy="12" r="2.6"/><path d="M4.5 19.5l15-15"/></svg>';
const eventRowKey = (mail, event) => `${mail.id}|${calendarEventKey(event)}`;
const findEventRow = key => [...document.querySelectorAll('#calendar-events .calendar-event')].find(row => row.dataset.eventKey === key);
function setHiddenEvents(marks) {
  const changed = JSON.stringify(marks) !== JSON.stringify(shared.hiddenEvents);
  shared.hiddenEvents = marks;
  return changed;
}
// Draws the calendar again after a change of the marks; a form open on another event stays, with what was typed in it.
// The open details follow in place, row by row: they keep the focus and their own form.
function redrawCalendar() {
  for (const row of document.querySelectorAll('.details-event')) row.dispatchEvent(new Event('hiddenchange'));
  const form = document.querySelector('#calendar-events .calendar-form');
  const key = form?.closest('.calendar-event')?.dataset.eventKey;
  const focused = form?.contains(document.activeElement) ? document.activeElement : null;
  renderCalendar();
  if (!key) return;
  findEventRow(key)?.querySelector('.calendar-event-body').append(form);
  if (form.isConnected) focused?.focus({ preventScroll: true });
}
// One request at a time: each answer carries all the marks, and a late one would bring back older ones.
let hiddenEventsQueue = Promise.resolve();
async function saveEventHidden(mail, { date, title, kind, location }, hidden) {
  const run = hiddenEventsQueue.then(async () => {
    shared.mailEpoch++;
    try {
      const result = await api('/api/hidden-events', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: mail.id, event: { date, title, kind, location }, hidden }), signal: AbortSignal.timeout(15_000) });
      setHiddenEvents(result.hiddenEvents);
    } finally { shared.mailEpoch++; }
  });
  hiddenEventsQueue = run.catch(() => {});
  await run;
  redrawCalendar();
}
// The eye in the letter's details: the row stays there, dimmed while its event is hidden, and the same button brings it back.
function addDetailsEye(row, mail, event) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'details-link details-event-eye';
  row.dataset.eventKey = eventRowKey(mail, event);
  const isHidden = () => isHiddenEvent(shared.hiddenEvents, mail.id, event);
  const sync = () => {
    const hidden = isHidden();
    row.classList.toggle('is-hidden-event', hidden);
    button.title = hidden ? 'Показать в календаре' : 'Скрыть из календаря';
    button.setAttribute('aria-label', hidden ? `Показать в календаре: ${event.title}` : 'Скрыть из календаря');
    if (hidden) button.textContent = 'Показать в календаре';
    else button.innerHTML = hideEventIcon;
  };
  sync();
  row.addEventListener('hiddenchange', sync);
  button.addEventListener('click', clickEvent => {
    const byKeyboard = !clickEvent.detail;
    void (isHidden() ? returnCalendarEvent(mail, event, { button, byKeyboard }) : hideCalendarEvent(button, mail, event, { byKeyboard }));
  });
  row.querySelector('.details-links').append(button);
}
// After a press in the details the keyboard stays on the same event; the card may have been drawn again meanwhile.
function settleDetailsEye(button, mail, event, byKeyboard) {
  button.disabled = false;
  if (!byKeyboard || (document.activeElement && document.activeElement !== document.body)) return;
  const row = [...document.querySelectorAll('.details-event')].find(item => item.dataset.eventKey === eventRowKey(mail, event));
  row?.querySelector('.details-event-eye')?.focus({ preventScroll: true });
}
async function hideCalendarEvent(button, mail, event, { byKeyboard = false } = {}) {
  const popoverDate = button.closest('.day-popover')?.dataset.date;
  const eyes = () => [...document.querySelectorAll(popoverDate ? '.day-popover-hide' : '.calendar-event-hide')];
  const index = eyes().indexOf(button);
  button.disabled = true;
  try { await saveEventHidden(mail, event, true); }
  catch (error) {
    button.disabled = false;
    if (byKeyboard) button.focus();
    setMessage(error.message, 'error');
    return;
  }
  // Only the row goes: the times typed for the other events of the day stay.
  if (shared.dayPopover) {
    for (const row of shared.dayPopover.querySelectorAll('.day-popover-event')) if (row.dataset.eventKey === eventRowKey(mail, event)) row.remove();
    if (shared.dayPopover.querySelector('.day-popover-event')) placeDayPopover();
    else closeDayPopover();
  }
  const inGoogle = calendarSync.status === 'ok' && Boolean(calendarMatch(mail, event));
  showToast(sentences('Событие скрыто из календаря, письмо осталось в списке.', inGoogle ? 'В Google Календаре событие остаётся.' : ''), { actionLabel: 'Отменить', onAction: () => void returnCalendarEvent(mail, event) });
  if (button.classList.contains('details-event-eye')) return settleDetailsEye(button, mail, event, byKeyboard);
  // The pressed button is gone: the keyboard goes on from the next event.
  if (!byKeyboard || (document.activeElement && document.activeElement !== document.body)) return;
  const next = eyes()[index] || eyes().at(-1) || document.querySelector(popoverDate ? `.calendar-day[data-date="${popoverDate}"]` : '.hidden-events-toggle');
  next?.focus({ preventScroll: true });
}
async function returnCalendarEvent(mail, event, { button = null, byKeyboard = false } = {}) {
  if (button) button.disabled = true;
  try { await saveEventHidden(mail, event, false); }
  catch (error) {
    if (button) button.disabled = false;
    if (byKeyboard) button?.focus();
    setMessage(error.message, 'error');
    return;
  }
  showToast('Событие снова в календаре.');
  if (button?.classList.contains('details-event-eye')) return settleDetailsEye(button, mail, event, byKeyboard);
  if (byKeyboard) (document.querySelector('.hidden-events-toggle') || findEventRow(eventRowKey(mail, event))?.querySelector('.calendar-event-hide'))?.focus({ preventScroll: true });
}
// «Скрытые события: N» under the list, for the same category and days as the list; a press opens them.
function renderHiddenEvents(hidden) {
  const section = document.createElement('div');
  section.className = 'hidden-events';
  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'hidden-events-toggle';
  toggle.setAttribute('aria-controls', 'hidden-events-list');
  toggle.innerHTML = '<span></span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>';
  toggle.querySelector('span').textContent = `Скрытые события: ${hidden.length}`;
  const list = document.createElement('ul');
  list.id = 'hidden-events-list';
  list.className = 'hidden-events-list';
  const setOpen = open => {
    shared.hiddenEventsOpen = open;
    toggle.setAttribute('aria-expanded', String(open));
    list.hidden = !open;
  };
  setOpen(shared.hiddenEventsOpen);
  toggle.addEventListener('click', () => setOpen(!shared.hiddenEventsOpen));
  for (const { mail, event } of hidden) {
    const row = document.createElement('li');
    row.className = 'hidden-event';
    // The letter's own words: left untranslated (see `untranslated`).
    const text = document.createElement('span');
    text.className = 'hidden-event-text';
    const meta = document.createElement('span');
    meta.className = 'hidden-event-meta';
    meta.textContent = [new Intl.DateTimeFormat(uiLocale(), { day: 'numeric', month: 'short' }).format(new Date(`${event.date}T12:00:00`)), mail.senderName].filter(Boolean).join(' · ');
    text.append(event.title, meta);
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'link-button';
    button.textContent = 'Показать в календаре';
    button.setAttribute('aria-label', `Показать в календаре: ${event.title}`);
    button.addEventListener('click', clickEvent => void returnCalendarEvent(mail, event, { button, byKeyboard: !clickEvent.detail }));
    row.append(text, button);
    list.append(row);
  }
  section.append(toggle, list);
  return section;
}

// Google Calendar sync: which events from mail are already in the primary calendar, and quick adding.
let calendarSync = { status: 'unknown', matches: {}, busy: [] };
const calendarKey = (mail, event) => `${mail.id}|${event.date}|${event.title}`;
const calendarMatch = (mail, event) => calendarSync.matches[calendarKey(mail, event)];

async function loadCalendarSync() {
  try {
    const result = await api('/api/calendar/match', { signal: AbortSignal.timeout(20_000) });
    const changed = JSON.stringify(result) !== JSON.stringify(calendarSync);
    const sameEvents = JSON.stringify([result.status, result.matches || {}]) === JSON.stringify([calendarSync.status, calendarSync.matches]);
    calendarSync = { status: result.status, matches: result.matches || {}, enableUrl: result.enableUrl, busy: result.busy || [], covered: result.covered };
    if (!changed) return;
    // Only the busy entries changed: an open form keeps what was typed and gets a fresh line; the list follows on «Отмена».
    const forms = document.querySelectorAll('.calendar-form');
    if (sameEvents && forms.length) { forms.forEach(form => form.dispatchEvent(new Event('busychange'))); return; }
    renderCalendar();
    refreshExpandedDetails();
  } catch { }
}

// «Пересекается: Стоматолог, 10:00–11:00» for an event that is not in the calendar yet; hidden when there is no time, no
// overlap or no calendar access. Calendar titles are other people's text: set as text and never translated.
function overlapLine() {
  const line = document.createElement('p');
  line.className = 'calendar-overlap';
  line.hidden = true;
  return line;
}
function showOverlap(line, date, time) {
  const found = calendarSync.status === 'ok' ? calendarOverlaps({ date, time }, calendarSync.busy, calendarSync.covered) : [];
  line.hidden = !found.length;
  line.replaceChildren();
  if (!found.length) return;
  const list = document.createElement('span');
  list.className = 'calendar-overlap-list';
  list.textContent = found.slice(0, 3).map(item => `${item.title || tr('Без названия')}, ${busyTimeText(item)}`).join('; ');
  line.append('Пересекается: ', list);
  if (found.length > 3) line.append(` и ещё ${found.length - 3}`);
}

function refreshExpandedDetails() {
  for (const id of expandedIds) { const card = findCard(id); if (card) fillDetails(card); }
}

function calendarSyncHint() {
  if (calendarSync.status !== 'no-scope' && calendarSync.status !== 'api-disabled') return null;
  const hint = document.createElement('p');
  hint.className = 'calendar-sync-hint';
  const link = document.createElement('a');
  link.target = '_blank';
  link.rel = 'noreferrer';
  if (calendarSync.status === 'api-disabled') {
    hint.append('Чтобы сверять события с Google Календарём, ');
    link.href = calendarSync.enableUrl;
    link.textContent = 'включите Google Calendar API';
    hint.append(link, ' и обновите страницу.');
  } else {
    hint.append('Чтобы видеть, какие события уже в Google Календаре, ');
    link.href = '/auth/start?account=new';
    link.removeAttribute('target');
    link.textContent = 'обновите доступ Google';
    hint.append(link, '.');
  }
  return hint;
}

// "✓ В календаре" for a matched event, "Добавить в календарь" when sync works, the prefilled Google link otherwise.
function renderCalendarAction(mail, event, place) {
  const match = calendarSync.status === 'ok' ? calendarMatch(mail, event) : null;
  const linkClass = place === 'details' ? 'details-link' : '';
  if (match) {
    const synced = document.createElement('a');
    synced.className = `${linkClass} calendar-synced`.trim();
    synced.href = match.htmlLink || 'https://calendar.google.com/';
    synced.target = '_blank';
    synced.rel = 'noreferrer';
    synced.title = 'Событие уже есть в Google Календаре: открыть';
    synced.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg><span>В календаре</span>';
    return synced;
  }
  if (calendarSync.status === 'ok') {
    const add = document.createElement('button');
    add.type = 'button';
    add.className = `${linkClass} calendar-add ${place === 'details' ? 'is-primary' : 'is-primary'}`.trim();
    add.textContent = 'Добавить в календарь';
    add.addEventListener('click', clickEvent => { clickEvent.stopPropagation(); openCalendarForm(add, mail, event); });
    return add;
  }
  // With an app password (or while that is not known yet) Google gets the title, date, time and place, no text of the letter.
  const mailOnly = !shared.gmailStatus || shared.gmailStatus.method === 'password';
  const url = googleCalendarUrl(event, { time: eventTimeText(mail, event), details: mailOnly ? '' : [mail.headline, mail.summary, mail.viewUrl ? `Письмо: ${gmailUrl(mail.viewUrl)}` : ''].filter(Boolean).join('\n\n') });
  if (!url) return null;
  const link = document.createElement('a');
  link.className = `${linkClass} is-primary`.trim();
  link.href = url;
  link.target = '_blank';
  link.rel = 'noreferrer';
  link.title = 'Открыть Google Календарь с заполненным событием';
  link.textContent = shared.gmailStatus?.method === 'password' ? 'Открыть в Google Календаре' : 'В Google Календарь';
  return link;
}

function fillCalendarSlots(container, mail) {
  if (!mail) return;
  const events = [...(mail.events || [])].sort((a, b) => a.date.localeCompare(b.date));
  for (const slot of container.querySelectorAll('.calendar-action-slot')) {
    const action = renderCalendarAction(mail, events[Number(slot.dataset.eventIndex)], 'details');
    slot.replaceWith(action || '');
  }
  // Only for letters whose events the calendar shows: not in «Архив», «Удалённые» and «Маркетинг».
  if (!shared.allMessages.some(item => item.id === mail.id)) return;
  container.querySelectorAll('.details-event').forEach((row, index) => addDetailsEye(row, mail, events[index]));
}

// The time comes from the event title, the headline, or the summary only when it names exactly one time.
// Every time the letter names (title, headline, summary), in order and without repeats — for the form's choices.
function letterTimes(mail, event) {
  const pad = value => String(value).padStart(2, '0');
  const found = [event.title, mail.headline, mail.summary].flatMap(text => [...String(text || '').matchAll(/(?:^|[^\d:])([01]?\d|2[0-3]):([0-5]\d)(?![\d:])/g)].map(match => `${pad(match[1])}:${match[2]}`));
  return [...new Set(found)];
}
function eventTimeText(mail, event) {
  const summaryTimes = String(mail.summary || '').match(/(?:^|[^\d:])(?:[01]?\d|2[0-3]):[0-5]\d(?![\d:])/g) || [];
  const time = extractEventTime(event.title) || extractEventTime(mail.headline) || (summaryTimes.length === 1 ? extractEventTime(mail.summary) : null);
  const pad = value => String(value).padStart(2, '0');
  return time ? `${pad(time.hours)}:${pad(time.minutes)}` : '';
}

// Creates the event in the primary calendar; the toast can take it back.
async function createCalendarEvent(mail, event, values) {
  const created = await api('/api/calendar/events', { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(20_000), body: JSON.stringify({
    ...values,
    description: [mail.headline, mail.summary, mail.viewUrl ? `Письмо: ${gmailUrl(mail.viewUrl)}` : ''].filter(Boolean).join('\n\n'),
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone
  }) });
  const key = calendarKey(mail, event);
  calendarSync.matches[key] = { id: created.id, htmlLink: created.htmlLink };
  // The new event takes time too: other letters see it before the next calendar read.
  if (values.time) {
    const start = new Date(`${values.date}T${values.time}`);
    calendarSync.busy = [...calendarSync.busy, { id: created.id, title: values.title, start: start.toISOString(), end: new Date(start.getTime() + 3_600_000).toISOString() }];
  }
  renderCalendar();
  refreshExpandedDetails();
  showToast(`«${values.title}» добавлено в Google Календарь.`, { actionLabel: 'Отменить', onAction: async () => {
    try {
      await api(`/api/calendar/events/${encodeURIComponent(created.id)}/delete`, { method: 'POST' });
      delete calendarSync.matches[key];
      calendarSync.busy = calendarSync.busy.filter(item => item.id !== created.id);
      renderCalendar();
      refreshExpandedDetails();
      showToast('Событие убрано из календаря.');
    } catch (error) { setMessage(error.message, 'error'); }
  } });
}

// Inline confirmation: the event can be corrected before it goes to the calendar.
function openCalendarForm(anchor, mail, event) {
  const host = anchor.closest('.calendar-event-body, .details-event-body');
  host.querySelector('.calendar-form')?.remove();
  const time = eventTimeText(mail, event);
  const form = document.createElement('form');
  form.className = 'calendar-form';
  form.innerHTML = `<label>Название<input name="title" required maxlength="200"></label>
    <div class="calendar-form-row"><label>Дата<input name="date" type="date" required></label><label>Время<input name="time" type="time"></label></div>
    <p class="calendar-form-times" hidden></p>
    <label>Место<input name="location" maxlength="300" placeholder="Необязательно"></label>
    <p class="calendar-form-note">Без времени событие будет на весь день. Добавится в основной календарь ${escapeText(shared.currentEmail || '')}.</p>
    <div class="calendar-form-actions"><button type="button" class="secondary" data-cancel>Отмена</button><button type="submit">Добавить в календарь</button></div>`;
  form.elements.title.value = event.title;
  form.elements.date.value = event.date;
  if (time) form.elements.time.value = time;
  // The line follows the fields: a changed date or time is checked at once.
  const overlap = overlapLine();
  overlap.setAttribute('role', 'status');
  form.querySelector('.calendar-form-times').after(overlap);
  const updateOverlap = () => showOverlap(overlap, form.elements.date.value, form.elements.time.value);
  form.elements.date.addEventListener('input', updateOverlap);
  form.elements.time.addEventListener('input', updateOverlap);
  form.addEventListener('busychange', updateOverlap);
  updateOverlap();
  // Several times in the letter («в 12:00 или 16:30»): none is guessed, each is a one-click choice under the field.
  const times = letterTimes(mail, event);
  if (!time && times.length > 1) {
    const choices = form.querySelector('.calendar-form-times');
    choices.hidden = false;
    choices.append('Из письма:', ...times.map(value => Object.assign(document.createElement('button'), { type: 'button', className: 'calendar-time-choice', textContent: value })));
    choices.addEventListener('click', clickEvent => {
      const choice = clickEvent.target.closest('.calendar-time-choice');
      if (!choice) return;
      form.elements.time.value = choice.textContent;
      choices.querySelectorAll('.calendar-time-choice').forEach(button => button.setAttribute('aria-pressed', String(button === choice)));
      updateOverlap();
    });
  }
  form.elements.location.value = event.location || '';
  form.addEventListener('click', clickEvent => clickEvent.stopPropagation());
  const close = () => {
    form.remove();
    if (!document.querySelector('.calendar-form')) renderCalendar();
  };
  form.querySelector('[data-cancel]').addEventListener('click', close);
  // Esc closes the form only, not whatever else is open on the page.
  form.addEventListener('keydown', keyEvent => {
    if (keyEvent.key !== 'Escape') return;
    keyEvent.stopPropagation();
    close();
    // In the letter's details the button is still there; the list of events has just been drawn again.
    if (anchor.isConnected) anchor.focus();
  });
  form.addEventListener('submit', async submitEvent => {
    submitEvent.preventDefault();
    const submit = form.querySelector('button[type=submit]');
    submit.disabled = true;
    try {
      await createCalendarEvent(mail, event, { title: form.elements.title.value, date: form.elements.date.value, time: form.elements.time.value, location: form.elements.location.value });
    } catch (error) {
      setMessage(error.message, 'error');
      submit.disabled = false;
    }
  });
  host.append(form);
  form.elements.title.focus();
}

// «⋯» at an event: what can be done with its whole letter, in words. One menu for «Ближайшие события» and the day popover.
const archiveMailIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16l1 4H3l1-4Z"/><path d="M5 9v10h14V9"/><path d="M9 13h6"/></svg>';
const restoreMailIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16l1 4H3l1-4Z"/><path d="M5 9v10h14V9"/><path d="m9 14 3 3 3-3"/><path d="M12 12v5"/></svg>';
const trashMailIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16"/><path d="M9 7V4.5h6V7"/><path d="M6.5 7l1 12.5h9l1-12.5"/><path d="M10 11v5M14 11v5"/></svg>';
const eventMenu = $('#event-menu');
eventMenu.innerHTML = `<button class="menu-item" type="button" role="menuitem" tabindex="-1" data-action="archive">${archiveMailIcon}<span>Переместить письмо в архив</span></button>
  <button class="menu-item is-danger" type="button" role="menuitem" tabindex="-1" data-action="trash">${trashMailIcon}<span>Удалить письмо в корзину Gmail</span></button>`;
let openedEventMenu = null; // { mail, key, inPopover, anchor }
function eventMenuButton(mail, event, { inPopover = false } = {}) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = `${inPopover ? 'day-popover-button' : 'calendar-event-button'} event-more`;
  button.title = 'Действия с письмом';
  button.setAttribute('aria-label', button.title);
  button.setAttribute('aria-haspopup', 'menu');
  button.setAttribute('aria-expanded', 'false');
  button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="19" cy="12" r="1.4"/></svg>';
  button.addEventListener('click', () => {
    if (openedEventMenu?.anchor === button) return closeEventMenu();
    closeEventMenu();
    openedEventMenu = { mail, key: eventRowKey(mail, event), inPopover, anchor: button };
    button.setAttribute('aria-expanded', 'true');
    eventMenu.classList.remove('hidden');
    placeEventMenu();
    eventMenu.querySelector('.menu-item').focus({ preventScroll: true });
  });
  return button;
}
function placeEventMenu() {
  const rect = openedEventMenu.anchor.getBoundingClientRect();
  const { offsetWidth: width, offsetHeight: height } = eventMenu;
  const below = rect.bottom + 6 + height <= innerHeight - 8;
  eventMenu.style.left = `${Math.max(8, Math.min(rect.right - width, innerWidth - width - 8))}px`;
  eventMenu.style.top = `${below ? rect.bottom + 6 : Math.max(8, rect.top - 6 - height)}px`;
}
// The focus goes back to «⋯», unless a click has already taken it elsewhere.
function closeEventMenu() {
  if (!openedEventMenu) return;
  const { anchor } = openedEventMenu;
  const focused = eventMenu.contains(document.activeElement);
  openedEventMenu = null;
  eventMenu.classList.add('hidden');
  anchor.setAttribute('aria-expanded', 'false');
  if (focused) anchor.focus({ preventScroll: true });
}
// The calendar is drawn again after a check: an open menu moves to the new button of its event, or closes without one.
function syncEventMenu() {
  if (!openedEventMenu) return;
  const { key, inPopover, anchor } = openedEventMenu;
  if (!anchor.isConnected) {
    const row = inPopover ? [...(shared.dayPopover?.querySelectorAll('.day-popover-event') || [])].find(item => item.dataset.eventKey === key) : findEventRow(key);
    const button = row?.querySelector('.event-more');
    if (!button) return closeEventMenu();
    button.setAttribute('aria-expanded', 'true');
    openedEventMenu.anchor = button;
  }
  placeEventMenu();
}
eventMenu.addEventListener('click', async event => {
  event.stopPropagation(); // The day popover under the menu stays open.
  const action = event.target.closest('.menu-item')?.dataset.action;
  if (!action || !openedEventMenu) return;
  const { mail, inPopover, anchor } = openedEventMenu;
  closeEventMenu();
  anchor.disabled = true;
  const done = action === 'trash' ? await trashMail(mail) : await archiveMail(mail, 'Письмо перемещено в архив Gmail, а его события удалены из календаря Mail Radar.');
  if (!done) anchor.disabled = false;
  else if (inPopover) renderDayPopover();
});
// In the capture phase: clicks inside the day popover do not bubble, and Escape must close only the menu, not the popover.
document.addEventListener('click', event => {
  if (openedEventMenu && !eventMenu.contains(event.target) && !openedEventMenu.anchor.contains(event.target)) closeEventMenu();
}, true);
document.addEventListener('keydown', event => {
  if (!openedEventMenu) return;
  if (event.key === 'Escape') {
    event.stopPropagation();
    const { anchor } = openedEventMenu;
    closeEventMenu();
    anchor.focus({ preventScroll: true });
    return;
  }
  if (event.key === 'Tab') return closeEventMenu(); // Tab goes on from «⋯».
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  const items = [...eventMenu.querySelectorAll('.menu-item')];
  const index = items.indexOf(document.activeElement);
  const next = { ArrowDown: (index + 1) % items.length, ArrowUp: index > 0 ? index - 1 : items.length - 1, Home: 0, End: items.length - 1 }[event.key];
  if (next === undefined) return;
  event.preventDefault();
  event.stopPropagation();
  items[next].focus();
}, true);
addEventListener('resize', closeEventMenu);
// Capture: the event list and the day popover scroll inside the page.
addEventListener('scroll', event => { if (openedEventMenu && event.target.contains?.(openedEventMenu.anchor)) closeEventMenu(); }, { capture: true, passive: true });

// Quick actions for one day: each event of the day with «Добавить в календарь» (no form), the eye and «⋯».
function closeDayPopover() {
  shared.dayPopover?.remove();
  shared.dayPopover = null;
  syncEventMenu();
}

function dayEvents(date) {
  return splitHiddenEvents(calendarMessages(), shared.hiddenEvents).shown.filter(({ event }) => event.date === date);
}

function placeDayPopover() {
  if (!shared.dayPopover) return;
  const anchor = document.querySelector(`.calendar-day[data-date="${shared.dayPopover.dataset.date}"]`);
  if (!anchor) return closeDayPopover();
  const rect = anchor.getBoundingClientRect();
  const width = shared.dayPopover.offsetWidth;
  const left = Math.min(Math.max(16, rect.left + rect.width / 2 - width / 2), window.innerWidth - width - 16);
  const below = rect.bottom + 8 + shared.dayPopover.offsetHeight <= window.innerHeight - 8;
  shared.dayPopover.style.left = `${left}px`;
  shared.dayPopover.style.top = `${below ? rect.bottom + 8 : Math.max(8, rect.top - 8 - shared.dayPopover.offsetHeight)}px`;
}

function renderDayPopover() {
  if (!shared.dayPopover) return;
  const date = shared.dayPopover.dataset.date;
  const items = dayEvents(date);
  if (!items.length) return closeDayPopover();
  const heading = new Intl.DateTimeFormat(uiLocale(), { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(`${date}T12:00:00`));
  shared.dayPopover.replaceChildren();
  const title = document.createElement('p');
  title.className = 'day-popover-title';
  title.textContent = capitalize(heading);
  shared.dayPopover.append(title);
  for (const { mail, event } of items) {
    const row = document.createElement('div');
    const inGoogle = calendarSync.status === 'ok' && Boolean(calendarMatch(mail, event));
    row.className = `day-popover-event${inGoogle ? ' in-calendar' : ''}`;
    row.dataset.eventKey = eventRowKey(mail, event);
    // Layout: the title with the eye and «⋯» on top, then the controls: time, «Весь день», «Добавить в календарь».
    const name = document.createElement('strong');
    name.className = 'day-popover-name';
    name.textContent = event.title;
    const controls = document.createElement('div');
    controls.className = 'day-popover-controls';
    // Before adding, the time can be corrected right here; empty means an all-day event.
    let timeInput = null;
    const overlap = overlapLine();
    if (calendarSync.status === 'ok' && !inGoogle) {
      timeInput = document.createElement('input');
      timeInput.type = 'time';
      timeInput.className = 'day-popover-time';
      timeInput.value = eventTimeText(mail, event);
      timeInput.setAttribute('aria-label', `Время события «${event.title}»`);
      timeInput.title = 'Время события в календаре';
      // «Весь день» switches the time off; it starts on when the mail names no time.
      const allDay = document.createElement('button');
      allDay.type = 'button';
      allDay.className = 'day-popover-allday';
      allDay.textContent = 'Весь день';
      const setAllDay = on => {
        allDay.setAttribute('aria-pressed', String(on));
        timeInput.disabled = on;
        timeInput.hidden = on;
      };
      setAllDay(!timeInput.value);
      overlap.setAttribute('role', 'status');
      const updateOverlap = () => showOverlap(overlap, event.date, timeInput.disabled ? '' : timeInput.value);
      updateOverlap();
      timeInput.addEventListener('input', () => { updateOverlap(); placeDayPopover(); });
      allDay.addEventListener('click', () => {
        const on = allDay.getAttribute('aria-pressed') !== 'true';
        setAllDay(on);
        if (!on) {
          timeInput.value ||= eventTimeText(mail, event) || '09:00';
          timeInput.focus();
        }
        updateOverlap();
        placeDayPopover();
      });
      controls.append(timeInput, allDay);
    } else {
      const meta = document.createElement('span');
      meta.className = 'day-popover-meta';
      meta.textContent = [eventTimeText(mail, event), inGoogle ? 'в Google Календаре' : ''].filter(Boolean).join(' · ');
      controls.append(meta);
    }
    if (calendarSync.status === 'ok' && !inGoogle) {
      const action = document.createElement('button');
      action.type = 'button';
      action.className = 'day-popover-add';
      action.textContent = 'Добавить в календарь';
      action.title = 'Добавить в Google Календарь';
      action.addEventListener('click', async () => {
        action.disabled = true;
        try {
          await createCalendarEvent(mail, event, { title: event.title, date: event.date, time: timeInput && !timeInput.disabled ? timeInput.value : '', location: event.location || '' });
          renderDayPopover();
        } catch (error) {
          setMessage(error.message, 'error');
          action.disabled = false;
        }
      });
      controls.append(action);
    } else if (shared.gmailStatus?.method === 'password') {
      const link = renderCalendarAction(mail, event, 'popover');
      if (link) { link.className = 'details-link is-primary'; controls.append(link); }
    }
    const hide = document.createElement('button');
    hide.type = 'button';
    hide.className = 'day-popover-button day-popover-hide';
    hide.title = 'Скрыть из календаря';
    hide.setAttribute('aria-label', hide.title);
    hide.innerHTML = hideEventIcon;
    hide.addEventListener('click', clickEvent => void hideCalendarEvent(hide, mail, event, { byKeyboard: !clickEvent.detail }));
    const actions = document.createElement('div');
    actions.className = 'day-popover-actions';
    actions.append(hide, eventMenuButton(mail, event, { inPopover: true }));
    row.append(name, actions, controls, overlap);
    shared.dayPopover.append(row);
  }
  placeDayPopover();
  syncEventMenu();
}

// Likes and dislikes (feedback.js) of what Mail Radar says by itself: facts of the day, the owl, the mouse. The server keeps
// them, and the page knows them too: a rejected text is gone at once, and the next one is picked by weight.
let feedback = feedbackStore(null);
let feedbackTotal = 0; // of all accounts, for «Очистить оценки»
let feedbackAccount = ''; // the account the owl's facts about the mail belong to
let feedbackChanges = 0;
let ratingQueue = Promise.resolve(); // one request at a time: the last press is also the last one on the server
const savedRatings = new Map(); // what the server has for the texts rated on this page
async function loadFeedback(account = feedbackAccount) {
  feedbackAccount = account;
  await ratingQueue;
  const changes = feedbackChanges;
  try {
    const response = await fetch(`/api/feedback${account ? `?account=${encodeURIComponent(account)}` : ''}`);
    const data = response.ok ? await response.json() : null;
    if (!data?.ratings || account !== feedbackAccount) return;
    // Something was rated meanwhile: this answer is already old.
    if (changes !== feedbackChanges) return void loadFeedback();
    feedback = feedbackStore(data);
    feedbackTotal = data.total || 0;
    savedRatings.clear();
    feedbackChanged();
  } catch { }
}
// A target is a rated text: { source, text, topic, lang, account, builtIn }.
const isAllowed = target => !isRejected(feedback, target.source, target.text, { similar: !target.builtIn });
function setRating(target, rating) {
  feedback = rateText(feedback, { ...target, rating });
  feedbackChanges++;
  feedbackChanged();
}
// Shown at once, then saved. `restore` puts back what the page changed, if the rating was not saved.
function rate(target, rating, restore) {
  const key = `${target.source} ${target.text}`;
  if (!savedRatings.has(key)) savedRatings.set(key, ratingOf(feedback, target.source, target.text));
  setRating(target, rating);
  ratingQueue = ratingQueue.then(async () => {
    try {
      const { source, text, topic, lang, account } = target;
      const data = await api('/api/feedback', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ source, text, topic, lang, account, rating }) });
      savedRatings.set(key, rating);
      feedbackTotal = data.total ?? feedbackTotal;
      renderClearFeedback();
    } catch {
      // Pressed again meanwhile: that press has its own request.
      if (ratingOf(feedback, target.source, target.text) === rating) {
        restore?.();
        setRating(target, savedRatings.get(key) || 0);
      }
      showToast('Оценка не сохранилась. Попробуйте ещё раз.');
    }
  });
}
// A rated text leaves the page at once, whatever the rating; «Отменить» brings it back with the rating it had.
function submitRating(target, rating, restore) {
  const previous = ratingOf(feedback, target.source, target.text);
  rate(target, rating, restore);
  showToast(rating > 0 ? 'Буду показывать такое чаще.' : rating < 0 ? 'Больше не покажу.' : 'Оценка снята.', { actionLabel: 'Отменить', onAction: () => {
    restore?.();
    rate(target, previous);
    // The pressed button goes away with the toast: the focus returns to the text, if it is on the page.
    [...document.querySelectorAll('.rate-buttons')].find(box => rateTargets.get(box)?.text === target.text)?.querySelector(`[data-rating="${rating || previous}"]`).focus();
  } });
}
const rateTargets = new WeakMap(); // .rate-buttons → its target
const thumbIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 11h4v9H4zM8 11l4-7c1.7 1.7 2 3.4 1.5 6H20l-1.7 10H8"/></svg>';
// 👍 and 👎; a pressed one takes the rating back. `snapshot` is called before the rating and returns `restore`.
function rateButtons(target, { snapshot, onRate } = {}) {
  const box = document.createElement('span');
  box.className = 'rate-buttons';
  rateTargets.set(box, target);
  for (const [rating, label] of [[1, 'Нравится'], [-1, 'Не нравится']]) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `rate-button${rating < 0 ? ' is-dislike' : ''}`;
    button.dataset.rating = String(rating);
    // Translated here: the list of day facts is left alone by the page's translation.
    button.title = tr(label);
    button.setAttribute('aria-label', tr(label));
    button.innerHTML = thumbIcon;
    button.addEventListener('click', event => {
      event.stopPropagation();
      const pressed = ratingOf(feedback, target.source, target.text) === rating;
      // The clearing that still waits would take this rating too: the old ones go first.
      if (clearFeedbackTimer) clearFeedback();
      submitRating(target, pressed ? 0 : rating, snapshot?.());
      onRate?.(pressed ? 0 : rating);
    });
    box.append(button);
  }
  syncRateButtons(box);
  return box;
}
function syncRateButtons(box) {
  const target = rateTargets.get(box);
  const rating = target ? ratingOf(feedback, target.source, target.text) : 0;
  for (const button of box.children) button.setAttribute('aria-pressed', String(Number(button.dataset.rating) === rating));
}
function feedbackChanged() {
  dropRejectedLines();
  refreshDayFacts();
  document.querySelectorAll('.rate-buttons').forEach(syncRateButtons);
  renderClearFeedback();
}

// «⋯ → Ещё → Лайки и дизлайки»: switched off, there are no buttons (CSS); the ratings already given still count.
const ratingsKey = 'mailRadar.ratings';
let ratingsOn = (() => { try { return localStorage.getItem(ratingsKey) !== 'off'; } catch { return true; } })();
function applyRatingsOn() {
  if (ratingsOn) delete document.documentElement.dataset.ratings; else document.documentElement.dataset.ratings = 'off';
  for (const button of document.querySelectorAll('[data-ratings-choice]')) button.setAttribute('aria-pressed', String((button.dataset.ratingsChoice === 'on') === ratingsOn));
}
$('.menu-ratings').addEventListener('click', event => {
  event.stopPropagation();
  const button = event.target.closest('[data-ratings-choice]');
  if (!button) return;
  ratingsOn = button.dataset.ratingsChoice === 'on';
  try { if (ratingsOn) localStorage.removeItem(ratingsKey); else localStorage.setItem(ratingsKey, 'off'); } catch { }
  applyRatingsOn();
  refreshDayFacts();
});
applyRatingsOn();

// «⋯ → Ещё → Очистить оценки»: there is no way back, so it starts only after the undo toast has expired.
let clearFeedbackTimer = 0;
let clearFeedbackToast = 0;
function renderClearFeedback() {
  $('#clear-feedback').disabled = Boolean(clearFeedbackTimer) || !feedbackTotal;
}
$('#clear-feedback').addEventListener('click', () => {
  if (clearFeedbackTimer) return;
  clearFeedbackTimer = setTimeout(clearFeedback, 6_000);
  renderClearFeedback();
  showToast('Очищаю оценки.', { actionLabel: 'Отменить', onAction: () => {
    clearTimeout(clearFeedbackTimer);
    clearFeedbackTimer = 0;
    renderClearFeedback();
    showToast('Отменено: оценки остались.');
  } });
  clearFeedbackToast = toastSeq;
});
// At once on the page, on the server in turn: a rating given after it is also saved after it.
function clearFeedback() {
  clearTimeout(clearFeedbackTimer);
  clearFeedbackTimer = 0;
  // Its «Отменить» has nothing left to undo.
  if (clearFeedbackToast === toastSeq) hideToastLine('notice');
  feedback = feedbackStore(null);
  feedbackTotal = 0;
  feedbackChanges++;
  feedbackChanged();
  const changes = feedbackChanges;
  ratingQueue = ratingQueue.then(async () => {
    try {
      await api('/api/feedback', { method: 'DELETE' });
      feedbackTotal = 0;
      savedRatings.clear();
      renderClearFeedback();
      // The rejected facts were left out by the server: they are asked for again. An open sheet with a new rating in it
      // stays as it is, or its «Отменить» could not put the fact back.
      dayFactsCache.clear();
      const block = changes === feedbackChanges && todaySheet?.querySelector('.day-facts');
      if (block) block.replaceWith(dayFactsBlock(todaySheet.dataset.date));
      void prepareOwlMailFacts();
    } catch (error) {
      setMessage(error.message, 'error');
      void loadFeedback();
    }
  });
}
void loadFeedback();

// «Этот день» (today only): Dutch and world holidays and a few facts (/api/day-facts), kept for the session.
// The first time the facts appear in an opened popover they play in: chips pop, lines slide in, years spin like a slot machine.
const dayFactsCache = new Map();
function spinYear(element, year) {
  const target = String(year);
  element.textContent = target;
  if (reducedMotion.matches) return;
  const started = performance.now();
  const settle = index => 380 + index * 140;
  const frame = now => {
    const elapsed = now - started;
    element.textContent = [...target].map((digit, index) => (elapsed >= settle(index) ? digit : String(Math.floor(Math.random() * 10)))).join('');
    if (elapsed < settle(target.length - 1)) requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
function loadDayFacts(date, regenerate = false) {
  if (dayFactsCache.has(date) && !regenerate) return;
  dayFactsCache.set(date, { status: 'loading' });
  serverKnowsLanguage.then(() => fetch(`/api/day-facts?date=${date}${regenerate ? '&regenerate=1' : ''}`))
    .then(response => (response.ok ? response.json() : Promise.reject(new Error(String(response.status)))))
    .then(data => {
      dayFactsCache.set(date, { status: 'ok', data });
      // Without Wikipedia or the model the answer is partial: ask again a bit later.
      if (!data.complete) setTimeout(() => dayFactsCache.delete(date), 60_000);
    }, () => {
      dayFactsCache.set(date, { status: 'error' });
      setTimeout(() => dayFactsCache.delete(date), 30_000);
    })
    .finally(() => {
      // Swap only this block, so a time being edited in the popover stays as it is.
      const block = todaySheet?.dataset.date === date && todaySheet.querySelector('.day-facts');
      if (block) block.replaceWith(dayFactsBlock(date));
    });
}
// The server sends up to six facts; three are shown, the rest are spare. A rated one gives its place to the
// next spare one and stays away; with «Лайки и дизлайки» switched off only the rejected ones do.
const dayFactsShownAtOnce = 3;
let dayFactsOnPage = null; // the entry of the block on the page
function dayFactPlaces(entry) {
  const allowed = entry.data.facts.filter(fact => isAllowed({ source: 'day', text: fact.text }) && !(ratingsOn && ratingOf(feedback, 'day', fact.text)));
  const before = entry.places || allowed.slice(0, dayFactsShownAtOnce);
  const spare = allowed.filter(fact => !before.includes(fact));
  const places = before.map(fact => (allowed.includes(fact) ? fact : spare.shift())).filter(Boolean);
  entry.places = [...places, ...spare.slice(0, dayFactsShownAtOnce - places.length)];
  entry.hidden = (entry.data.hidden || 0) + entry.data.facts.length - allowed.length;
  return entry.places;
}
function refreshDayFacts() {
  const block = todaySheet?.querySelector('.day-facts');
  const entry = dayFactsOnPage;
  if (!block || !entry) return;
  const { rendered } = entry;
  const places = dayFactPlaces(entry);
  if (places.length === rendered.length && places.every((fact, index) => fact === rendered[index])) return;
  // The focus stays on the same button of the same place.
  const focused = [...block.querySelectorAll('.day-fact')].findIndex(item => item.contains(document.activeElement));
  const button = document.activeElement.dataset?.rating;
  const next = dayFactsBlock(todaySheet.dataset.date, entry);
  block.replaceWith(next);
  if (focused < 0 || !button) return;
  const items = next.querySelectorAll('.day-fact');
  (items[Math.min(focused, items.length - 1)]?.querySelector(`[data-rating="${button}"]`) || next.querySelector('.day-facts-again')).focus();
}
function dayFactsBlock(date, known = null) {
  if (!known) loadDayFacts(date);
  const entry = known || dayFactsCache.get(date);
  dayFactsOnPage = entry?.data ? entry : null;
  const section = document.createElement('section');
  section.className = 'day-facts';
  section.setAttribute('aria-label', 'Этот день');
  if (entry?.status === 'loading') {
    section.setAttribute('aria-busy', 'true');
    for (const width of ['92%', '76%', '84%']) {
      const line = document.createElement('span');
      line.className = 'skeleton-line';
      line.style.width = width;
      section.append(line);
    }
    return section;
  }
  const data = entry?.data;
  if (!data) {
    const note = document.createElement('p');
    note.className = 'day-facts-empty';
    note.textContent = 'Факты об этом дне не загрузились. Откройте день ещё раз чуть позже.';
    section.append(note);
    return section;
  }
  const animate = !shared.dayFactsShown;
  shared.dayFactsShown = true;
  if (animate) section.classList.add('is-playing');
  // The country of the interface language (i18n.js): its flag on its holidays and facts.
  const flags = Object.fromEntries(languages.map(item => [item.country.toLowerCase(), item.flag]));
  const holidayTitles = Object.fromEntries(languages.map(item => [item.country.toLowerCase(), `Праздник ${item.inCountry}`]));
  const holidays = [...(data.localHolidays || []).map(name => ({ name, country: data.country || '' })), ...data.holidays.map(name => ({ name, country: '' }))];
  if (holidays.length) {
    const list = document.createElement('div');
    list.className = 'day-holidays';
    for (const holiday of holidays) {
      const chip = document.createElement('span');
      chip.className = `day-holiday${holiday.country ? ' is-local' : ''}`;
      chip.textContent = `${flags[holiday.country] ? `${flags[holiday.country]} ` : '🎉 '}${holiday.name}`;
      chip.style.setProperty('--i', String(list.children.length));
      chip.title = holidayTitles[holiday.country] || 'Праздник в мире';
      list.append(chip);
    }
    section.append(list);
  }
  const facts = dayFactPlaces(entry);
  entry.rendered = facts;
  if (facts.length) {
    const list = document.createElement('ul');
    list.className = 'day-facts-list';
    for (const fact of facts) {
      const item = document.createElement('li');
      const country = fact.country || '';
      item.className = `day-fact${country ? ' is-local' : ''}`;
      const year = document.createElement('span');
      year.className = 'day-fact-year';
      if (fact.year && animate) setTimeout(() => spinYear(year, fact.year), 120 * (list.children.length + holidays.length));
      else year.textContent = fact.year ? String(fact.year) : '';
      item.style.setProperty('--i', String(list.children.length + holidays.length));
      // The fact opens a Google search for it (text and year) in a new tab.
      const text = document.createElement('a');
      text.className = 'day-fact-link';
      text.href = `https://www.google.com/search?q=${encodeURIComponent(`${fact.text} ${fact.year || ''}`.trim())}`;
      text.target = '_blank';
      text.rel = 'noreferrer noopener';
      text.title = 'Найти в Google';
      text.textContent = `${flags[country] ? `${flags[country]} ` : ''}${fact.text}`;
      const target = { source: 'day', text: fact.text, topic: fact.topic, lang: data.lang || language() };
      item.append(year, text, rateButtons(target, { snapshot: () => { const { places } = entry; return () => { entry.places = places; }; } }));
      list.append(item);
    }
    section.append(list);
  }
  const someHidden = facts.length < dayFactsShownAtOnce && entry.hidden > 0;
  // Wikipedia or the model did not answer: that is not the same as nothing found.
  const failed = !data.complete && !facts.length;
  if (someHidden || failed || (!holidays.length && !facts.length)) {
    const note = document.createElement('p');
    note.className = 'day-facts-empty';
    note.textContent = someHidden ? 'Остальные факты скрыты: нажмите «Перегенерировать».' : failed ? 'Факты об этом дне не загрузились. Откройте день ещё раз чуть позже.' : 'Ничего примечательного об этом дне не нашлось.';
    section.append(note);
  }
  // Other facts of the same day: the server asks the model again and keeps the new ones.
  const again = document.createElement('button');
  again.type = 'button';
  again.className = 'day-facts-again';
  again.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.3-5.6M20 4v5h-5"/></svg><span>Перегенерировать</span>';
  again.addEventListener('click', event => {
    event.stopPropagation();
    shared.dayFactsShown = false;
    loadDayFacts(date, true);
    section.replaceWith(dayFactsBlock(date));
  });
  section.append(again);
  return section;
}

function openDayPopover(date) {
  closeDayPopover();
  shared.dayPopover = document.createElement('div');
  shared.dayPopover.className = 'day-popover';
  shared.dayPopover.dataset.date = date;
  shared.dayPopover.setAttribute('role', 'dialog');
  shared.dayPopover.addEventListener('click', clickEvent => clickEvent.stopPropagation());
  document.body.append(shared.dayPopover);
  renderDayPopover();
}

document.addEventListener('click', () => { if (shared.dayPopover) closeDayPopover(); });
document.addEventListener('keydown', event => { if (event.key === 'Escape' && shared.dayPopover) closeDayPopover(); });
window.addEventListener('resize', placeDayPopover);
window.addEventListener('scroll', placeDayPopover, { passive: true });

// The divider before «Маркетинг» and «Архив» makes sense only when they share a row with other tabs.
new ResizeObserver(() => {
  const archive = document.querySelector('.marketing-tab');
  if (!archive) return;
  archive.classList.remove('is-line-start');
  const tabs = [...archive.parentElement.querySelectorAll('.category-tab:not([hidden])')];
  const previous = tabs.slice(0, tabs.indexOf(archive)).at(-1);
  archive.classList.toggle('is-line-start', Boolean(previous) && archive.offsetTop > previous.offsetTop + 4);
}).observe($('#category-tabs'));

// The calendar follows the open category; «Все» and «Архив» show every active mail.
function calendarFilterLabel() {
  if (messageCategories.includes(shared.activeCategory)) return categoryLabels[shared.activeCategory];
  return isCustomCategory(shared.activeCategory) ? customCategoryFor(shared.activeCategory)?.name || '' : '';
}

function calendarMessages() {
  if (messageCategories.includes(shared.activeCategory)) return shared.allMessages.filter(item => categoryOf(item) === shared.activeCategory);
  if (isCustomCategory(shared.activeCategory)) {
    const ids = customIds(shared.activeCategory);
    return shared.allMessages.filter(item => ids.has(item.id));
  }
  return shared.allMessages;
}

function renderCalendar() {
  updateCurrentDateTime();
  const eventsByDate = new Map();
  const { shown, hidden } = splitHiddenEvents(calendarMessages(), shared.hiddenEvents);
  for (const { mail, event } of shown) {
    if (!eventsByDate.has(event.date)) eventsByDate.set(event.date, []);
    eventsByDate.get(event.date).push({ ...event, mail, isNew: shared.newMessageIds.has(mail.id) });
  }
  const monthCount = shared.calendarExpanded ? 3 : 1;
  const months = Array.from({ length: monthCount }, (_, index) => new Date(shared.calendarMonth.getFullYear(), shared.calendarMonth.getMonth() + index, 1));
  const todayDate = isoDate(new Date());
  const monthKey = date => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-`;
  if (shared.selectedCalendarDate && !months.some(date => shared.selectedCalendarDate.startsWith(monthKey(date)))) shared.selectedCalendarDate = '';

  const monthName = (date, withYear) => new Intl.DateTimeFormat(uiLocale(), withYear ? { month: 'long', year: 'numeric' } : { month: 'long' }).format(date);
  const first = months[0];
  const last = months.at(-1);
  const calendarTitle = monthCount === 1 ? capitalize(monthName(first, true))
    : first.getFullYear() === last.getFullYear() ? `${capitalize(monthName(first))} – ${monthName(last, true)}`
    : `${capitalize(monthName(first, true))} – ${monthName(last, true)}`;
  setRollingText($('#calendar-title'), calendarTitle);
  const container = $('#calendar-days');
  container.classList.toggle('is-multi', monthCount > 1);
  container.replaceChildren(...months.map(date => renderCalendarMonth(date, eventsByDate, todayDate)));
  renderCalendarEvents(eventsByDate, hidden, todayDate);
  syncEventMenu();
}

function renderCalendarMonth(monthStart, eventsByDate, todayDate) {
  const year = monthStart.getFullYear();
  const month = monthStart.getMonth();
  const block = document.createElement('section');
  block.className = 'calendar-month';
  const title = document.createElement('h3');
  title.className = 'calendar-month-title';
  title.textContent = capitalize(new Intl.DateTimeFormat(uiLocale(), { month: 'long', year: 'numeric' }).format(monthStart));
  const weekdays = document.createElement('div');
  weekdays.className = 'calendar-grid calendar-weekdays';
  weekdays.setAttribute('aria-hidden', 'true');
  weekdays.innerHTML = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'].map((name, index) => `<span class="calendar-weekday${index >= 5 ? ' weekend' : ''}">${name}</span>`).join('');
  const days = document.createElement('div');
  days.className = 'calendar-grid';
  block.append(title, weekdays, days);
  const offset = (new Date(year, month, 1).getDay() + 6) % 7;
  const count = new Date(year, month + 1, 0).getDate();
  const total = Math.ceil((offset + count) / 7) * 7;
  for (let index = 0; index < total; index++) {
    const day = index - offset + 1;
    const cell = document.createElement('div');
    cell.className = `calendar-cell${index % 7 >= 5 ? ' weekend' : ''}`;
    if (day < 1 || day > count) {
      cell.classList.add('outside');
      days.append(cell);
      continue;
    }
    const date = isoDate(new Date(year, month, day));
    const events = eventsByDate.get(date) || [];
    const newAge = Math.min(...events.map(newEventAge));
    const hasSoonEvents = events.length > 0 && Boolean(eventCountdown(date)?.soon);
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.date = date;
    const allInCalendar = events.length > 0 && calendarSync.status === 'ok' && events.every(item => calendarMatch(item.mail, item));
    button.className = `calendar-day${allInCalendar ? ' in-calendar' : ''}${events.length ? ' has-events' : ''}${hasSoonEvents ? ' soon-events' : ''}${date === todayDate ? ' today' : ''}${date === shared.selectedCalendarDate ? ' selected' : ''}`;
    button.textContent = String(day);
    markBriefly(button, 'is-new-flash', newAge, 1_500);
    button.setAttribute('aria-label', `${day}${date === todayDate ? tr(', сегодня') : ''}${events.length ? tr(`, событий: ${events.map(event => event.title).join(', ')}`) : ''}`);
    button.setAttribute('aria-pressed', String(date === shared.selectedCalendarDate));
    button.title = events.map(event => `${tr(eventKinds[event.kind] || 'Событие')}: ${event.title}`).join('\n');
    button.addEventListener('click', clickEvent => {
      clickEvent.stopPropagation();
      shared.selectedCalendarDate = shared.selectedCalendarDate === date ? '' : date;
      renderCalendar();
      if (shared.selectedCalendarDate && events.length) openDayPopover(date);
      else closeDayPopover();
    });
    cell.append(button);
    days.append(cell);
  }
  return block;
}

function renderCalendarEvents(eventsByDate, hidden, todayDate) {
  const detail = $('#calendar-events');
  detail.replaceChildren();
  const head = document.createElement('div');
  head.className = 'calendar-events-head';
  const heading = document.createElement('h3');
  head.append(heading);
  detail.append(head);
  const hint = calendarSyncHint();
  if (hint) detail.append(hint);
  let list;
  if (shared.selectedCalendarDate) {
    heading.textContent = capitalize(new Intl.DateTimeFormat(uiLocale(), { day: 'numeric', month: 'long', weekday: 'long' }).format(new Date(`${shared.selectedCalendarDate}T12:00:00`)));
    const showAll = document.createElement('button');
    showAll.type = 'button';
    showAll.className = 'link-button';
    showAll.textContent = 'Все ближайшие';
    showAll.addEventListener('click', () => { shared.selectedCalendarDate = ''; renderCalendar(); });
    head.append(showAll);
    list = eventsByDate.get(shared.selectedCalendarDate) || [];
  } else {
    heading.textContent = 'Ближайшие события';
    const filter = calendarFilterLabel();
    if (filter) {
      const chip = document.createElement('span');
      chip.className = 'calendar-filter';
      chip.textContent = filter;
      chip.title = 'Показаны события писем этой категории';
      heading.append(chip);
    }
    list = upcomingEvents([...eventsByDate.values()].flat(), todayDate);
  }
  if (!list.length) {
    const empty = document.createElement('p');
    empty.className = 'calendar-events-empty';
    empty.textContent = shared.selectedCalendarDate ? 'В этот день событий нет.'
      : calendarFilterLabel() ? `В категории «${calendarFilterLabel()}» ближайших событий нет.` : 'Ближайших событий из писем нет.';
    detail.append(empty);
  }
  for (const event of list) detail.append(renderCalendarEvent(event));
  const hiddenHere = hidden.filter(({ event }) => (shared.selectedCalendarDate ? event.date === shared.selectedCalendarDate : event.date >= todayDate))
    .sort((a, b) => a.event.date.localeCompare(b.event.date));
  if (hiddenHere.length) detail.append(renderHiddenEvents(hiddenHere));
}

async function api(url, options) {
  let response;
  try {
    // An explicit X-Mail-Account (actions on another account from its menu) wins over the open one.
    const headers = { ...(shared.currentAccountId ? { 'X-Mail-Account': shared.currentAccountId } : {}), ...(options?.headers || {}) };
    response = await fetch(url, { signal: AbortSignal.timeout(5_000), ...options, headers });
  } catch (error) {
    if (error.name === 'TimeoutError' || error.name === 'AbortError') throw new Error('Локальный сервер долго отвечает. Подождите и повторите попытку.');
    if (error instanceof TypeError) throw new Error('Нет связи с локальным сервером. Повторяю подключение…');
    throw error;
  }
  // A response cut short (the server restarting mid-answer) has an empty or broken body: treat it as a lost
  // connection, whose notice clears itself on the next good answer, not as a lasting «Unexpected end of JSON input».
  let data;
  try { data = await response.json(); }
  catch (error) {
    if (error.name === 'TimeoutError' || error.name === 'AbortError') throw new Error('Локальный сервер долго отвечает. Подождите и повторите попытку.');
    throw Object.assign(new Error('Нет связи с локальным сервером. Повторяю подключение…'), { status: response.status });
  }
  noteLostSignIn(data?.error);
  if (!response.ok) {
    const error = data.error || `Ошибка ${response.status}`;
    if (/quota exceeded|rate limit|user rate limit/i.test(error)) throw new Error('Google временно ограничил запросы. Подождите около минуты и потяните страницу вниз, чтобы проверить почту ещё раз.');
    throw Object.assign(new Error(error), { status: response.status });
  }
  return data;
}

// An answer (an action, a check, /api/progress) says that Google no longer lets the account in: the button it names has to
// be in the header now, not after a reload. The status is asked once per text: a failed check stays in /api/progress.
let lostSignIn = '';
function noteLostSignIn(text) {
  if (!shared.gmailStatus || shared.gmailStatus.needsReauth || text === lostSignIn || !/«Войти заново»/.test(text || '')) return;
  lostSignIn = text;
  updateStatus().catch(() => { lostSignIn = ''; });
}

// One-click recovery: an expired (or soon expiring) Google access shows a sign-in button for that address.
function renderReauth(status) {
  const button = $('#reauthorize');
  const email = status.emailAddress || shared.currentEmail;
  const href = `/auth/start${email ? `?email=${encodeURIComponent(email)}` : ''}`;
  // The OAuth app is published, so refresh tokens no longer expire after 7 days: no early warning, only recovery.
  const label = status.needsReauth ? 'Войти заново' : !status.canModifyGmail ? 'Обновить доступ Gmail' : '';
  button.classList.toggle('hidden', !status.connected || !label);
  button.href = href;
  button.querySelector('span').textContent = label;
  if (status.method === 'password') {
    button.title = `Google больше не принимает пароль приложения для ${email}. Введите новый, чтобы продолжить проверку почты.`;
    if (status.needsReauth) setMessage(`Google больше не принимает пароль приложения для ${email}. Нажмите «Войти заново» в шапке и введите новый.`, 'error');
    return;
  }
  button.title = status.needsReauth ? `Доступ Google для ${email} истёк. Войдите заново, чтобы продолжить проверку почты.`
    : 'Разрешить синхронизацию прочитанности писем';
  if (status.needsReauth) setMessage(`Доступ Google для ${email} истёк. Нажмите «Войти заново» в шапке, чтобы продолжить проверку почты.`, 'error');
}

// One block in place of the tabs, search, period row and list while there is nothing to list: how to connect Gmail, or
// why the first load failed. It is the setup panel itself, moved into the mail column; otherwise the panel is above both columns.
const setupHint = () => !shared.gmailStatus || shared.gmailStatus.connected ? '' : 'Выберите, как Mail Radar будет получать почту. Способ можно сменить позже.';
function renderStartBlock() {
  renderModelSetup();
  const letters = shared.allMessages.length + shared.hiddenMessages.length + shared.marketingMessages.length + shared.trashedMessages.length;
  const state = startState({ status: shared.gmailStatus, failure: shared.loadFailure, messagesLoaded: shared.messagesLoaded, letters });
  // Unchanged texts are not written again: the block is a live region.
  const next = JSON.stringify([state, shared.loadFailure, shared.gmailStatus?.configured, shared.gmailStatus?.connected, shared.gmailStatus?.redirectUri, shared.accounts.map(account => [account.email, account.method]), connectView]);
  if (next === shared.startBlockDrawn) return;
  shared.startBlockDrawn = next;
  const failed = state === 'failed';
  const hint = setupHint();
  const panel = $('#setup-panel');
  const column = $('.mail-column');
  column.classList.toggle('is-start', Boolean(state));
  if (state && panel.parentElement !== column) column.prepend(panel);
  else if (!state && panel.parentElement === column) $('.dashboard-layout').before(panel);
  $('#start-head').classList.toggle('hidden', !state);
  $('#start-title').textContent = failed ? 'Не удалось загрузить почту' : state ? 'Как подключить Gmail' : '';
  $('#start-text').textContent = failed ? 'Страница не получила данные от Mail Radar. Проверьте, что он запущен на компьютере, и повторите загрузку.' : state ? hint : '';
  $('#start-reason').textContent = shared.loadFailure;
  $('#start-reason').classList.toggle('hidden', !failed);
  $('#start-retry').classList.toggle('hidden', !failed);
  renderConnect(!failed && Boolean(shared.gmailStatus) && (!shared.gmailStatus.connected || connectView.open), Boolean(state));
  // The message bar does not repeat the block; without the block it carries the hint.
  if (state && messageText() && [hint, shared.loadFailure].includes(messageText())) setMessage('');
  else if (!state && shared.startShown && hint && !messageText()) setMessage(hint);
  shared.startShown = state;
}

// How to connect Gmail: two cards, and under them the Google key guide or the app password form. Always there while the
// account is not connected; «+» and the account menu open it above the list. `step`: the step of the guide to fix.
const connectView = { open: false, method: '', email: '', step: 0 };
function renderConnect(shown, underStartTitle) {
  $('#connect-panel').classList.toggle('hidden', !shown);
  if (!shown) return;
  const { method, email, step } = connectView;
  const configured = Boolean(shared.gmailStatus.configured);
  $('#connect-head').classList.toggle('hidden', underStartTitle);
  $('#connect-close').classList.toggle('hidden', !shared.gmailStatus.connected);
  const href = `/auth/start${email ? `?email=${encodeURIComponent(email)}` : shared.accounts.length ? '?account=new' : ''}`;
  for (const id of ['#connect', '#guide-connect']) { $(id).href = href; $(id).classList.toggle('hidden', !configured); }
  $('#guide-connect-wait').classList.toggle('hidden', configured);
  $('#open-google-guide').textContent = configured ? 'Шаги и замена ключа' : 'Настроить по шагам';
  $('#open-google-guide').classList.toggle('secondary', configured);
  $('#redirect-uri').textContent = shared.gmailStatus.redirectUri || `${location.origin}/oauth2callback`;
  for (const [name, button, section] of [['google', '#open-google-guide', '#google-guide'], ['password', '#open-password-form', '#password-guide']]) {
    $(button).setAttribute('aria-expanded', String(method === name));
    $(section).classList.toggle('hidden', method !== name);
    $(`#connect-${name}-card`).classList.toggle('is-chosen', method === name);
  }
  for (const item of document.querySelectorAll('#google-guide .guide-step')) {
    const current = Number(item.dataset.step) === step;
    item.classList.toggle('is-current', current);
    if (current) item.setAttribute('aria-current', 'step'); else item.removeAttribute('aria-current');
  }
  $('#password-switch-note').classList.toggle('hidden', !shared.accounts.some(account => account.email === email && account.method === 'google'));
}
function openConnect({ method = '', email = '', step = 0 } = {}) {
  Object.assign(connectView, { open: true, method, email, step });
  $('#app-email').value = email;
  $('#app-password').value = '';
  $('#password-error').textContent = '';
  $('#google-file-error').textContent = '';
  $('#google-manual-error').textContent = '';
  renderStartBlock();
  const target = step ? $(`#google-guide .guide-step[data-step="${step}"]`) : method === 'password' ? $(email ? '#app-password' : '#app-email') : $(shared.gmailStatus?.connected ? '#connect-title' : '#open-google-guide');
  (target || $('#connect-panel')).scrollIntoView({ block: step || method ? 'center' : 'start', behavior: reducedMotion.matches ? 'auto' : 'smooth' });
  target?.focus({ preventScroll: true });
}
function closeConnect() {
  Object.assign(connectView, { open: false, method: '', email: '', step: 0 });
  $('#app-password').value = '';
  renderStartBlock();
}
$('#account-add').addEventListener('click', () => openConnect());
$('#connect-close').addEventListener('click', () => { closeConnect(); $('#account-add').focus({ preventScroll: true }); });
$('#connect-panel').addEventListener('keydown', event => { if (event.key === 'Escape' && shared.gmailStatus?.connected) $('#connect-close').click(); });
for (const [button, method] of [['#open-google-guide', 'google'], ['#open-password-form', 'password']]) {
  $(button).addEventListener('click', () => {
    connectView.method = connectView.method === method ? '' : method;
    connectView.step = 0;
    renderStartBlock();
    if (connectView.method) $(method === 'google' ? '#google-guide' : '#password-guide').scrollIntoView({ block: 'nearest', behavior: reducedMotion.matches ? 'auto' : 'smooth' });
  });
}
$('#reauthorize').addEventListener('click', event => {
  if (shared.gmailStatus?.method !== 'password') return;
  event.preventDefault();
  openConnect({ method: 'password', email: shared.gmailStatus.emailAddress || shared.currentEmail });
});
$('#copy-redirect').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText($('#redirect-uri').textContent); showToast('Адрес скопирован.'); }
  catch { setMessage('Не удалось скопировать адрес. Попробуйте ещё раз.', 'error'); }
});
// The key of step 6, from the file or typed in. Accounts connected with another key have to sign in again.
async function saveGoogleKey(clientId, clientSecret) {
  if (shared.gmailStatus?.configured && shared.accounts.some(account => account.method === 'google') && !window.confirm(tr('Заменить ключ Google? В аккаунты, подключённые через прежний ключ, нужно будет войти заново.'))) return false;
  await api('/api/setup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ clientId, clientSecret }) });
  // The key is saved now, whichever way failed before.
  $('#google-file-error').textContent = '';
  $('#google-manual-error').textContent = '';
  setMessage('Настройки сохранены локально. Теперь подключите Gmail через Google.', 'success');
  connectView.step = 7;
  await updateStatus();
  $('#guide-connect').focus();
  return true;
}
const googleFileProblems = {
  file: 'Это не файл клиента Google. Нажмите «Download JSON» у клиента с шага 5 и выберите скачанный файл.',
  desktop: 'Это клиент типа «Desktop app». Создайте на шаге 5 клиент типа «Web application» и скачайте его файл.',
  redirect: 'В этом клиенте нет адреса перенаправления с шага 5. Добавьте его, скачайте файл ещё раз и загрузите здесь.'
};
$('#load-google-file').addEventListener('click', () => $('#google-file').click());
$('#google-file').addEventListener('change', async event => {
  const input = event.currentTarget;
  const [file] = input.files;
  if (!file) return;
  $('#google-file-error').textContent = '';
  try {
    // The file is read here; only the ID and the secret go to the local server.
    const client = file.size > 100_000 ? { problem: 'file' } : parseGoogleClient(await file.text(), $('#redirect-uri').textContent);
    if (client.problem) $('#google-file-error').textContent = googleFileProblems[client.problem];
    else await saveGoogleKey(client.clientId, client.clientSecret);
  } catch (error) { $('#google-file-error').textContent = error.message; }
  // The same file can be chosen again after a correction.
  input.value = '';
});
// A pressed button loses the focus while it is disabled; a focus moved elsewhere meanwhile stays there.
function returnFocus(button) {
  if (document.activeElement === document.body) button.focus({ preventScroll: true });
}
$('#password-form').addEventListener('submit', async event => {
  event.preventDefault();
  const button = event.currentTarget.querySelector('button[type=submit]');
  button.disabled = true;
  button.textContent = 'Проверяю вход…';
  $('#password-error').textContent = '';
  try {
    const { accountId } = await api('/api/connect/app-password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: $('#app-email').value, password: $('#app-password').value }) });
    $('#app-password').value = '';
    storage.set('localStorage', accountKey, accountId);
    location.reload();
  } catch (error) {
    $('#password-error').textContent = error.message;
    button.disabled = false;
    button.textContent = 'Проверить и подключить';
    returnFocus(button);
  }
});

// The checklist that gets the local model ready: in the start block, or above the list when the mail is connected.
// The download runs on the server, so a reload or another tab shows the same progress.
let modelSetupDrawn = '';
let modelButtonPressed = null; // gets the focus back when its action has failed: a hidden button loses it
const stepHints = {
  installed: () => 'Скачайте приложение с ollama.com, установите и откройте его. Страница заметит это сама.',
  running: status => status.starting ? 'При первом запуске Ollama может задать вопрос в своём окне.'
    : status.canStart ? 'Она работает в фоне, пока Mail Radar разбирает письма.'
    : status.platform === 'win32' ? 'Откройте Ollama из меню «Пуск».' : 'Выполните в терминале: ollama serve',
  model: ({ pull }, percent) => {
    if (!pull?.active) return 'Это несколько гигабайт из каталога Ollama. Письма при этом никуда не отправляются.';
    const size = bytes => (bytes / 1024 ** 3).toLocaleString(uiLocale(), { maximumFractionDigits: 1 });
    return pull.phase === 'download' ? `Скачано ${size(pull.completed)} из ${size(pull.total)} ГБ · ${percent} %` : pull.phase === 'check' ? 'Проверяю скачанное…' : 'Готовлю загрузку…';
  }
};
function renderModelSetup() {
  const list = shared.loadFailure ? null : modelChecklist(shared.gmailStatus);
  const status = shared.gmailStatus || {};
  const next = list ? JSON.stringify([list, status.modelName, status.starting, status.startError, status.canStart, status.platform, status.pull]) : '';
  if (next === modelSetupDrawn) return;
  modelSetupDrawn = next;
  $('#model-setup').classList.toggle('hidden', !list);
  if (!list) { modelButtonPressed = null; return; }
  const titles = {
    installed: list.installed === 'done' ? 'Ollama установлена' : 'Установите Ollama',
    running: list.running === 'done' ? 'Ollama запущена' : list.running === 'busy' ? 'Запускаю Ollama…' : 'Запустите Ollama',
    model: list.model === 'busy' ? `Скачиваю модель ${status.modelName}` : `Скачайте модель ${status.modelName}`
  };
  const errors = { running: list.running === 'todo' && status.startError, model: list.model === 'todo' && status.pull?.error };
  // Only what has changed is written: an error is announced once.
  const put = (element, text) => { if (element.dataset.raw !== text) { element.dataset.raw = text; element.textContent = text; } };
  for (const name of ['installed', 'running', 'model']) {
    const step = $(`.model-step[data-step="${name}"]`);
    const current = list[name] === 'todo' || list[name] === 'busy';
    step.dataset.state = list[name];
    if (current) step.setAttribute('aria-current', 'step'); else step.removeAttribute('aria-current');
    put(step.querySelector('strong'), titles[name]);
    put(step.querySelector('.model-step-hint'), current ? stepHints[name](status, list.percent) : '');
    if (step.querySelector('.model-step-error')) put(step.querySelector('.model-step-error'), errors[name] || '');
  }
  $('#ollama-download').classList.toggle('hidden', list.installed !== 'todo');
  $('#ollama-start').classList.toggle('hidden', list.running !== 'todo' || !status.canStart);
  $('#model-pull').classList.toggle('hidden', list.model !== 'todo');
  put($('#ollama-start'), errors.running ? 'Повторить' : 'Запустить Ollama');
  put($('#model-pull'), errors.model ? 'Повторить' : 'Скачать модель');
  const bar = $('#model-pull-bar');
  bar.classList.toggle('hidden', list.model !== 'busy');
  bar.setAttribute('aria-valuenow', String(list.percent));
  bar.firstElementChild.style.width = `${list.percent}%`;
  restoreModelFocus();
}
function restoreModelFocus() {
  if (!modelButtonPressed || modelButtonPressed.disabled || modelButtonPressed.classList.contains('hidden')) return;
  if (document.activeElement === document.body) modelButtonPressed.focus({ preventScroll: true });
  modelButtonPressed = null;
}

// The model in the header, the check button and the checklist, from gmailStatus.
function showModelStatus() {
  const status = shared.gmailStatus;
  const modelState = status.modelReady ? 'Локальная модель готова' : status.available ? 'Модель не загружена' : 'Ollama не запущена';
  // No browser tooltip here (it covered the activity note); screen readers get the state, a problem shows on hover.
  $('#model-status').removeAttribute('title');
  $('#model-status').setAttribute('aria-label', `${tr(modelState)}: ${status.modelName || tr('модель')}`);
  shared.modelProblem = status.modelReady ? '' : `${tr(modelState)}: ${status.modelName || tr('модель')}`;
  renderModelBusy();
  shared.currentModelName = status.modelName || shared.currentModelName;
  $('#model-name').textContent = shared.currentModelName || 'Модель';
  $('#model-indicator').classList.toggle('is-ready', status.modelReady);
  $('#model-indicator').classList.toggle('is-offline', !status.modelReady);
  $('#refresh').disabled = !status.connected || !status.modelReady;
  if (status.modelReady) clearModelError();
  renderModelSetup();
  scheduleModelCheck();
}
let modelActionError = ''; // the failed «Запустить» or «Скачать» put in the message bar
function clearModelError() {
  if (modelActionError && messageText() === modelActionError) setMessage('');
  modelActionError = '';
}

// Is the model still there: every minute while all is fine, every few seconds while the checklist is open.
let modelCheckTimer = 0;
let modelCheckTurn = 0; // an answer asked for before a newer one is not shown
let modelMissedOnce = false; // a busy Ollama may miss one answer: the second in a row counts
function scheduleModelCheck() {
  clearTimeout(modelCheckTimer);
  const { modelReady, starting, pull } = shared.gmailStatus || {};
  modelCheckTimer = setTimeout(checkModel, modelReady && !modelMissedOnce ? 60_000 : starting || pull?.active ? 1_000 : 3_000);
}
async function checkModel() {
  if (!serverStopped && shared.gmailStatus && !shared.loadFailure) await askModel('/api/ollama').catch(() => {});
  scheduleModelCheck();
}
async function askModel(url, options) {
  const turn = ++modelCheckTurn;
  const next = await api(url, options);
  if (turn !== modelCheckTurn || typeof next?.modelReady !== 'boolean') return;
  modelMissedOnce = shared.gmailStatus.modelReady && !next.modelReady && !modelMissedOnce;
  if (modelMissedOnce) return;
  const before = shared.gmailStatus;
  shared.gmailStatus = { ...before, ...next };
  if (next.available) clearModelError(); // Ollama answers
  if (Object.keys(next).some(key => JSON.stringify(before[key]) !== JSON.stringify(next[key]))) showModelStatus();
  if (!before.modelReady && next.modelReady && before.pull) showToast(`Модель ${next.modelName} готова к работе.`);
  checkWaitingMail(before);
}
// The mail that has waited for the model (downloaded, or another one chosen) is checked right away, as on opening the page.
function checkWaitingMail(before) {
  if (before?.modelReady !== false || !shared.gmailStatus.modelReady) return;
  if (shared.gmailStatus.connected && !shared.gmailStatus.needsReauth && shared.messagesLoaded) void refresh();
}
for (const [id, url] of [['#ollama-start', '/api/ollama/start'], ['#model-pull', '/api/ollama/pull']]) {
  $(id).addEventListener('click', async event => {
    const button = event.currentTarget;
    button.disabled = true;
    modelButtonPressed = button;
    try { await askModel(url, { method: 'POST' }); clearModelError(); }
    catch (error) { modelActionError = error.message; setMessage(error.message, 'error'); }
    finally { button.disabled = false; restoreModelFocus(); }
  });
}

async function updateStatus() {
  const status = await api('/api/status');
  const gmailState = status.connected ? 'Gmail подключён' : status.configured ? 'Gmail не подключён' : 'Gmail не настроен';
  const byPassword = status.method === 'password';
  $('#status').title = byPassword ? `${tr(gmailState)}. ${tr('Открыть пароли приложений в аккаунте Google')}` : `${gmailState}. Открыть Google Cloud Console`;
  if (byPassword) $('#status').href = 'https://myaccount.google.com/apppasswords';
  else if (status.googleCloudUrl) $('#status').href = status.googleCloudUrl;
  $('#gmail-indicator').classList.toggle('is-ready', status.connected);
  $('#gmail-indicator').classList.toggle('is-offline', !status.connected);
  $('#gmail-state').textContent = byPassword ? 'Пароль приложения · почта подключена' : status.connected ? 'Google Cloud · почта подключена' : 'Google Cloud · почта не подключена';
  if (status.accountId && status.accountId !== shared.currentAccountId) {
    shared.currentAccountId = status.accountId;
    storage.set('localStorage', accountKey, shared.currentAccountId);
  }
  shared.accounts = status.accounts || [];
  // An account disconnected elsewhere (another browser): its unsent replies go too.
  if (shared.accounts.length) forgetReplies(owner => !shared.accounts.some(account => account.id === owner));
  shared.currentEmail = status.connected ? status.emailAddress || '' : '';
  showCurrentEmail(shared.currentEmail);
  renderAccounts();
  const before = shared.gmailStatus;
  shared.gmailStatus = status;
  modelCheckTurn++;
  modelMissedOnce = false;
  showModelStatus();
  renderStartBlock();
  renderCategorySuggest();
  renderReauth(status);
  const canModifyGmail = Boolean(status.canModifyGmail);
  const permissionChanged = shared.gmailModifyEnabled !== canModifyGmail;
  shared.gmailModifyEnabled = canModifyGmail;
  $('#clear-new-cache').disabled = !shared.gmailModifyEnabled || shared.clearCachePending;
  $('#clear-new-cache').title = shared.gmailModifyEnabled ? '' : 'Нажмите «Обновить доступ Gmail», чтобы разрешить смену статуса писем';
  if (permissionChanged && (shared.allMessages.length || shared.hiddenMessages.length)) render();
  // What the model lacks is said by the checklist.
  if (setupHint() && !shared.startShown) setMessage(setupHint());
  checkWaitingMail(before);
  if (shared.connectOnLoad) { openConnect(shared.connectOnLoad); shared.connectOnLoad = null; }
}

function getMailById(id) {
  return shared.allMessages.find(item => item.id === id) || shared.hiddenMessages.find(item => item.id === id) || shared.marketingMessages.find(item => item.id === id) || (shared.activeCategory === 'trash' ? shared.trashedMessages.find(item => item.id === id) : undefined);
}

function clearReadTimer(id) {
  const timer = pendingReadTimers.get(id);
  if (timer) clearTimeout(timer);
  pendingReadTimers.delete(id);
}

function updateReadStateLocally(id, isRead) {
  shared.allMessages = shared.allMessages.map(item => item.id === id ? { ...item, isRead } : item);
  shared.hiddenMessages = shared.hiddenMessages.map(item => item.id === id ? { ...item, isRead } : item);
  shared.marketingMessages = shared.marketingMessages.map(item => item.id === id ? { ...item, isRead } : item);
  if (isRead) {
    shared.newMessageIds.delete(id);
    suppressAutoReadUntilExit.delete(id);
  } else {
    shared.newMessageIds.add(id);
    suppressAutoReadUntilExit.add(id);
  }
  clearReadTimer(id);
  for (const card of document.querySelectorAll('.card[data-message-id]')) {
    if (card.dataset.messageId !== id) continue;
    card.classList.toggle('unread-mail', !isRead);
  }
  updateListSummary();
  renderTabCounts();
  renderCalendar();
}

async function syncReadStatusWithGmail(id, isRead) {
  if (!shared.gmailModifyEnabled || readStatusInFlight.has(id)) return false;
  readStatusInFlight.add(id);
  try {
    // In the letter's own queue (after a trash sent before it), and not at all once it is in the trash: the server no
    // longer knows it there and answered «Письмо не найдено в Mail Radar».
    const gone = () => leavingIds.get(id) === 'trash' || shared.trashedMessages.some(mail => mail.id === id);
    const request = shared.readStatusQueue.then(() => mailRequest(id, () => gone() ? null : apiWhenIdle(`/api/messages/${encodeURIComponent(id)}/read-status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isRead })
      })));
    shared.readStatusQueue = request.then(() => undefined, () => undefined);
    const result = await request;
    if (!result) return false;
    updateReadStateLocally(id, result.isRead);
    return true;
  } catch (error) {
    // Deleted meanwhile (here or in another tab): nothing to mark.
    if (error.status !== 404) setMessage(error.message, 'error');
    return false;
  } finally {
    readStatusInFlight.delete(id);
  }
}

function isCardVisibleInViewport(card) {
  const rect = card.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0 && rect.right > 0 && rect.bottom > 0 && rect.left < window.innerWidth && rect.top < window.innerHeight;
}

function startReadTimer(card, id) {
  const item = getMailById(id);
  if (!item || item.isRead || suppressAutoReadUntilExit.has(id) || readStatusInFlight.has(id) || pendingReadTimers.has(id)) return;
  const timer = setTimeout(() => {
    pendingReadTimers.delete(id);
    if (!card.isConnected || card.classList.contains('is-out') || ['archive', 'trash'].includes(leavingIds.get(id)) || document.visibilityState !== 'visible' || !isCardVisibleInViewport(card) || getMailById(id)?.isRead) return;
    void syncReadStatusWithGmail(id, true);
  }, 1_000);
  pendingReadTimers.set(id, timer);
}

function observeUnreadCards() {
  shared.readVisibilityObserver?.disconnect();
  for (const id of pendingReadTimers.keys()) clearReadTimer(id);
  if (!shared.gmailModifyEnabled || typeof IntersectionObserver === 'undefined') return;
  shared.readVisibilityObserver = new IntersectionObserver(entries => {
    for (const entry of entries) {
      const card = entry.target;
      const id = card.dataset.messageId;
      const item = getMailById(id);
      const visible = entry.isIntersecting && entry.intersectionRatio > 0;
      if (!visible || document.visibilityState !== 'visible') {
        clearReadTimer(id);
        if (!visible) suppressAutoReadUntilExit.delete(id);
        continue;
      }
      if (!item || item.isRead) continue;
      startReadTimer(card, id);
    }
  }, { threshold: [0] });
  document.querySelectorAll('.card[data-message-id]').forEach(card => {
    shared.readVisibilityObserver.observe(card);
    if (isCardVisibleInViewport(card)) startReadTimer(card, card.dataset.messageId);
  });
}

function getVisibleMailIds() {
  if (document.visibilityState !== 'visible') return new Set();
  return new Set([...document.querySelectorAll('.card[data-message-id]')].filter(card => {
    const rect = card.getBoundingClientRect();
    const area = rect.width * rect.height;
    if (!area) return false;
    const visibleWidth = Math.max(0, Math.min(rect.right, window.innerWidth) - Math.max(rect.left, 0));
    const visibleHeight = Math.max(0, Math.min(rect.bottom, window.innerHeight) - Math.max(rect.top, 0));
    return visibleWidth * visibleHeight / area >= 0.5;
  }).map(card => card.dataset.messageId));
}

// IntersectionObserver fires only when visibility changes, so a missed timer would wait for the next scroll.
setInterval(() => {
  if (!shared.gmailModifyEnabled || document.visibilityState !== 'visible') return;
  for (const card of document.querySelectorAll('.card.unread-mail[data-message-id]')) {
    if (isCardVisibleInViewport(card)) startReadTimer(card, card.dataset.messageId);
  }
}, 1_500);

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    shared.readVisibilityObserver?.disconnect();
    for (const id of pendingReadTimers.keys()) clearReadTimer(id);
  } else observeUnreadCards();
});

// Any mailing can be left: «Маркетинг» always, other letters when they carry List-Unsubscribe (`canUnsubscribe` from the server).
const canUnsubscribe = item => !item.unsubscribed && shared.activeCategory !== 'trash' && (item.marketing || shared.marketingMessages.some(mail => mail.id === item.id) || item.canUnsubscribe === true);

// The server keeps `unsubscribed` on the letter; the page marks its copies the same way, so the button goes.
function markUnsubscribed(id, method) {
  const mark = list => list.map(mail => mail.id === id ? { ...mail, unsubscribed: method } : mail);
  shared.allMessages = mark(shared.allMessages);
  shared.hiddenMessages = mark(shared.hiddenMessages);
  shared.marketingMessages = mark(shared.marketingMessages);
}

// Leaving a mailing cannot be undone, so it waits 6 s with «Отменить», like «Вернуть из архива и пометить непрочитанными».
// One at a time per letter: the card and the details both have the button, and a second click must not send twice.
const unsubscribing = new Set();
function unsubscribeMarketing(item) {
  if (unsubscribing.has(item.id)) return;
  unsubscribing.add(item.id);
  const sender = item.senderName || 'рассылки';
  let cancelled = false;
  const timer = setTimeout(async () => {
    if (cancelled) return;
    try {
      const result = await api(`/api/messages/${encodeURIComponent(item.id)}/unsubscribe`, { method: 'POST', signal: AbortSignal.timeout(30_000) });
      if (result.method !== 'link') markUnsubscribed(item.id, result.method);
      if (result.method === 'link') window.open(result.url, '_blank', 'noopener');
      const lead = result.method === 'link' ? `Открыта страница отписки от ${sender}: подтвердите отписку там. `
        : result.method === 'mailto' ? `Письмо об отписке от ${sender} отправлено. ` : `Вы отписались от ${sender}. `;
      // Only a «Маркетинг» mailing goes to the Gmail Trash after it; another letter (a bank, an event) stays where it is.
      if (!shared.marketingMessages.some(mail => mail.id === item.id)) {
        render();
        return void showToast(lead.trim());
      }
      if (!await trashMail(item, { lead })) { render(); showToast(lead.trim()); }
    } catch (error) {
      // The message bar may be scrolled away; the toast is always in view.
      setMessage(error.message, 'error');
      showToast(error.message);
    } finally { unsubscribing.delete(item.id); }
  }, 6_000);
  showToast(`Отписываюсь от ${sender}…`, { actionLabel: 'Отменить', onAction: () => { cancelled = true; clearTimeout(timer); unsubscribing.delete(item.id); showToast('Отписка отменена.'); } });
}

// «Скрыть отправителя» in the details: letters from that exact address leave every tab, the calendar and the counters, now
// and after later checks; security letters stay. Gmail and Google Calendar are not touched, so it can always be undone.
const isMutedSender = item => shared.mutedSenders.some(sender => cleanAddress(sender.email) === cleanAddress(item.senderEmail));
const canMute = item => shared.activeCategory !== 'trash' && Boolean(cleanAddress(item.senderEmail));
function setMutedSenders(list) {
  // Every poll brings the list: the menu is rebuilt only when it has changed.
  if (JSON.stringify(list) === JSON.stringify(shared.mutedSenders)) return;
  shared.mutedSenders = list;
  renderMutedSenders();
}
const mutedRequest = (path, body) => api(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(15_000) });
async function muteSender(item) {
  shared.mailEpoch++;
  const { email, mutedSenders: next } = await mutedRequest('/api/muted-senders', { id: item.id });
  shared.mailEpoch++;
  const isMuted = mutedFilter(next);
  await Promise.all([...shared.allMessages, ...shared.hiddenMessages, ...shared.marketingMessages].filter(isMuted).map(mail => collapseCard(findCard(mail.id))));
  setMutedSenders(next);
  applyServerLists();
  quietRender();
  void loadCalendarSync();
  showToast(isMuted(item) ? `Письма от ${email} скрыты. В Gmail ничего не изменилось.` : `Письма от ${email} скрыты, кроме «Безопасности». В Gmail ничего не изменилось.`, { actionLabel: 'Отменить', onAction: () => void unmuteSender(email) });
}
async function unmuteSender(email) {
  try {
    const result = await mutedRequest('/api/muted-senders/remove', { email });
    shared.mailEpoch++;
    setMutedSenders(result.mutedSenders);
    await loadSavedMessages();
    quietRender();
    showToast(`Письма от ${email} снова показываются.`);
  } catch (error) { setMessage(error.message, 'error'); }
}
// «⋯ → Почта → Скрытые отправители».
function renderMutedSenders() {
  const list = $('#muted-list');
  $('#muted-note').textContent = shared.mutedSenders.length
    ? 'Письма из «Безопасности» всё равно видны. В Gmail ничего не меняется, события в Google Календаре остаются.'
    : 'Пока никого. Отправителя можно скрыть в подробностях письма.';
  list.replaceChildren(...shared.mutedSenders.map(({ email, name }) => {
    const row = document.createElement('li');
    const sender = document.createElement('span');
    sender.className = 'muted-sender';
    if (name && cleanAddress(name) !== cleanAddress(email)) sender.append(name);
    const address = document.createElement('span');
    address.className = 'muted-sender-address';
    address.textContent = email;
    sender.append(address);
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = 'Вернуть';
    button.setAttribute('aria-label', `Снова показывать письма от ${email}`);
    button.addEventListener('click', async event => {
      // The row goes with the click: without this the menu would take it for a click outside and close.
      event.stopPropagation();
      const index = [...list.children].indexOf(row);
      button.disabled = true;
      await unmuteSender(email);
      button.disabled = false;
      // The keyboard stays in the menu, on the row that took this one's place, scrolled into view: the next Enter must not bring back a sender out of sight.
      if (!button.isConnected && moreMenu.open) {
        const buttons = list.querySelectorAll('button');
        (buttons[Math.min(index, buttons.length - 1)] || moreMenu.querySelector('[data-section="mail"] > summary')).focus();
      }
    });
    row.append(sender, button);
    return row;
  }));
}

// The sender, the headline and the offer link are the same on both kinds of cards, so a click does the same in every tab.
// The sender: a button that leaves only their letters; plain text without a name, or when the list is already theirs.
function cardSender(item) {
  const content = `<svg class="meta-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="3.5"/><path d="M5 20c.8-3.6 3.6-5.5 7-5.5s6.2 1.9 7 5.5"/></svg><span class="mail-sender-name">${escapeText(item.senderName || '')}</span>`;
  return senderOf(item) && senderOf(item) !== openSender()
    ? `<button type="button" class="mail-sender" title="Показать только письма этого отправителя">${content}</button>`
    : `<span class="mail-sender">${content}</span>`;
}
// The headline: plain text, so a click on it toggles the details like the rest of the card; Gmail opens from the details.
const cardHeadline = item => `<span class="mail-headline-text">${escapeText(item.headline || item.subject || 'Важное письмо')}</span>`;
// The seller's page, only for a mailing with a valid http(s) link.
function cardOffer(item) {
  let url;
  try { url = new URL(item.url); } catch { return ''; }
  if (!/^https?:$/.test(url.protocol)) return '';
  return `<a class="offer-link" href="${escapeText(url.href)}" target="_blank" rel="noreferrer nofollow" title="${escapeText(`Перейти к предложению: ${url.host}`)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 17 17 7"/><path d="M9 7h8v8"/></svg><span class="offer-label">Открыть предложение</span></a>`;
}

// One short line per offer: sender, the gain, last day and promo code; a click opens the same details as on a letter.
function renderMarketingCard(item, archived = false) {
  const card = document.createElement('article');
  card.dataset.messageId = item.id;
  card.tabIndex = -1;
  card.className = `card is-marketing${archived ? ' archived-mail' : ''}${item.isRead !== true ? ' unread-mail' : ''}`;
  const until = item.until ? eventCountdown(item.until) : null;
  const untilText = item.until ? `до ${new Intl.DateTimeFormat(uiLocale(), { day: 'numeric', month: 'short' }).format(new Date(`${item.until}T12:00:00`)).replace('.', '')}` : '';
  const actionLabel = archived ? 'Вернуть в список' : 'В архив';
  card.innerHTML = `<div class="mkt-row">
      ${cardSender(item)}
      <span class="mkt-headline">${cardHeadline(item)}</span>
      ${untilText ? `<span class="mkt-until${until?.soon ? ' is-soon' : ''}" title="Последний день предложения">${escapeText(untilText)}</span>` : ''}
      ${item.code ? `<button type="button" class="mkt-code" title="Скопировать промокод">${escapeText(item.code)}</button>` : ''}
      ${item.unsubscribed ? `<span class="mkt-unsubscribed" title="${item.unsubscribed === 'mailto' ? 'Письмо об отписке отправлено' : 'Отписка принята рассылкой'}">Отписано</span>` : ''}
      ${cardOffer(item)}
      <div class="mail-title-actions"><button type="button" class="mkt-unsub" aria-label="Отписаться от рассылки" title="Отписаться от рассылки"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12V6H4v12h9"/><path d="m4 7 8 6 8-6"/><path d="M16 18h6"/></svg></button><button type="button" class="mail-action" aria-label="${actionLabel}" title="${actionLabel}">${archived ? restoreMailIcon : archiveMailIcon}</button><button type="button" class="mail-trash" aria-label="Удалить в корзину Gmail" title="Удалить в корзину Gmail">${trashMailIcon}</button><button type="button" class="mail-expand" aria-expanded="false" aria-controls="details-${escapeText(item.id)}" aria-label="Подробнее" title="Подробнее"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></button></div>
    </div>
    ${item.details ? `<p class="mkt-details">${escapeText(item.details)}</p>` : ''}
    <div class="mail-details" id="details-${escapeText(item.id)}"><div class="mail-details-inner"></div></div>`;
  if (expandedIds.has(item.id)) setCardExpanded(card, true);
  card.querySelector('button.mail-sender')?.addEventListener('click', () => showSender(item));
  const unsub = card.querySelector('.mkt-unsub');
  if (!canUnsubscribe(item)) unsub.remove();
  else unsub.addEventListener('click', () => unsubscribeMarketing(item));
  card.querySelector('.mkt-code')?.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(item.code); showToast(`Промокод ${item.code} скопирован.`); }
    catch { setMessage('Не удалось скопировать промокод. Попробуйте ещё раз.', 'error'); }
  });
  const trashButton = card.querySelector('.mail-trash');
  trashButton.addEventListener('click', async () => {
    trashButton.disabled = true;
    if (!await trashMail(item)) trashButton.disabled = false;
  });
  const actionButton = card.querySelector('.mail-action');
  actionButton.addEventListener('click', async () => {
    actionButton.disabled = true;
    if (!(archived ? await restoreMails([item.id]) : await archiveMail(item))) actionButton.disabled = false;
  });
  return card;
}

const noReplyIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5h14v10H10l-4 4v-4H5Z"/><path d="m10 8 4 4M14 8l-4 4"/></svg>';
const noReplyHint = 'Убрать письмо из «Ждут ответа». Оно останется в списке, в Gmail ничего не меняется';

function renderMailCard(item, archived = false) {
  // In an own category a mailing is a letter like any other: the ordinary card, with the headline and summary the model
  // wrote for it (the subject until then).
  if (item.marketing && !isCustomCategory(shared.activeCategory) && shared.activeCategory !== 'all') return renderMarketingCard(item, archived);
  if (item.marketing && !item.summary) item = { ...item, headline: item.subject };
  const card = document.createElement('article');
  card.dataset.messageId = item.id;
  card.tabIndex = -1;
  const isRead = item.isRead === true;
  card.className = `card${archived ? ' archived-mail' : ''}${!isRead ? ' unread-mail' : ''}`;
  const actionLabel = archived ? 'Вернуть в список' : 'В архив';
  const category = categoryOf(item);
  card.dataset.category = category;
  const nearestEvent = archived ? null : nearestUpcomingEvent(item.events);
  // The card chip is only for the coming week; later events stay in the calendar.
  const nearestCountdown = nearestEvent && eventCountdown(nearestEvent.date);
  const countdown = nearestCountdown && nearestCountdown.days <= 7 ? nearestCountdown : null;
  const eventChip = countdown
    ? `<span class="event-chip${countdown.soon ? ' is-soon' : ''}" title="${escapeText(`${tr(eventKinds[nearestEvent.kind] || 'Событие')}: ${nearestEvent.title}, ${new Intl.DateTimeFormat(uiLocale(), { day: 'numeric', month: 'long' }).format(new Date(`${nearestEvent.date}T12:00:00`))}`)}">${categoryIcon('appointments')}${escapeText(capitalize(countdown.label))}</span>`
    : '';
  // Answered or marked «Ответ не нужен»: the reply buttons stay, but quiet like the other actions (index.html).
  card.classList.toggle('is-replied', Boolean(item.replied));
  card.classList.toggle('is-no-reply', replyNotNeeded(item));
  const noReplyChip = replyNotNeeded(item) ? `<span class="event-chip no-reply-chip">${noReplyIcon}<span>Ответ не нужен</span></span>` : '';
  // One press clears the letter while «Ждут ответа» is on; otherwise the same button is in the details.
  const noReplyButton = shared.replyFilter && awaitsReply(item) ? `<button type="button" class="no-reply-button" title="${noReplyHint}">${noReplyIcon}<span>Ответ не нужен</span></button>` : '';
  const repliedChip = item.replied ? '<span class="event-chip replied-chip"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>Отвечено</span>' : '';
  // A one-time code of a letter under a day old (`signInCode` from the server).
  const codeChip = item.signInCode && shared.activeCategory !== 'trash'
    ? `<button type="button" class="code-chip"><span class="code-value">${escapeText(item.signInCode)}</span><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M15 5H6a2 2 0 0 0-2 2v9"/></svg><span>Скопировать код</span></button>`
    : '';
  card.innerHTML = `<div class="mail-title-row"><h2 class="mail-headline">${cardHeadline(item)}</h2>
    <div class="mail-title-actions">${canUnsubscribe(item) ? `<button type="button" class="mkt-unsub" aria-label="Отписаться от рассылки" title="Отписаться от рассылки"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12V6H4v12h9"/><path d="m4 7 8 6 8-6"/><path d="M16 18h6"/></svg></button>` : ''}<button type="button" class="mail-action" aria-label="${actionLabel}" title="${actionLabel}">${archived ? restoreMailIcon : archiveMailIcon}</button><button type="button" class="mail-trash" aria-label="Удалить в корзину Gmail" title="Удалить в корзину Gmail">${trashMailIcon}</button>${item.canReply ? `<button type="button" class="mail-reply-gpt" aria-label="Ответ в ChatGPT" title="Ответ в ChatGPT: открыть ChatGPT с готовым промптом и текстом письма"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5h14v10H10l-4 4v-4H5Z"/><path d="M12 7.5v5M9.5 10h5"/></svg></button><button type="button" class="mail-reply-local" aria-label="Быстрый ответ" title="Быстрый ответ: черновик локальной моделью во всплывающем окне"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4 20 1-4L16 5l3 3L8 19l-4 1Z"/><path d="m14 7 3 3"/></svg></button>` : ''}<button type="button" class="mail-expand" aria-expanded="false" aria-controls="details-${escapeText(item.id)}" aria-label="Подробнее" title="Подробнее"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></button></div></div>
    <p class="mail-meta">${cardSender(item)}<span class="mail-date" title="${escapeText(formatDate(item.date))}"><svg class="meta-icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/></svg>${escapeText(cardDateParts(item.date).day)}</span><span class="mail-when"><time datetime="${escapeText(item.date)}" title="${escapeText(formatDate(item.date))}"><svg class="meta-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M12 7.5V12l3 2"/></svg>${escapeText(cardDateParts(item.date).time)}</time></span>${codeChip}${eventChip}${repliedChip}${noReplyChip}${noReplyButton}${item.unsubscribed ? `<span class="mkt-unsubscribed" title="${item.unsubscribed === 'mailto' ? 'Письмо об отписке отправлено' : 'Отписка принята рассылкой'}">Отписано</span>` : ''}${cardOffer(item)}</p>
    <div class="summary-plate"><div class="ai-summary">${summaryHtml(item.summary || '')}</div></div>
    <div class="mail-details" id="details-${escapeText(item.id)}"><div class="mail-details-inner"></div></div>`;
  if (expandedIds.has(item.id)) setCardExpanded(card, true);
  card.querySelector('button.mail-sender')?.addEventListener('click', () => showSender(item));
  card.querySelector('.mkt-unsub')?.addEventListener('click', () => unsubscribeMarketing(item));
  card.querySelector('.code-chip')?.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(item.signInCode); showToast(`Код ${item.signInCode} скопирован.`); }
    catch { setMessage('Не удалось скопировать код. Попробуйте ещё раз.', 'error'); }
  });
  const trashButton = card.querySelector('.mail-trash');
  trashButton.addEventListener('click', async () => {
    trashButton.disabled = true;
    if (!await trashMail(item)) trashButton.disabled = false;
  });
  // Reply buttons only on letters that can take a reply (`canReply` from the server: no no-reply senders, lists, robots).
  card.querySelector('.mail-reply-gpt')?.addEventListener('click', () => void openReplyInChatGpt(item));
  const replyButton = card.querySelector('.mail-reply-local');
  replyButton?.addEventListener('click', () => openReplyPopover(replyButton, item));
  card.querySelector('.no-reply-button')?.addEventListener('click', () => void setAwaitingReply(item, false));
  if (replyInline.has(item.id)) renderReplyDraft(card, item);
  syncReplyMark(card);
  syncAttachMark(card);
  const actionButton = card.querySelector('.mail-action');
  actionButton.addEventListener('click', async () => {
    actionButton.disabled = true;
    if (!(archived ? await restoreMails([item.id]) : await archiveMail(item))) actionButton.disabled = false;
  });
  return card;
}

// Replies. ChatGPT: the tab opens at the click (a later window.open is blocked) and gets the prompt with the letter
// once the server has fetched it from Gmail. Local: the draft from the local model shows under the summary, editable,
// with «Копировать» and «Открыть ответ в Gmail» (a new Gmail message to the sender with this text; sending stays manual).
// id → { status: 'busy' | 'ready' | 'error', text, shown, versions, language, … }. `shown` is the language of the text,
// `language` the letter's; `versions` keeps the same reply by language, good for as long as versions[shown] is the text.
const replyDrafts = new Map();
const replyInline = new Set(); // letters whose full draft is open under the details
let replyPopover = null; // { element, item, button }
// Replies the user has changed are also kept in the browser (mail-helpers.js), so a reload does not lose them. In the
// draft: `stored` — what is saved now, `kept` — a rewritten draft that took the place of a saved reply.
const replyStore = (() => { try { return window.localStorage; } catch { return null; } })();
const removedReplies = new Map(); // id → saved reply of a letter archived or trashed on this page: «Отменить» brings it back
const savedReply = id => readReplyDraft(replyStore, shared.currentAccountId, id);
const unsentReplies = () => new Set(savedReplyDrafts(replyStore).filter(({ account }) => account === shared.currentAccountId).map(({ id }) => id));
const replyStamp = draft => JSON.stringify([draft.text, draft.shown]);
function letterState(id) {
  for (const [place, list] of [['list', shared.allMessages], ['list', shared.marketingMessages], ['archive', shared.hiddenMessages], ['trash', shared.trashedMessages]]) {
    const mail = list.find(entry => entry.id === id);
    if (mail) return { place, replied: mail.replied === true };
  }
  return null;
}
// Called after every change of the lists: covers single and bulk moves, their «Отменить» and answers sent from Gmail.
function settleReplies() {
  if (shared.currentAccountId) settleReplyDrafts(replyStore, shared.currentAccountId, removedReplies, letterState);
}
function keepReply(item) {
  const draft = replyDrafts.get(item.id);
  if (draft?.status !== 'ready' || draft.working || !shared.currentAccountId) return;
  const wasStored = Boolean(draft.stored);
  if ((draft.touched || draft.kept) && draft.text.trim()) {
    const stamp = replyStamp(draft);
    if (draft.stored !== stamp && saveReplyDraft(replyStore, shared.currentAccountId, item.id, { ...draft, ...letterState(item.id) })) draft.stored = stamp;
  } else if (draft.stored) {
    // Emptied, or «Вернуть» brought back the model's own draft.
    removeReplyDraft(replyStore, shared.currentAccountId, item.id);
    draft.stored = '';
    if (unsentFilter) heldUnsent.add(item.id);
  }
  const card = findCard(item.id);
  if (card) syncReplyMark(card);
  if (Boolean(draft.stored) !== wasStored) syncUnsentFilter();
}
// Whether there is a draft to show: the one on the page, else the saved one. Otherwise the model has to write it.
function haveReply(item) {
  const draft = replyDrafts.get(item.id);
  if (draft?.status === 'busy' || draft?.touched || draft?.kept) return true;
  const saved = savedReply(item.id);
  if (!saved) return draft?.status === 'ready';
  const { text, shown, language, to, subject } = saved;
  replyDrafts.set(item.id, { status: 'ready', text, shown, language, to, subject, versions: { [shown]: text }, touched: true, suggestions: [], suggestionsTr: [], stored: replyStamp(saved) });
  return true;
}
// «Неотправленный ответ» on the card, put in and taken out in place: the list signature does not know about drafts.
function syncReplyMark(card) {
  const mark = card.querySelector('.draft-chip');
  if (!card.querySelector('.mail-reply-local') || !savedReply(card.dataset.messageId)) mark?.remove();
  else if (!mark) card.querySelector('.mail-meta').insertAdjacentHTML('beforeend', '<span class="event-chip draft-chip" title="Ответ сохранён в этом браузере. Его откроет «Быстрый ответ» или «Ответить»"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4 20 1-4L16 5l3 3L8 19l-4 1Z"/><path d="m14 7 3 3"/></svg>Неотправленный ответ</span>');
}
// The paperclip next to the time, put in and taken out in place when the loaded details know better. The compact rows of
// «Маркетинг» have no place for it.
const attachmentIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11.5 12.2 19.3a5 5 0 0 1-7.1-7.1l8-8a3.3 3.3 0 0 1 4.7 4.7l-8 8a1.6 1.6 0 0 1-2.3-2.3l7.3-7.3"/></svg>';
function syncAttachMark(card) {
  const mark = card.querySelector('.attach-chip');
  if (!hasAttachments(card.dataset.messageId)) mark?.remove();
  else if (!mark) card.querySelector('.mail-when')?.insertAdjacentHTML('beforeend', `<span class="attach-chip" role="img" aria-label="Есть вложения" title="Есть вложения">${attachmentIcon}</span>`);
}
// Saved replies of whole accounts (disconnected ones).
function forgetReplies(ofAccount) {
  for (const { account, id } of savedReplyDrafts(replyStore)) if (ofAccount(account)) removeReplyDraft(replyStore, account, id);
}
async function openReplyInChatGpt(item) {
  const tab = window.open('', '_blank');
  try {
    const { prompt, truncated } = await api(`/api/messages/${encodeURIComponent(item.id)}/reply-prompt`, { method: 'POST', signal: AbortSignal.timeout(20_000) });
    const url = `https://chatgpt.com/?q=${encodeURIComponent(prompt)}`;
    if (tab) { tab.opener = null; tab.location.href = url; } else window.open(url, '_blank', 'noopener');
    if (truncated) showToast('В запрос для ChatGPT вошли только первые 6000 символов письма.');
  } catch (error) {
    tab?.close();
    setMessage(error.message, 'error');
  }
}
// One draft per letter, shown in the quick popover and/or in full under the summary.
async function generateReplyDraft(item, { fresh = false } = {}) {
  if (replyDrafts.get(item.id)?.status === 'busy') return;
  if (dictation?.item.id === item.id) void stopDictation({ discard: true });
  const before = replyDrafts.get(item.id);
  replyDrafts.set(item.id, { status: 'busy' });
  refreshReplyViews(item);
  try {
    // A draft prepared in the background comes at once; «Написать заново» asks for a new one (?fresh=1).
    const result = await withModelWork(api(`/api/messages/${encodeURIComponent(item.id)}/reply-draft${fresh ? '?fresh=1' : ''}`, { method: 'POST', signal: AbortSignal.timeout(180_000) }));
    // The draft shows in the letter's language; the Russian version is kept for the language toggle.
    const language = result.language || 'русский';
    let translation = result.translation || '';
    if (language !== 'русский' && !translation) {
      // The server's own translation did not work out: one more try, otherwise the Russian text shows with its toggle.
      try { translation = (await withModelWork(api(`/api/messages/${encodeURIComponent(item.id)}/reply-translate`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: result.draft, language }), signal: AbortSignal.timeout(180_000) }))).text || ''; }
      catch (error) { setMessage(error.message, 'error'); }
    }
    const suggestions = result.suggestions || [];
    const suggestionsTr = result.suggestionsTranslation || [];
    replyDrafts.set(item.id, {
      status: 'ready', language, text: translation || result.draft, shown: translation ? language : 'русский',
      versions: { русский: result.draft, ...(translation ? { [language]: translation } : {}) },
      touched: false, to: result.to, subject: result.subject, suggestions, suggestionsTr: suggestionsTr.length === suggestions.length ? suggestionsTr : [],
      kept: fresh && Boolean(savedReply(item.id))
    });
    keepReply(item);
  } catch (error) {
    // The user's own text comes back when the model could not write a new one.
    if (before?.status === 'ready' && (before.touched || before.kept) && before.text.trim()) {
      replyDrafts.set(item.id, before);
      setMessage(error.message, 'error');
    } else replyDrafts.set(item.id, { status: 'error', error: error.message });
  }
  refreshReplyViews(item);
}
// Answered: the letter leaves «Ждут ответа» at once, without waiting for the server's lists.
function markReplied(id) {
  patchMail(id, { replied: true });
  syncRender();
}
// The page's own copies of a letter, in every list.
function patchMail(id, change) {
  const patch = list => list.map(mail => mail.id === id ? { ...mail, ...change } : mail);
  shared.allMessages = patch(shared.allMessages);
  shared.hiddenMessages = patch(shared.hiddenMessages);
  shared.marketingMessages = patch(shared.marketingMessages);
  shared.trashedMessages = patch(shared.trashedMessages);
}
// «Ответ не нужен» and «Снова ждёт ответа». A mark made here stands for a while over the server's lists: an answer to an
// earlier request comes back late and still has the old one (withKnownReadStatus()).
const replyMarks = new Map(); // id → { dismissed }
function keepReplyMark(id, dismissed) {
  const mark = { dismissed };
  replyMarks.set(id, mark);
  setTimeout(() => { if (replyMarks.get(id) === mark) replyMarks.delete(id); }, 30_000);
  patchMail(id, { replyDismissed: dismissed });
}
const replyMarking = new Set(); // letters whose mark is on its way
// `undo`: «Отменить» of the mark, { refilter } — with the place where it had switched «Ждут ответа» off.
async function setAwaitingReply(item, awaiting, { undo = null } = {}) {
  const { id } = item;
  if (replyMarking.has(id)) return;
  replyMarking.add(id);
  try {
    // Nothing changes on the page until the mark is saved; the server only writes a small file, so that is at once.
    await api(`/api/messages/${encodeURIComponent(id)}/awaiting-reply`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ awaiting }), signal: AbortSignal.timeout(15_000) });
    keepReplyMark(id, !awaiting);
    const inDetails = document.activeElement?.closest?.('[data-details-action="awaiting"]') && document.activeElement.closest('.card')?.dataset.messageId === id;
    const place = JSON.stringify([shared.activeCategory, openSender()]);
    // The last letter: «Ждут ответа» switches itself off, and the letter stays where it is in the full list.
    const emptied = shared.replyFilter && !senderMessages().some(awaitsReply);
    const card = findCard(id);
    const folds = shared.replyFilter && !awaiting && !emptied && card && !card.classList.contains('is-out');
    if (folds) {
      moveSelectionFrom(card);
      card.classList.add('is-out');
      card.tabIndex = -1;
      await collapseCard(card);
    }
    if (undo?.refilter === place && !unsentFilter) shared.replyFilter = true;
    quietRender();
    if (!folds) {
      const shown = findCard(id);
      // The button was rebuilt: the keyboard stays on it. After «Отменить» it goes to the letter that is back.
      if (inDetails) shown?.querySelector('[data-details-action="awaiting"]')?.focus({ preventScroll: true });
      else if (undo && ($('#toast').contains(document.activeElement) || isIdleFocus())) shown?.focus({ preventScroll: true });
      if (emptied || undo) shown?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    }
    if (!awaiting) showToast('Письмо убрано из «Ждут ответа».', { actionLabel: 'Отменить', onAction: () => void setAwaitingReply(item, true, { undo: { refilter: emptied ? place : '' } }) });
    else showToast('Письмо снова в «Ждут ответа».');
  } catch (error) {
    setMessage(error.message, 'error');
  } finally {
    replyMarking.delete(id);
  }
}
function refreshReplyViews(item) {
  if (replyPopover?.item.id === item.id) fillReplyBox(replyPopover.element, item, { compact: true });
  const card = findCard(item.id);
  if (card) renderReplyDraft(card, item);
}
function closeReplyPopover() {
  if (replyPopover && dictation?.item.id === replyPopover.item.id && !replyInline.has(replyPopover.item.id)) void stopDictation();
  replyPopover?.element.remove();
  replyPopover = null;
  if (heldUnsent.size) syncUnsentFilter();
}
// The pencil: a quick reply in a popover under the button.
function openReplyPopover(button, item) {
  if (replyPopover?.item.id === item.id) return closeReplyPopover();
  closeReplyPopover();
  const element = document.createElement('div');
  element.className = 'reply-draft reply-popover';
  element.setAttribute('role', 'dialog');
  element.setAttribute('aria-label', 'Быстрый ответ');
  document.body.append(element);
  replyPopover = { element, item, button };
  if (haveReply(item)) fillReplyBox(element, item, { compact: true });
  else void generateReplyDraft(item);
  placeReplyPopover();
}
function placeReplyPopover() {
  if (!replyPopover) return;
  const { element, button } = replyPopover;
  if (!button.isConnected) return closeReplyPopover();
  const rect = button.getBoundingClientRect();
  const width = Math.min(420, window.innerWidth - 16);
  element.style.width = `${width}px`;
  element.style.left = `${Math.max(8, Math.min(rect.right - width, window.innerWidth - width - 8))}px`;
  // The side is chosen once the draft is there and then kept: the box grows and shrinks (warning, phrases) without
  // jumping over its button. While the button is on screen, the whole box is too.
  const height = element.offsetHeight;
  const above = replyPopover.above ?? (rect.bottom + 6 + height > window.innerHeight - 8 && rect.top - height - 6 > 8);
  if (replyDrafts.get(replyPopover.item.id)?.status === 'ready') replyPopover.above = above;
  let top = above ? rect.top - height - 6 : rect.bottom + 6;
  if (rect.bottom > 0 && rect.top < window.innerHeight) top = Math.max(8, Math.min(top, window.innerHeight - height - 8));
  element.style.top = `${top}px`;
}
addEventListener('resize', placeReplyPopover);
addEventListener('scroll', placeReplyPopover, { passive: true });
document.addEventListener('pointerdown', event => {
  if (replyPopover && !replyPopover.element.contains(event.target) && !replyPopover.button.contains(event.target)) closeReplyPopover();
}, true);
document.addEventListener('keydown', event => { if (event.key === 'Escape' && replyPopover) { event.stopPropagation(); closeReplyPopover(); } }, true);
// «Ответить» in the details: the full draft in the card, below them.
function openReplyInline(card, item) {
  replyInline.add(item.id);
  if (haveReply(item)) renderReplyDraft(card, item);
  else void generateReplyDraft(item);
}
function renderReplyDraft(card, item) {
  let box = card.querySelector(':scope > .reply-draft');
  if (!replyInline.has(item.id) || !replyDrafts.has(item.id)) { box?.remove(); return; }
  if (!box) {
    box = document.createElement('div');
    box.className = 'reply-draft';
    // After the details, so the letter (summary, «Показать оригинал») is read before the reply.
    card.querySelector('.mail-details')?.after(box);
  }
  fillReplyBox(box, item, { compact: false });
}
// «Развернуть»: the page goes to the full draft below the letter, and once more when the details above it have loaded,
// unless the reader has scrolled or gone elsewhere meanwhile.
let followedReply = ''; // the letter's id
async function scrollToFollowedReply() {
  const id = followedReply;
  const details = id && findCard(id)?.querySelector('.mail-details');
  if (!details) return;
  // The details unfold smoothly: the draft is in its place only after that.
  await Promise.allSettled(details.getAnimations().map(animation => animation.finished));
  if (followedReply !== id) return;
  if (detailsById.get(id)?.status !== 'loading') followedReply = '';
  // The sticky header is left clear by the page's scroll padding.
  findCard(id)?.querySelector(':scope > .reply-draft')?.scrollIntoView({ block: 'nearest', behavior: reducedMotion.matches ? 'auto' : 'smooth' });
}
const unfollowReply = () => { followedReply = ''; };
for (const type of ['wheel', 'touchmove']) addEventListener(type, unfollowReply, { capture: true, passive: true });
// A press outside the draft covers the scrollbar too; typing in the draft does not count as leaving it.
const isInReply = target => Boolean(target.closest?.('.reply-draft'));
addEventListener('pointerdown', event => { if (!isInReply(event.target)) unfollowReply(); }, true);
addEventListener('keydown', event => { if (['PageUp', 'PageDown'].includes(event.key) || !isInReply(event.target)) unfollowReply(); }, true);
// Short language marks for the toggle in the box's header.
const languageCodes = { русский: 'RU', английский: 'EN', нидерландский: 'NL', немецкий: 'DE', французский: 'FR', испанский: 'ES', итальянский: 'IT', португальский: 'PT', польский: 'PL', украинский: 'UK' };
const languageCode = name => languageCodes[name] || (name || '').slice(0, 2).toUpperCase();
// Puts the draft's state into an already built box: text, language toggle, phrases, main button. Nothing is rebuilt,
// so nothing blinks; a change of language fades the text out and in.
function syncReplyBox(box, item, { fade = false } = {}) {
  const draft = replyDrafts.get(item.id);
  if (!draft || !box.querySelector('textarea')) return;
  // Being written (first time or again): the box keeps its size; cubes run over the (faded) text, buttons wait.
  // The same while the text is being translated or improved.
  const busy = draft.status === 'busy' || Boolean(draft.working);
  const listening = dictation?.draft === draft;
  box.classList.toggle('is-busy', busy);
  box.querySelectorAll('textarea, .reply-draft-actions button, .reply-draft-lang button, .reply-draft-assist button, .reply-draft-warning button').forEach(element => { element.disabled = busy; });
  if (draft.status !== 'ready') return;
  const foreign = draft.language && draft.language !== 'русский';
  const to = box.querySelector('.reply-draft-to');
  const toHtml = `Кому: ${escapeText(draft.to || item.senderName || '')}${foreign ? ` · <abbr title="Письмо на языке: ${escapeText(draft.language)}">${escapeText(languageCode(draft.language))}</abbr>` : ''}`;
  if (to && to.innerHTML !== toHtml) to.innerHTML = toHtml;
  // The language switch comes and goes with the letter's language (the box may have been built before it was known).
  let langSwitch = box.querySelector('.reply-draft-lang');
  if (foreign && !langSwitch) {
    langSwitch = document.createElement('span');
    langSwitch.className = 'reply-draft-lang';
    langSwitch.setAttribute('role', 'group');
    langSwitch.setAttribute('aria-label', 'Язык ответа');
    langSwitch.innerHTML = '<button type="button" data-lang="letter"></button><button type="button" data-lang="russian">RU</button>';
    langSwitch.addEventListener('click', event => {
      const choice = event.target.closest('button');
      if (choice) void showReplyLanguage(item, choice.dataset.lang === 'russian' ? 'русский' : replyDrafts.get(item.id).language);
    });
    box.querySelector('.reply-draft-tools')?.prepend(langSwitch);
  } else if (!foreign && langSwitch) langSwitch.remove();
  const showingRussian = draft.shown === 'русский';
  const area = box.querySelector('textarea');
  const setText = () => { if (area.value !== draft.text) area.value = draft.text; };
  if (fade && area.value !== draft.text) {
    area.classList.add('is-fading');
    setTimeout(() => { setText(); area.classList.remove('is-fading'); }, 140);
  } else setText();
  if (foreign) {
    // The chosen language is marked at the click, before its translation is ready.
    const chosen = draft.target || draft.shown;
    for (const button of langSwitch.querySelectorAll('button')) {
      const russian = button.dataset.lang === 'russian';
      if (!russian) button.textContent = languageCode(draft.language);
      button.title = russian ? 'Показать по-русски' : `Показать на языке письма: ${draft.language}`;
      button.setAttribute('aria-label', button.title);
      button.setAttribute('aria-pressed', String(chosen === (russian ? 'русский' : draft.language)));
      button.disabled = busy;
    }
  }
  // Phrases in the language that shows: translated along with the draft, so the block stays and only its words change.
  const chips = box.querySelector('.reply-suggestions');
  if (chips) {
    const phrases = (showingRussian ? draft.suggestions : draft.shown === draft.language ? draft.suggestionsTr : []) || [];
    chips.classList.toggle('is-hidden', !phrases.length);
    const list = chips.querySelector('.reply-suggestion-list');
    const key = phrases.join('\n');
    if (list.dataset.key !== key) {
      list.dataset.key = key;
      list.replaceChildren(...phrases.map((text, index) => Object.assign(document.createElement('button'), { type: 'button', className: 'reply-suggestion', title: 'Дописать к ответу', textContent: `+ ${text}`, value: String(index) })));
    }
  }
  syncReplyAssist(box, draft, { busy, listening });
  const mismatch = replyMismatch(draft);
  const warning = box.querySelector('.reply-draft-warning');
  // Not while dictating: the text is still on its way.
  warning.hidden = !mismatch || listening || busy;
  if (!warning.hidden) {
    warning.querySelector('span').textContent = `Письмо ${inLanguage(draft.language)}, а ответ ${inLanguage(draft.shown)}.`;
    warning.querySelector('button').textContent = `Перевести ${toLanguage(draft.language)}`;
  }
  const send = box.querySelector('.reply-draft-send');
  send.title = mismatch ? `Ответ ${inLanguage(draft.shown)}, письмо ${inLanguage(draft.language)}. После подтверждения ответ отправится без изменений.` : 'Отправить ответ (нажмите ещё раз для подтверждения)';
  // The button is as wide as its question from the start, so the first press does not move the row.
  send.style.setProperty('--question-length', tr(sendQuestion(draft)).length);
  if (box === replyPopover?.element) placeReplyPopover();
}
const replyMismatch = draft => draft.status === 'ready' && Boolean(draft.text.trim()) && draft.shown !== draft.language;
const sendQuestion = draft => replyMismatch(draft) ? `Отправить ${inLanguage(draft.shown)}?` : 'Подтвердить отправку';
// The row under the text: dictation, its language, «Улучшить», «Вернуть».
function syncReplyAssist(box, draft, { busy, listening }) {
  const mic = box.querySelector('.reply-draft-mic');
  if (mic) {
    mic.classList.toggle('is-listening', listening);
    mic.setAttribute('aria-pressed', String(listening));
    mic.querySelector('span').textContent = listening ? 'Стоп' : 'Надиктовать';
    const spoken = dictationLanguage(draft);
    mic.title = listening ? 'Закончить диктовку' : `Надиктовать ответ ${inLanguage(spoken)}`;
    const choice = box.querySelector('.reply-draft-spoken');
    choice.hidden = draft.language === 'русский' || !speechCodes[draft.language];
    choice.textContent = languageCode(spoken);
    choice.title = `Язык диктовки: ${spoken}. Нажмите, чтобы сменить`;
    choice.setAttribute('aria-label', choice.title);
    choice.disabled = busy || listening;
  }
  box.querySelector('textarea').readOnly = listening;
  box.querySelector('.reply-draft-enhance').disabled = busy || !draft.text.trim();
  box.querySelector('.reply-draft-undo').hidden = !draft.undo || listening;
  const ask = box.querySelector('.reply-draft-voice-ask');
  ask.hidden = !draft.voiceAsk;
  if (draft.voiceAsk) ask.querySelector('[data-voice="install"]').hidden = draft.voiceAsk !== 'downloadable';
}
// Every open view of the draft is looked up anew: the list may have been rebuilt while the model was translating, and the
// box that was clicked is then no longer on the page. Every change of the text ends here, so it is also saved here.
function syncReplyViews(item, options) {
  keepReply(item);
  const inline = findCard(item.id)?.querySelector(':scope > .reply-draft');
  const popover = replyPopover?.item.id === item.id ? replyPopover.element : null;
  for (const box of [inline, popover]) if (box) syncReplyBox(box, item, options);
}
// Every change of the text by hand, by voice or by a phrase: its language is looked at anew.
function setReplyText(draft, text) {
  draft.text = text;
  draft.touched = true;
  if (text.trim()) draft.shown = replyTextLanguage(text, draft.language);
}
const keepForUndo = draft => { draft.undo = { text: draft.text, shown: draft.shown, versions: draft.versions, touched: draft.touched }; };
// A model's work on the text of the draft: the box shows it at once and the buttons wait.
let replyWorkError = '';
async function workOnReply(item, draft, path, body, apply) {
  draft.working = true;
  syncReplyViews(item);
  try {
    const result = await withModelWork(api(`/api/messages/${encodeURIComponent(item.id)}/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(180_000) }));
    apply(result.text);
    // An error of an earlier try is out of date now.
    if (replyWorkError && messageText() === replyWorkError) setMessage('');
    replyWorkError = '';
  } catch (error) { replyWorkError = error.message; setMessage(error.message, 'error'); }
  draft.working = false;
  draft.target = '';
  syncReplyViews(item, { fade: true });
}
// Shows the reply in Russian or in the letter's language. Both versions are kept, so switching back and forth is
// instant; after any change of the text the other one is translated anew.
async function showReplyLanguage(item, target) {
  if (dictation?.item.id === item.id) await stopDictation();
  const draft = replyDrafts.get(item.id);
  if (draft?.status !== 'ready' || draft.working || target === draft.shown || !draft.text.trim()) return;
  if (draft.versions[draft.shown] === draft.text && draft.versions[target]) {
    draft.text = draft.versions[target];
    draft.shown = target;
    return syncReplyViews(item, { fade: true });
  }
  draft.target = target;
  const { text, shown } = draft;
  await workOnReply(item, draft, 'reply-translate', { text, language: target }, translated => {
    draft.versions = { [shown]: text, [target]: translated };
    draft.text = translated;
    draft.shown = target;
  });
}
// «Улучшить»: the text in the style of this correspondence, in the language it is written in. «Вернуть» brings the old one back.
async function enhanceReply(item) {
  if (dictation?.item.id === item.id) await stopDictation();
  const draft = replyDrafts.get(item.id);
  if (draft?.status !== 'ready' || draft.working || !draft.text.trim()) return;
  await workOnReply(item, draft, 'reply-enhance', { text: draft.text, language: draft.shown }, improved => {
    keepForUndo(draft);
    draft.text = improved;
    draft.touched = true;
    draft.versions = { [draft.shown]: improved };
  });
}

// Dictation by the browser's speech recognition. On the device where the browser can do it; otherwise the sound goes to
// the browser maker's servers, and that is asked about once, before the first word.
const SpeechRecognizer = window.SpeechRecognition || window.webkitSpeechRecognition;
const speechCodes = { русский: 'ru-RU', английский: 'en-US', нидерландский: 'nl-NL', немецкий: 'de-DE', французский: 'fr-FR', испанский: 'es-ES', итальянский: 'it-IT', португальский: 'pt-PT', польский: 'pl-PL', украинский: 'uk-UA' };
const voiceOnlineKey = 'mailRadar.voiceOnline';
const dictationLanguageKey = 'mailRadar.dictationLanguage';
let dictation = null; // { item, draft, recognition, finished }
const dictationLanguage = draft => storage.get('localStorage', dictationLanguageKey) === 'letter' && speechCodes[draft.language] ? draft.language : 'русский';
async function deviceSpeech(lang) {
  try { return await SpeechRecognizer.available?.({ langs: [lang], processLocally: true }) || 'unavailable'; }
  catch { return 'unavailable'; }
}
async function startDictation(box, item, { online = storage.get('localStorage', voiceOnlineKey) === '1' } = {}) {
  const draft = replyDrafts.get(item.id);
  if (draft?.status !== 'ready' || draft.working || draft.voiceStarting) return;
  draft.voiceStarting = true;
  const lang = speechCodes[dictationLanguage(draft)];
  const device = await deviceSpeech(lang);
  draft.voiceStarting = false;
  if (replyDrafts.get(item.id) !== draft || draft.working || !box.isConnected) return;
  if (device !== 'available' && !online) {
    draft.voiceAsk = device === 'downloadable' ? 'downloadable' : 'online';
    return syncReplyViews(item);
  }
  draft.voiceAsk = '';
  if (dictation) await stopDictation();
  // The model's untouched draft gives way to the user's own words («Вернуть» brings it back); in a text the user has
  // worked on, the words go where the cursor is.
  const area = box.querySelector('textarea');
  const own = draft.touched;
  const before = own ? draft.text.slice(0, area.selectionStart) : '';
  const after = own ? draft.text.slice(area.selectionEnd) : '';
  let kept = false;
  const recognition = new SpeechRecognizer();
  recognition.lang = lang;
  recognition.continuous = true;
  recognition.interimResults = true;
  if (device === 'available') recognition.processLocally = true;
  let finish;
  const session = { item, draft, recognition, finished: new Promise(resolve => { finish = resolve; }) };
  const end = () => {
    finish();
    if (dictation === session) dictation = null;
    syncReplyViews(item);
  };
  recognition.onresult = event => {
    if (session.discarded || replyDrafts.get(item.id) !== draft) return;
    const spoken = [...event.results].map(result => result[0].transcript.trim()).filter(Boolean).join(' ');
    if (!spoken) return;
    if (!kept) { keepForUndo(draft); kept = true; }
    setReplyText(draft, `${before}${before && !/\s$/.test(before) ? ' ' : ''}${spoken}${after && !/^[\s.,!?;:]/.test(after) ? ' ' : ''}${after}`);
    syncReplyViews(item);
  };
  recognition.onerror = event => {
    if (event.error === 'aborted') return;
    const texts = {
      'not-allowed': 'Нет доступа к микрофону. Разрешите его для этой страницы в браузере и в настройках macOS («Конфиденциальность и безопасность» → «Микрофон»).',
      'service-not-allowed': 'Браузер не разрешает распознавание речи. На Mac включите диктовку в настройках клавиатуры или откройте страницу в Chrome.',
      'audio-capture': 'Микрофон не найден.',
      'no-speech': 'Ничего не слышно. Попробуйте ещё раз.',
      network: 'Распознавание речи недоступно: нет связи с сервером браузера.',
      'language-not-supported': 'Браузер не распознаёт речь на этом языке.'
    };
    setMessage(texts[event.error] || 'Не удалось распознать речь. Попробуйте ещё раз.', 'error');
  };
  recognition.onend = end;
  dictation = session;
  try { recognition.start(); }
  catch { end(); setMessage('Не удалось включить микрофон. Попробуйте ещё раз.', 'error'); }
  syncReplyViews(item);
}
// Waits for the last words; a browser that never says it has finished is not waited for longer than two seconds.
async function stopDictation({ discard = false } = {}) {
  const session = dictation;
  if (!session) return;
  if (discard) session.discarded = true;
  try { if (discard) session.recognition.abort(); else session.recognition.stop(); } catch { }
  if (!discard) await Promise.race([session.finished, new Promise(resolve => setTimeout(resolve, 2_000))]);
  session.discarded = true;
  if (dictation === session) dictation = null;
  syncReplyViews(session.item);
}
async function answerVoiceAsk(box, item, choice) {
  const draft = replyDrafts.get(item.id);
  if (!draft) return;
  draft.voiceAsk = '';
  syncReplyViews(item);
  if (choice === 'online') {
    storage.set('localStorage', voiceOnlineKey, '1');
    return startDictation(box, item, { online: true });
  }
  if (choice !== 'install') return;
  showToast('Скачиваю распознавание речи на компьютер…');
  const done = await Promise.resolve(SpeechRecognizer.install({ langs: [speechCodes[dictationLanguage(draft)]], processLocally: true })).catch(() => false);
  if (done) return startDictation(box, item);
  setMessage('Не удалось скачать распознавание речи. Попробуйте ещё раз или диктуйте через интернет.', 'error');
}
function fillReplyBox(box, item, { compact }) {
  const draft = replyDrafts.get(item.id);
  if (!draft) return;
  // One skeleton for «being written» and «ready», built once: later only syncReplyBox() touches it, so the box keeps
  // its size through the first draft and every «Написать заново» (an error gets its own small layout).
  if (draft.status !== 'error' && box.dataset.state === 'built') return syncReplyBox(box, item);
  box.dataset.state = draft.status === 'error' ? 'error' : 'built';
  const foreign = draft.status === 'ready' && draft.language && draft.language !== 'русский';
  const icon = (cls, label, path) => `<button type="button" class="reply-draft-icon ${cls}" aria-label="${label}" title="${label}"><svg viewBox="0 0 24 24" aria-hidden="true">${path}</svg></button>`;
  const tools = [
    icon('reply-draft-retry', 'Написать заново', '<path d="M19 12a7 7 0 1 1-2.05-4.95"/><path d="M19 4.5V8h-3.5"/>'),
    icon('reply-draft-close', 'Закрыть', '<path d="m7 7 10 10M17 7 7 17"/>')
  ].join('');
  const head = `<div class="reply-draft-head"><span class="reply-draft-title">${compact ? 'Быстрый ответ' : 'Черновик ответа'}<svg class="model-cubes" viewBox="0 0 10 7" shape-rendering="crispEdges" aria-hidden="true"><rect class="px-cube" style="--c:0" x="0" y="4" width="3" height="3"/><rect class="px-cube" style="--c:1" x="0" y="4" width="3" height="3"/><rect class="px-cube" style="--c:2" x="0" y="4" width="3" height="3"/></svg></span><span class="reply-draft-tools">${tools}</span></div>`;
  if (draft.status === 'error') box.innerHTML = `${head}<p class="reply-draft-note is-error">${escapeText(draft.error)}</p>`;
  else {
    const labelled = (cls, label, title, path) => `<button type="button" class="reply-draft-tool ${cls}" title="${title}"><svg viewBox="0 0 24 24" aria-hidden="true">${path}</svg><span>${label}</span></button>`;
    const assist = `<div class="reply-draft-assist">${SpeechRecognizer ? `${labelled('reply-draft-mic', 'Надиктовать', 'Надиктовать ответ', '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/>')}<button type="button" class="reply-draft-tool reply-draft-spoken" hidden></button>` : ''}${labelled('reply-draft-enhance', 'Улучшить', 'Исправить и привести к стилю этой переписки, не меняя язык и смысл', '<path d="M11 4l1.8 5.2L18 11l-5.2 1.8L11 18l-1.8-5.2L4 11l5.2-1.8z"/><path d="M19 3v4M17 5h4M19 17v4M17 19h4"/>')}<button type="button" class="reply-draft-tool reply-draft-undo" title="Вернуть текст, который был до этого" hidden>Вернуть</button></div><div class="reply-draft-voice-ask" role="group" aria-label="Распознавание речи" hidden><p>Речь распознаёт браузер, и звук с микрофона уйдёт на серверы его разработчика (Google или Apple). Письма туда не отправляются.</p><button type="button" class="reply-draft-tool" data-voice="install">Скачать и распознавать на компьютере</button><button type="button" class="reply-draft-tool" data-voice="online">Диктовать через интернет</button><button type="button" class="reply-draft-tool" data-voice="cancel">Отмена</button></div><div class="reply-draft-warning" role="status" hidden><span></span><button type="button" class="reply-draft-tool"></button></div>`;
    box.innerHTML = `${head}<p class="reply-draft-to">Кому: ${escapeText(draft.to || item.senderName || '')}${foreign ? ` · <abbr title="Письмо на языке: ${escapeText(draft.language)}">${escapeText(languageCode(draft.language))}</abbr>` : ''}</p><span class="reply-draft-field"><textarea class="reply-draft-text" rows="${compact ? 6 : 8}" aria-label="${tr('Текст ответа')}" placeholder=" "></textarea><span class="reply-draft-busy" role="status"><span class="visually-hidden">Локальная модель пишет ответ…</span><i class="reply-skeleton" style="--w: 62%"></i><i class="reply-skeleton" style="--w: 88%"></i><i class="reply-skeleton" style="--w: 46%"></i></span></span>${assist}<div class="reply-suggestions" role="group" aria-label="Можно дописать"><span class="reply-suggestions-label">Можно дописать</span><span class="reply-suggestion-list"></span></div><div class="reply-draft-actions"><button type="button" class="bulk-archive-button reply-draft-send">Отправить</button><span class="reply-draft-more">${icon('reply-draft-copy', 'Копировать ответ', '<rect x="8" y="8" width="11" height="11" rx="1.5"/><path d="M5 15V6a1 1 0 0 1 1-1h9"/>')}${compact
      ? icon('reply-draft-expand', 'Развернуть под письмом', '<path d="M14 5h5v5M10 19H5v-5M19 5l-6 6M5 19l6-6"/>')
      : icon('reply-draft-gmail', 'Открыть ответ в Gmail', '<path d="M14 5h5v5M19 5l-8 8"/><path d="M17 13v5a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1h5"/>')}</span></div>`;
    const area = box.querySelector('textarea');
    const current = () => replyDrafts.get(item.id) || {};
    const gmailLink = () => `https://mail.google.com/mail/?${shared.currentEmail ? `authuser=${encodeURIComponent(shared.currentEmail)}&` : ''}view=cm&fs=1&to=${encodeURIComponent(current().to || '')}&su=${encodeURIComponent(current().subject || '')}&body=${encodeURIComponent(area.value)}`;
    box.querySelector('.reply-draft-gmail')?.addEventListener('click', () => window.open(gmailLink(), '_blank', 'noopener'));
    area.addEventListener('input', () => {
      setReplyText(current(), area.value);
      current().undo = null;
      syncReplyViews(item);
    });
    box.querySelector('.reply-draft-mic')?.addEventListener('click', () => {
      if (dictation?.item.id === item.id) void stopDictation();
      else void startDictation(box, item);
    });
    box.querySelector('.reply-draft-spoken')?.addEventListener('click', () => {
      storage.set('localStorage', dictationLanguageKey, dictationLanguage(current()) === 'русский' ? 'letter' : 'russian');
      current().voiceAsk = '';
      syncReplyViews(item);
    });
    box.querySelector('.reply-draft-voice-ask').addEventListener('click', event => {
      const choice = event.target.closest('[data-voice]')?.dataset.voice;
      if (choice) void answerVoiceAsk(box, item, choice);
    });
    box.querySelector('.reply-draft-enhance').addEventListener('click', () => void enhanceReply(item));
    box.querySelector('.reply-draft-undo').addEventListener('click', () => {
      Object.assign(current(), current().undo, { undo: null });
      syncReplyViews(item, { fade: true });
    });
    box.querySelector('.reply-draft-warning button').addEventListener('click', () => void showReplyLanguage(item, current().language));
    // A chosen phrase goes to the end of the reply as its own paragraph (or line, if the reply has no blank lines).
    box.querySelector('.reply-suggestion-list').addEventListener('click', event => {
      const chip = event.target.closest('.reply-suggestion');
      if (!chip) return;
      // Added to both versions of the reply (Russian and the letter's language), so the switch stays instant.
      const draft = current();
      const index = Number(chip.value);
      const phrases = { [draft.language]: draft.suggestionsTr?.[index] || '', русский: draft.suggestions?.[index] || '' };
      const join = (base, text) => `${base.trimEnd()}${/\n\s*\n/.test(base) ? '\n\n' : base.trim() ? '\n' : ''}${text}`;
      const paired = draft.versions[draft.shown] === draft.text;
      draft.text = join(draft.text, phrases[draft.shown] || chip.textContent.slice(2));
      draft.versions = paired ? Object.fromEntries(Object.entries(draft.versions).filter(([name]) => phrases[name]).map(([name, text]) => [name, join(text, phrases[name])])) : {};
      draft.touched = true;
      draft.undo = null;
      draft.suggestions = draft.suggestions.filter((_, position) => position !== index);
      if (draft.suggestionsTr?.length) draft.suggestionsTr = draft.suggestionsTr.filter((_, position) => position !== index);
      syncReplyViews(item);
    });
    // Sending cannot be undone: the first press asks, the second one sends (the question goes away after 4 s). A
    // reply in another language than the letter's can be sent too, but the question names its language.
    const send = box.querySelector('.reply-draft-send');
    let armed = 0;
    const disarm = () => { clearTimeout(armed); armed = 0; send.classList.remove('is-armed'); send.textContent = 'Отправить'; syncReplyBox(box, item); };
    send.addEventListener('click', async () => {
      if (dictation?.item.id === item.id) { await stopDictation(); disarm(); return; }
      if (!armed) {
        send.classList.add('is-armed');
        send.textContent = sendQuestion(current());
        armed = setTimeout(disarm, 4_000);
        return;
      }
      clearTimeout(armed);
      send.disabled = true;
      send.textContent = 'Отправляю…';
      try {
        const result = await api(`/api/messages/${encodeURIComponent(item.id)}/reply-send`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: area.value, to: current().to }), signal: AbortSignal.timeout(30_000) });
        replyDrafts.delete(item.id);
        removedReplies.delete(item.id);
        removeReplyDraft(replyStore, shared.currentAccountId, item.id);
        replyInline.delete(item.id);
        if (replyPopover?.item.id === item.id) closeReplyPopover();
        syncUnsentFilter();
        refreshReplyViews(item);
        markReplied(item.id);
        showToast(`Ответ отправлен: ${result.to}.`);
      } catch (error) {
        send.disabled = false;
        disarm();
        setMessage(error.message, 'error');
      }
    });
    box.querySelector('.reply-draft-copy').addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(area.value); }
      catch { area.select(); document.execCommand('copy'); }
      showToast('Ответ скопирован.');
    });
    box.querySelector('.reply-draft-expand')?.addEventListener('click', () => {
      closeReplyPopover();
      const card = findCard(item.id);
      // The details open too: the full draft stands below the letter.
      if (!card) return;
      if (!expandedIds.has(item.id)) toggleCardDetails(card);
      openReplyInline(card, item);
      card.querySelector(':scope > .reply-draft textarea')?.focus({ preventScroll: true });
      followedReply = item.id;
      void scrollToFollowedReply();
    });
    syncReplyBox(box, item);
  }
  box.querySelector('.reply-draft-close').addEventListener('click', () => {
    if (compact) return closeReplyPopover();
    if (dictation?.item.id === item.id) void stopDictation();
    replyInline.delete(item.id);
    box.remove();
    if (heldUnsent.size) syncUnsentFilter();
  });
  box.querySelector('.reply-draft-retry')?.addEventListener('click', () => void generateReplyDraft(item, { fresh: true }));
  if (compact) placeReplyPopover();
}

// Letters on screen go first in the server's prefetch queue (details and reply drafts made ahead of the click).
let prefetchTimer = 0;
let prefetchSent = '';
function prefetchVisible() {
  clearTimeout(prefetchTimer);
  prefetchTimer = setTimeout(() => {
    if (document.hidden || shared.activeCategory === 'marketing' || shared.activeCategory === 'trash') return;
    const ids = [...cards.querySelectorAll('.card[data-message-id]:not(.is-out)')].filter(card => { const rect = card.getBoundingClientRect(); return rect.bottom > 0 && rect.top < window.innerHeight; }).slice(0, 6).map(card => card.dataset.messageId);
    const key = ids.join(',');
    if (!ids.length || key === prefetchSent) return;
    prefetchSent = key;
    void api('/api/prefetch', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ids }) }).catch(() => {});
  }, 900);
}
addEventListener('scroll', prefetchVisible, { passive: true });

const mapsUrl = query => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;

// The address stands in the button: the mute takes everyone who writes from it, so it has to be seen before the click.
function muteButton(item) {
  if (!canMute(item)) return '';
  const address = `<span class="details-mute-address">${escapeText(cleanAddress(item.senderEmail))}</span>`;
  return isMutedSender(item)
    ? `<button type="button" class="details-link details-mute" data-details-action="unmute"><span>Снова показывать отправителя</span>${address}</button>`
    : `<button type="button" class="details-link details-mute" data-details-action="mute" title="Не показывать в Mail Radar письма с этого адреса, кроме писем из «Безопасности». В Gmail ничего не меняется"><span>Скрыть отправителя</span>${address}</button>`;
}

// Quick navigation from a mail's details: every event with calendar, Google Calendar and map links, then the places.
function renderDetailsNavigation(item) {
  const events = [...(item?.events || [])].sort((a, b) => a.date.localeCompare(b.date));
  const eventLocations = new Set(events.map(event => (event.location || '').toLowerCase()).filter(Boolean));
  const eventRows = events.map((event, index) => {
    const date = new Date(`${event.date}T12:00:00`);
    const countdown = eventCountdown(event.date);
    const meta = [countdown ? capitalize(countdown.label) : '', new Intl.DateTimeFormat(uiLocale(), { weekday: 'long', day: 'numeric', month: 'long' }).format(date), event.location].filter(Boolean).join(' · ');
    return `<div class="details-event${countdown?.soon ? ' is-soon' : ''}" data-calendar-date="${escapeText(event.date)}" title="Показать этот день в календаре">
      <span class="details-event-date"><strong>${date.getDate()}</strong><span>${escapeText(new Intl.DateTimeFormat(uiLocale(), { month: 'short' }).format(date).replace('.', ''))}</span></span>
      <div class="details-event-body"><p class="details-event-title">${escapeText(event.title)}</p><p class="details-event-meta">${escapeText(meta)}</p>
        <div class="details-links">
          <span class="calendar-action-slot" data-event-index="${index}"></span>
          ${event.location ? `<a class="details-link" href="${escapeText(mapsUrl(event.location))}" target="_blank" rel="noreferrer">На карте</a>` : ''}
        </div></div></div>`;
  }).join('');
  const places = (detailsById.get(item?.id)?.data?.places || []).filter(place => !eventLocations.has(place.toLowerCase()));
  const placeList = places.map(place => `<li><a href="${escapeText(mapsUrl(place))}" target="_blank" rel="noreferrer">${escapeText(place)}</a></li>`).join('');
  return `${eventRows ? `<section class="details-events"><h4>${events.length === 1 ? 'Событие' : 'События'}</h4>${eventRows}</section>` : ''}
    ${placeList ? `<section class="details-places"><h4>Где</h4><ul>${placeList}</ul></section>` : ''}
    ${item ? `<div class="details-footer">
      ${item.canReply ? '<button type="button" class="details-link is-reply" data-details-action="reply">Ответить</button>' : ''}
      ${awaitsReply(item) ? `<button type="button" class="details-link" data-details-action="awaiting" title="${noReplyHint}">Ответ не нужен</button>`
        : replyNotNeeded(item) ? '<button type="button" class="details-link" data-details-action="awaiting" title="Вернуть письмо в «Ждут ответа»">Снова ждёт ответа</button>' : ''}
      ${item.viewUrl ? `<a class="details-link" href="${escapeText(gmailUrl(item.viewUrl))}" target="_blank" rel="noreferrer">Открыть в Gmail</a>` : ''}
      ${canUnsubscribe(item) ? '<button type="button" class="details-link" data-details-action="unsubscribe">Отписаться</button>' : ''}
      ${muteButton(item)}
      ${shared.hiddenMessages.some(mail => mail.id === item.id)
        ? '<button type="button" class="details-link" data-details-action="restore">Вернуть из архива</button>'
        : '<button type="button" class="details-link" data-details-action="archive">В архив</button>'}
      <button type="button" class="details-link is-danger" data-details-action="trash">Удалить</button>
    </div>` : ''}`;
}

// Selects the day in the page calendar, paging to its month only when it is not already shown.
function showInCalendar(date) {
  const target = new Date(`${date}T12:00:00`);
  const shown = shared.calendarExpanded ? 3 : 1;
  const diff = (target.getFullYear() - shared.calendarMonth.getFullYear()) * 12 + target.getMonth() - shared.calendarMonth.getMonth();
  if (diff < 0 || diff >= shown) {
    shared.calendarMonth = new Date(target.getFullYear(), target.getMonth(), 1);
    shared.selectedCalendarDate = date;
    renderCalendar();
    slideCalendar(Math.sign(diff));
  } else {
    shared.selectedCalendarDate = date;
    renderCalendar();
  }
  const day = document.querySelector(`.calendar-day[data-date="${date}"]`);
  if (!day) return;
  day.scrollIntoView({ block: 'nearest', behavior: reducedMotion.matches ? 'auto' : 'smooth' });
  day.focus({ preventScroll: true });
  day.classList.add('is-located');
  day.addEventListener('animationend', () => day.classList.remove('is-located'), { once: true });
}

// From the calendar back to the list: show the mail, open its details and highlight the card.
function openMailCard(id) {
  if (!shared.allMessages.some(item => item.id === id)) return;
  let card = findCard(id);
  if (!card) {
    shared.activeCategory = 'all';
    shared.searchQuery = '';
    shared.senderFilter = null;
    $('#mail-search').value = '';
    render();
    card = findCard(id);
  }
  if (!card) return;
  if (!expandedIds.has(id)) toggleCardDetails(card);
  card.scrollIntoView({ block: 'start', behavior: reducedMotion.matches ? 'auto' : 'smooth' });
  card.focus({ preventScroll: true });
  card.classList.add('is-located');
  card.addEventListener('animationend', event => { if (event.animationName === 'card-located') card.classList.remove('is-located'); });
}

const expandedIds = new Set();
const detailsById = new Map();
const originalsById = new Map(); // id → { open, status: 'loading' | 'ready' | 'error', text, truncated, error }

function setCardExpanded(card, expanded) {
  card.classList.toggle('is-expanded', expanded);
  const toggle = card.querySelector('.mail-expand');
  toggle.setAttribute('aria-expanded', String(expanded));
  toggle.setAttribute('aria-label', expanded ? 'Свернуть' : 'Подробнее');
  toggle.title = expanded ? 'Свернуть' : 'Подробнее';
  if (expanded) fillDetails(card);
}

// «Показать оригинал» in the details: the letter's own text, fetched from Gmail at the first click. It does not wait for
// the model, so it works while the summary is being written or has failed.
const originalSlot = '<section class="details-original"></section>';
// The original text with its links: \u0001label\u0002url\u0003 from the server becomes a link with that label (http(s) and
// mailto only); bare addresses in the rest of the text are linked as everywhere.
function originalHtml(text) {
  return String(text).split(/(\u0001[^\u0001-\u0003]*\u0002[^\u0001-\u0003]*\u0003)/).map(part => {
    const link = part.match(/^\u0001([^\u0001-\u0003]*)\u0002([^\u0001-\u0003]*)\u0003$/);
    if (!link) return linkifyText(part);
    const [, label, url] = link;
    if (!/^(https?:|mailto:)/i.test(url)) return escapeText(label);
    return `<a class="text-link" href="${escapeText(url)}" title="${escapeText(url)}"${url.startsWith('mailto:') ? '' : ' target="_blank" rel="noreferrer noopener"'}>${escapeText(label)}</a>`;
  }).join('');
}
function renderOriginal(inner, id) {
  const section = inner.querySelector('.details-original');
  if (!section) return;
  const state = originalsById.get(id);
  const open = Boolean(state?.open);
  const body = !open ? ''
    : state.status === 'loading' ? '<p class="details-note" role="status">Загружаю письмо из Gmail…</p>'
    : state.status === 'error' ? `<p class="details-original-error">${escapeText(state.error)}</p>`
    : state.text ? `<div class="details-original-text" tabindex="0" role="region" aria-label="Оригинал письма">${originalHtml(state.text)}</div>${state.truncated ? '<p class="details-note">Письмо очень длинное: показано только начало.</p>' : ''}`
    : '<p class="details-note">В письме нет текста.</p>';
  section.innerHTML = `<button type="button" class="details-original-toggle" aria-expanded="${open}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>${open ? 'Скрыть оригинал' : 'Показать оригинал'}</button>${body}`;
  section.querySelector('.details-original-toggle').addEventListener('click', () => {
    void toggleOriginal(id);
    // The button was rebuilt: keyboard focus stays on it.
    section.querySelector('.details-original-toggle').focus({ preventScroll: true });
  });
}
async function toggleOriginal(id) {
  const refill = () => { const inner = findCard(id)?.querySelector('.mail-details-inner'); if (inner) renderOriginal(inner, id); };
  const current = originalsById.get(id);
  if (current && (current.open || current.status !== 'error')) {
    current.open = !current.open;
    return refill();
  }
  const state = { open: true, status: 'loading' };
  originalsById.set(id, state);
  refill();
  try { Object.assign(state, await api(`/api/messages/${encodeURIComponent(id)}/original`, { method: 'POST', signal: AbortSignal.timeout(30_000) }), { status: 'ready' }); }
  catch (error) { Object.assign(state, { status: 'error', error: error.message }); }
  refill();
}

function fillDetails(card) {
  const id = card.dataset.messageId;
  const state = detailsById.get(id);
  const inner = card.querySelector('.mail-details-inner');
  const navigation = renderDetailsNavigation(getMailById(id));
  if (!state || state.status === 'loading') {
    inner.innerHTML = `<div class="details-box"><div class="details-loading" role="status"><span class="skeleton-line"></span><span class="skeleton-line is-short"></span><span class="skeleton-line is-meta"></span><span class="details-note">Читаю письмо целиком…</span></div>${originalSlot}${navigation}</div>`;
    renderOriginal(inner, id);
    fillCalendarSlots(inner, getMailById(id));
    return;
  }
  if (state.status === 'error') {
    inner.innerHTML = `<div class="details-box"><div class="details-error"><span>${escapeText(state.error)}</span><button type="button" class="details-retry">Повторить</button></div>${originalSlot}${navigation}</div>`;
    renderOriginal(inner, id);
    inner.querySelector('.details-retry').addEventListener('click', () => loadDetails(id, { retry: true }));
    fillCalendarSlots(inner, getMailById(id));
    return;
  }
  const { summary, points, actions, attachments = [] } = state.data;
  // Attachments open from Gmail in a new tab (PDF, pictures, text) or download (anything else); nothing is stored.
  const sizeText = bytes => bytes >= 1_048_576 ? `${(bytes / 1_048_576).toFixed(1).replace('.', ',')} МБ` : `${Math.max(1, Math.round(bytes / 1024))} КБ`;
  const attachmentList = attachments.length ? `<section class="details-attachments"><h4>Вложения</h4><ul>${attachments.map(file => `<li><a class="details-attachment" href="/api/messages/${encodeURIComponent(id)}/attachments/${encodeURIComponent(file.id)}?name=${encodeURIComponent(file.name)}&type=${encodeURIComponent(file.type)}" target="_blank" rel="noopener" title="Открыть «${escapeText(file.name)}»">${attachmentIcon}<span class="details-attachment-name">${escapeText(file.name)}</span><span class="details-attachment-size">${sizeText(file.size)}</span></a></li>`).join('')}</ul></section>` : '';
  const paragraphs = summary.split(/\n\s*\n/).map(text => `<p>${linkifyText(text.trim())}</p>`).join('');
  const list = (title, items, className) => items.length ? `<section class="${className}"><h4>${title}</h4><ul>${items.map(text => `<li>${linkifyText(text)}</li>`).join('')}</ul></section>` : '';
  inner.innerHTML = `<div class="details-box"><div class="details-body">${paragraphs}</div>${list('Главное', points, 'details-points')}${list('Что сделать', actions, 'details-actions')}${attachmentList}${originalSlot}${navigation}</div>`;
  renderOriginal(inner, id);
  fillCalendarSlots(inner, getMailById(id));
}

async function loadDetails(id, { retry = false } = {}) {
  const current = detailsById.get(id);
  if (current && (current.status === 'loading' || current.status === 'ready') && !retry) return;
  detailsById.set(id, { status: 'loading' });
  const refill = () => { const card = findCard(id); if (card && expandedIds.has(id)) fillDetails(card); };
  refill();
  try {
    // The local model may need a while, especially while a mail check uses it.
    const data = await api(`/api/messages/${encodeURIComponent(id)}/details`, { method: 'POST', signal: AbortSignal.timeout(240_000) });
    // The paperclip is corrected on the card itself, so the list need not be rebuilt for it.
    const inSync = listSignature() === shared.renderedSignature;
    detailsById.set(id, { status: 'ready', data });
    const card = findCard(id);
    if (card) syncAttachMark(card);
    if (inSync) shared.renderedSignature = listSignature();
  } catch (error) {
    detailsById.set(id, { status: 'error', error: error.message.startsWith('Локальный сервер долго отвечает') ? 'Модель не успела ответить. Попробуйте ещё раз.' : error.message });
  }
  refill();
  if (followedReply === id) void scrollToFollowedReply();
}

// Archive, restore and delete from the details footer behave like the buttons on the card.
async function runDetailsAction(card, button) {
  const item = getMailById(card.dataset.messageId);
  if (!item) return;
  // «Ответить» opens the full draft right below the details.
  if (button.dataset.detailsAction === 'reply') {
    openReplyInline(card, item);
    card.querySelector(':scope > .reply-draft')?.scrollIntoView({ block: 'nearest', behavior: reducedMotion.matches ? 'auto' : 'smooth' });
    return;
  }
  if (button.dataset.detailsAction === 'unsubscribe') return unsubscribeMarketing(item);
  if (button.dataset.detailsAction === 'awaiting') return setAwaitingReply(item, !awaitsReply(item));
  button.disabled = true;
  try {
    const action = button.dataset.detailsAction;
    if (action === 'trash') button.disabled = await trashMail(item);
    else if (action === 'mute') await muteSender(item);
    else if (action === 'unmute') { await unmuteSender(cleanAddress(item.senderEmail)); button.disabled = false; }
    else if (action === 'restore') { if (!await restoreMails([item.id])) button.disabled = false; }
    else button.disabled = await archiveMail(item);
  } catch (error) {
    setMessage(error.message, 'error');
    button.disabled = false;
  }
}

function toggleCardDetails(card) {
  const id = card.dataset.messageId;
  const expanded = !expandedIds.has(id);
  if (expanded) expandedIds.add(id);
  else expandedIds.delete(id);
  setCardExpanded(card, expanded);
  if (expanded) void loadDetails(id);
}

// A click anywhere on the card body toggles details; links, buttons, text selection and the details text itself do not.
cards.addEventListener('click', event => {
  const card = event.target.closest('.card[data-message-id]');
  if (!card) return;
  if (event.target.closest('.mail-expand')) return toggleCardDetails(card);
  const detailsAction = event.target.closest('[data-details-action]');
  if (detailsAction) return void runDetailsAction(card, detailsAction);
  // A click on an event row in the details opens its day in the page calendar; its own links and buttons keep working.
  const calendarRow = event.target.closest('[data-calendar-date]');
  if (calendarRow && !event.target.closest('a, button, input, form')) {
    // A hidden event is not among the day's events: «Скрытые события» under them opens to show it.
    if (calendarRow.classList.contains('is-hidden-event')) shared.hiddenEventsOpen = true;
    return showInCalendar(calendarRow.dataset.calendarDate);
  }
  // The reply draft stands in the card outside the details: a click in it must not fold them (the page would jump).
  if (event.target.closest('a, button, input, .mail-details, .reply-draft')) return;
  if (String(getSelection?.() || '').trim()) return;
  toggleCardDetails(card);
});

const isCustomCategory = category => category.startsWith('custom:');
const customCategoryFor = category => shared.customCategories.find(item => `custom:${item.id}` === category);
const customIds = category => new Set(customCategoryFor(category)?.ids || []);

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
let unsentFilter = false;
// Letters whose saved reply was emptied while this filter is on: they stay in the list until the reply box closes, or the
// card would go away under the hands of someone who clears the text to write it anew.
const heldUnsent = new Set();
const unsentShown = () => new Set([...unsentReplies(), ...[...heldUnsent].filter(id => replyInline.has(id) || replyPopover?.item.id === id)]);
const replyFilters = () => ({ replyOnly: shared.replyFilter, unsent: unsentFilter ? unsentShown() : null });
// The sender whose letters alone are shown: { name, category, id } (id — the letter it was opened from). It belongs to the
// tab it was opened in and goes away on a tab switch, or when the tab has no letter from them left.
const openSender = () => (shared.senderFilter?.category === shared.activeCategory ? shared.senderFilter.name : '');
const senderMessages = () => filterMail(categoryMessages(), { sender: openSender() });
function visibleMessages() {
  return filterMail(categoryMessages(), { query: shared.searchQuery, sender: openSender(), ...replyFilters() });
}
function renderReplyFilter() {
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
function setUnsentFilter(on) {
  unsentFilter = on;
  heldUnsent.clear();
}
function renderUnsentFilter() {
  const button = $('#unsent-filter');
  const count = filterMail(senderMessages(), { unsent: unsentReplies() }).length;
  button.classList.toggle('hidden', !count && !unsentFilter);
  button.setAttribute('aria-pressed', String(unsentFilter));
  button.querySelector('.reply-filter-count').textContent = String(count);
}
// A reply was saved or removed: the count at once, the list (when this filter is on) a moment later.
function syncUnsentFilter() {
  renderUnsentFilter();
  if (unsentFilter) syncRender();
}
$('#unsent-filter').addEventListener('click', () => {
  setUnsentFilter(!unsentFilter);
  if (unsentFilter) shared.replyFilter = false;
  quietRender();
});

function showSender(item) {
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
function renderSenderFilter() {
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
function renderSearchElsewhere() {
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

function updateListSummary() {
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

function currentUnreadCount() {
  return shared.allMessages.filter(item => item.isRead !== true).length;
}

// Badge with the number of new mails on an account tab; the open account counts live, the others come from /api/status.
function setAccountCount(element, count) {
  if (!element) return;
  element.textContent = count > 0 ? String(count) : '';
  element.title = count > 0 ? `Новых писем: ${count}` : '';
}

function updateDocumentTitle() {
  const unread = currentUnreadCount();
  setAccountCount(document.querySelector(`.account-count[data-account-id="${CSS.escape(shared.currentAccountId || '')}"]`), unread);
  document.title = unread ? `(${unread}) Mail Radar` : 'Mail Radar';
  void setFaviconBadge(unread > 0);
}

// Red dot on the tab icon while there is unread important mail; works without notification permission.
// The tab icon is the pixel logo drawn in the chosen logo colour, with a square red dot while unread mail waits.
// Draws the logo as on the tab: the smooth envelope in «Классический», the pixel one in «Моно»; an optional unread dot.
function drawLogo(size, { badge = false, color, classic } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const context = canvas.getContext('2d');
  context.scale(size / 64, size / 64);
  const badgeColor = getComputedStyle(document.documentElement).getPropertyValue('--badge-dot').trim() || 'red';
  if (classic) {
    context.fillStyle = color;
    context.beginPath(); context.roundRect(0, 0, 64, 64, 16); context.fill();
    context.fillStyle = '#ffffff';
    context.beginPath(); context.roundRect(12, 20, 40, 28, 6); context.fill();
    context.strokeStyle = color; context.lineWidth = 3.5; context.lineCap = 'round'; context.lineJoin = 'round';
    context.beginPath(); context.moveTo(15, 24); context.lineTo(32, 36.5); context.lineTo(49, 24); context.stroke();
    if (badge) {
      context.beginPath(); context.arc(50, 14, 13, 0, Math.PI * 2);
      context.fillStyle = badgeColor; context.fill();
      context.lineWidth = 4; context.strokeStyle = '#ffffff'; context.stroke();
    }
  } else {
    context.imageSmoothingEnabled = false;
    context.fillStyle = color;
    context.fillRect(0, 0, 64, 64);
    context.fillStyle = '#ffffff';
    for (const [x, y, w, h] of logoPixels) context.fillRect(x * 4, y * 4, w * 4, h * 4);
    if (badge) {
      context.fillStyle = '#ffffff';
      context.fillRect(38, 0, 26, 26);
      context.fillStyle = badgeColor;
      context.fillRect(42, 4, 18, 18);
    }
  }
  return canvas;
}
function logoLook() {
  return { color: getComputedStyle(document.documentElement).getPropertyValue('--logo').trim() || '#2f63d8', classic: document.documentElement.dataset.style !== 'mono' };
}
async function setFaviconBadge(show) {
  const look = logoLook();
  const key = `${show}|${look.color}|${look.classic}`;
  if (key === shared.faviconBadgeShown) return;
  shared.faviconBadgeShown = key;
  try {
    const link = document.querySelector('link[rel="icon"]');
    link.type = 'image/png';
    link.href = drawLogo(64, { ...look, badge: show }).toDataURL('image/png');
  } catch { }
  syncAppIcon(look);
}
// The installed Chrome app gets the same icon (Mail Radar.app keeps its owl, mac/dock-icon.png): sent to the server once per colour and style.
let appIconTimer = 0;
function syncAppIcon(look) {
  const key = `${look.color}|${look.classic}`;
  let sent = '';
  try { sent = localStorage.getItem('mailRadar.appIcon') || ''; } catch { }
  if (sent === key) return;
  clearTimeout(appIconTimer);
  appIconTimer = setTimeout(async () => {
    try {
      const response = await fetch('/api/app-icon', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ icon512: drawLogo(512, look).toDataURL('image/png'), icon192: drawLogo(192, look).toDataURL('image/png') }) });
      if (response.ok) try { localStorage.setItem('mailRadar.appIcon', key); } catch { }
    } catch { }
  }, 1_500);
}
// The envelope of the pixel logo, as [x, y, width, height] cells on a 16×16 grid (the same drawing as in the header).
const logoPixels = [...document.querySelector('.brand-logo-pixel path').getAttribute('d').matchAll(/M(\d+) (\d+)h1v1h-1z/g)].map(match => [Number(match[1]), Number(match[2]), 1, 1]);

function renderSkeletons(count) {
  const status = document.createElement('p');
  status.className = 'visually-hidden';
  status.textContent = 'Загружаю письма…';
  const skeletons = Array.from({ length: count }, () => {
    const card = document.createElement('div');
    card.className = 'card skeleton-card';
    card.setAttribute('aria-hidden', 'true');
    card.innerHTML = '<span class="skeleton-line is-title"></span><span class="skeleton-line is-meta"></span><span class="skeleton-line"></span><span class="skeleton-line is-short"></span>';
    return card;
  });
  return [status, ...skeletons];
}

// User categories: tabs before the archive, a quiet rule line with delete, polling while the model works.
function setCustomCategories(list, { rerender = true } = {}) {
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
function renderCustomRule() {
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
let hiddenCategories = new Set(messageCategories.filter(category => $(`#category-tab-${category}`).hidden));
// A new install: the row that offers three basic tabs (the server drops it when all three are added).
function applyHiddenCategories(list) {
  hiddenCategories = new Set(list);
  for (const category of messageCategories) $(`#category-tab-${category}`).hidden = hiddenCategories.has(category);
  if (hiddenCategories.has(shared.activeCategory)) shared.activeCategory = 'all';
  renderRestoreChips();
  renderCategorySuggest();
  syncList();
}

// The row under the tabs waits for a connected Gmail: before that there is nothing to sort.
const suggestChips = [...document.querySelectorAll('.suggest-chip')];
function renderCategorySuggest() {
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
async function deleteCategory(key) {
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

let animateListSwitch = false;
// Last count per day group, so a re-rendered heading rolls from the old number.
const groupCounts = new Map();

const moveTabIndicator = createSlidingIndicator(categoryTabs, '.category-tab[aria-selected="true"]').move;

// In a narrow window the tabs are one row that scrolls sideways: a faded edge says there are more of them.
// The accounts in the header do the same.
function markEdges(row) {
  const { scrollLeft, clientWidth, scrollWidth } = row;
  row.classList.toggle('has-more-left', narrowPage.matches && scrollLeft > 4);
  row.classList.toggle('has-more-right', narrowPage.matches && scrollLeft + clientWidth < scrollWidth - 4);
}
const markTabEdges = () => markEdges(categoryTabs);
// The tab comes into view with a bit of its neighbour, clear of the faded edge.
function showInRow(row, tab, { margin, behavior }) {
  if (!narrowPage.matches || !tab?.offsetWidth) return;
  const first = tab.offsetLeft - margin;
  const last = tab.offsetLeft + tab.offsetWidth + margin - row.clientWidth;
  const left = Math.max(0, Math.min(first, Math.max(last, row.scrollLeft)));
  if (Math.abs(left - row.scrollLeft) > 1) row.scrollTo({ left, behavior });
}
const showTab = (tab, behavior = reducedMotion.matches ? 'auto' : 'smooth') => showInRow(categoryTabs, tab, { margin: 40, behavior });
const showOpenTab = behavior => showTab(categoryTabs.querySelector('.category-tab[aria-selected="true"]'), behavior);
let shownTab = 'all';
categoryTabs.addEventListener('scroll', markTabEdges, { passive: true });
new ResizeObserver(() => { showOpenTab('auto'); markTabEdges(); }).observe(categoryTabs);

function switchCategory(category) {
  if (category === shared.activeCategory) return;
  shared.activeCategory = category;
  animateListSwitch = !reducedMotion.matches;
  render();
}

// The mail that hotkeys act on: the focused card, else the first card on screen.
function firstCardOnScreen() {
  return [...cards.querySelectorAll('.card[data-message-id]:not(.is-out)')].find(card => {
    const rect = card.getBoundingClientRect();
    return rect.bottom > 0 && rect.top < window.innerHeight;
  }) || null;
}
function targetCard() {
  return document.activeElement?.closest?.('.card[data-message-id]') || (isIdleFocus() ? firstCardOnScreen() : null);
}
// Nothing else holds the keyboard: no field, menu, popover or dialog. A just-clicked category tab counts as idle too.
function isIdleFocus() {
  const active = document.activeElement;
  return (!active || active === document.body || active === document.documentElement || Boolean(active.closest?.('#category-tabs'))) && !moreMenu.open && !modelMenu.open && !shared.dayPopover && !document.querySelector('dialog[open]');
}
// Re-rendering rebuilds the cards: give focus back to the same mail, or pick the first one on screen.
function restoreCardFocus(focusedId, hadIdleFocus) {
  const card = (focusedId && findCard(focusedId)) || (hadIdleFocus && isIdleFocus() ? firstCardOnScreen() : null);
  if (card && document.activeElement !== card) card.focus({ preventScroll: true });
}

// What the list shows: the visible letters in order, their read state and the tab counts. Answers from the server
// after a deletion often change nothing of it — then the list is not rebuilt (each rebuild made it twitch).
const mailKeys = list => list.map(mail => `${mail.id}:${mail.isRead ? 1 : 0}:${mail.category || ''}:${mail.canReply ? 1 : 0}:${mail.replied ? 1 : 0}:${mail.replyDismissed ? 1 : 0}:${mail.signInCode || ''}:${hasAttachments(mail.id) ? 1 : 0}`);
function listSignature() {
  return JSON.stringify([shared.activeCategory, shared.messagesLoaded, shared.searchQuery, shared.replyFilter, unsentFilter, openSender(), [...hiddenCategories], [...(shared.pinnedNewIds || [])], mailKeys(visibleMessages())]);
}
// Everything else the counters (tabs, summary, title) are made of: a change here only updates them in place.
function countsSignature() {
  return JSON.stringify([mailKeys(shared.allMessages), mailKeys(shared.hiddenMessages), mailKeys(shared.marketingMessages), mailKeys(shared.trashedMessages)]);
}
let renderedCounts = '';
let syncTimer = 0;
// Server answers to archive and trash: gathered into one re-render a moment after the last, and only if something changed.
function syncRender() {
  clearTimeout(syncTimer);
  syncTimer = setTimeout(syncList, 350);
}
// Re-render only when what the list shows has changed, and then without replaying transitions.
function syncList() {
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
function quietRender() {
  if (collapsingCards || outQueue.length) return renderSoon();
  cards.classList.add('is-quiet');
  render();
  requestAnimationFrame(() => requestAnimationFrame(() => cards.classList.remove('is-quiet')));
}
function renderTabCounts() {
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
function render() {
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
  // It archives every read letter of the tab, so it is not offered while only one sender's letters or unsent replies show.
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
    const pinnedIds = new Set(pinned.map(item => item.id));
    const groups = [
      ...(pinned.length ? [{ key: 'new', label: 'Новые', items: pinned }] : []),
      ...groupByDay(visible.filter(item => !pinnedIds.has(item.id)))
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

async function trashAllMarketing(ids, button = null) {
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

async function archiveReadMessages(category = shared.activeCategory) {
  if (failedMoves && !failedMoves.entries.length) dropFailure();
  const buttons = [...document.querySelectorAll('.bulk-archive-button')];
  buttons.forEach(button => { button.disabled = true; });
  try {
    const result = await apiWhenIdle('/api/messages/archive-read', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ category })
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
    reportFailedAction(`Не удалось архивировать прочитанные письма: ${error.message}`, () => void archiveReadMessages(category));
  } finally {
    buttons.forEach(button => { button.disabled = false; });
  }
}

// One check run at a time on the client; stopping and restarting awaits it.
let refreshRun = null;
function refresh(manual = false) {
  // Without the model the checklist says what is missing, and checkWaitingMail() starts the check once it is ready.
  if (serverStopped || shared.gmailStatus?.modelReady === false) return Promise.resolve();
  refreshRun ??= runRefresh(manual).finally(() => { refreshRun = null; });
  return refreshRun;
}

async function stopRefresh() {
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
const modelMenu = $('#model-menu');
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

const moreMenu = $('#more-menu');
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
let serverStopped = false;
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

async function clearCache() {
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

categoryTabs.addEventListener('click', event => {
  const tab = event.target.closest('.category-tab');
  if (!tab || suppressTabClick) { suppressTabClick = false; return; }
  switchCategory(tab.dataset.category);
});

// Reordering: every tab except «Все» and «Архив» can be dragged with the mouse or moved with Alt+arrows.
const isMovableTab = tab => tab?.classList.contains('category-tab') && !['all', 'archive', 'trash', 'marketing'].includes(tab.dataset.category);
const movableTabs = () => [...categoryTabs.querySelectorAll('.category-tab')].filter(isMovableTab);
let tabOrder = [];
let suppressTabClick = false;

function applyTabOrder(order = tabOrder) {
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
function slideCalendar(direction) {
  const days = $('#calendar-days');
  if (reducedMotion.matches || !direction) return;
  days.classList.remove('is-sliding');
  days.style.setProperty('--dir', String(direction));
  void days.offsetWidth;
  days.classList.add('is-sliding');
}
$('#calendar-days').addEventListener('animationend', event => event.currentTarget.classList.remove('is-sliding'));
$('#calendar-prev').addEventListener('click', () => { shared.calendarMonth.setMonth(shared.calendarMonth.getMonth() - 1); renderCalendar(); slideCalendar(-1); });
$('#calendar-next').addEventListener('click', () => { shared.calendarMonth.setMonth(shared.calendarMonth.getMonth() + 1); renderCalendar(); slideCalendar(1); });
function renderCalendarExpand() {
  $('#calendar-expand').setAttribute('aria-pressed', String(shared.calendarExpanded));
  $('#calendar-expand').title = shared.calendarExpanded ? 'Показать один месяц' : 'Показать ещё два следующих месяца';
  document.querySelector('.calendar-column').classList.toggle('is-expanded', shared.calendarExpanded);
}
$('#calendar-expand').addEventListener('click', () => {
  shared.calendarExpanded = !shared.calendarExpanded;
  try { localStorage.setItem(calendarExpandedKey, shared.calendarExpanded ? '3' : '1'); } catch { }
  renderCalendarExpand();
  renderCalendar();
  slideCalendar(shared.calendarExpanded ? 1 : -1);
});
renderCalendarExpand();
$('#calendar-today').addEventListener('click', () => {
  const current = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  const direction = Math.sign(current - shared.calendarMonth);
  shared.calendarMonth = current;
  shared.selectedCalendarDate = '';
  renderCalendar();
  slideCalendar(direction);
});
// A click on the progress mouse makes her jump.
// A click on the progress bar sends a wave from that spot to the end; if the mouse is ahead, the wave tosses her up with a squeak.
document.querySelector('.progress-bar').addEventListener('click', event => {
  if (event.target.closest('.owlet, .cheese')) return;
  if (document.documentElement.dataset.style !== 'mono' || document.documentElement.dataset.owl === 'off') return;
  // Waves run in the idle strip too: then they reach the hole and bother the mouse at home.
  // No waves right by the mouse hole and the cheese: there they would run straight into the hole.
  if (event.clientX > document.querySelector('.cheese').getBoundingClientRect().left - 24) return;
  playPropSound('patter');
  barWave(event.currentTarget, event.clientX);
  if (overclicked('bar')) pixelFuss('bar');
});
// A pixel wave: its centre steps to the end of the bar, and every cell near it rises in a bell (up to 11 px) and settles back.
// Several waves can run at once: one loop draws them all and cuts a gap under each one in the cells and the fill (mask),
// so the cells look lifted rather than copied.
const barWaves = [];
let barWaveLoop = 0;
const holeWaves = [];
function waveHitsHole() {
  const mouse = document.querySelector('.owlet');
  const home = $('#progress').classList.contains('is-idle') || mouse?.classList.contains('is-gone');
  if (!home) return;
  const hole = $('.mouse-hole');
  if (!reducedMotion.matches) replayPoke(hole, 'is-knocked', 320);
  replayPoke(hole, 'is-awake', 3_000);
  // Three waves within 8 s: she has had enough — peeks out and grumbles (at most once in 10 s).
  const now = Date.now();
  holeWaves.push(now);
  while (holeWaves.length && now - holeWaves[0] > 8_000) holeWaves.shift();
  if (holeWaves.length < 3 || now - (waveHitsHole.last || 0) < 10_000) return;
  waveHitsHole.last = now;
  holeWaves.length = 0;
  peekMouse();
  setTimeout(() => mouseAnswers(pickMouseLine(pixelFussLines.waves), hole, { pause: 4_000 }) || playMouseSqueak(), 500);
}
function barWave(bar, clientX) {
  trackActivity('wave');
  const rect = bar.getBoundingClientRect();
  // With «Размер текста» the page is zoomed: screen pixels (clientX, rects) are turned into the bar's own pixels.
  const scale = rect.width / (bar.offsetWidth || rect.width) || 1;
  const width = rect.width / scale;
  const from = Math.max(0, Math.min(width, (clientX - rect.left) / scale));
  const element = document.createElement('span');
  element.className = 'bar-wave';
  bar.append(element);
  // Every wave tosses the mouse when it reaches her, as long as she is on the bar (after a check she runs off past the end).
  // Where the cheese (or its crumbs) lies on the bar, in the bar's own pixels: the wave makes it hop on the way.
  const cheese = document.querySelector('.cheese');
  const cheeseBox = cheese?.offsetWidth ? cheese.getBoundingClientRect() : null;
  const cheeseAt = cheeseBox ? (cheeseBox.left + cheeseBox.width / 2 - rect.left) / scale : Infinity;
  barWaves.push({ bar, element, from, width, left: rect.left, scale, cheeseAt, started: performance.now(), tossed: false });
  if (!barWaveLoop) barWaveLoop = requestAnimationFrame(drawBarWaves);
}
function drawBarWaves(now) {
  const speed = reducedMotion.matches ? 99 : 0.55; // px per ms
  const fill = document.querySelector('#progress-bar-fill');
  const cellsLayer = document.querySelector('.progress-cells');
  const css = getComputedStyle(document.documentElement);
  const accent = css.getPropertyValue('--accent-bg').trim();
  // Lifted cells keep their own colour: blue from the filled part, the bar's grey from the empty part.
  const empty = css.getPropertyValue('--border').trim();
  const filled = getComputedStyle(fill).opacity === '0' ? 0 : fill.offsetWidth;
  const lift = new Map();
  for (const wave of barWaves) {
    // Pixel steps: the crest jumps cell by cell and heights snap to whole 3 px rows, so the wave reads as a staircase.
    wave.centre = wave.from + Math.floor((now - wave.started) * speed / 7) * 7;
    const shadows = [];
    for (let k = Math.floor((wave.centre - 40) / 7); k <= Math.ceil((wave.centre + 40) / 7); k++) {
      const x = k * 7;
      if (x < 0 || x > wave.width - 5) continue;
      const height = 3 * Math.round(11 * Math.exp(-(((x + 2.5 - wave.centre) / 15) ** 2)) / 3);
      if (!height) continue;
      // Where two waves meet, a cell follows the higher one and is drawn once.
      if ((lift.get(x)?.height || 0) >= height) continue;
      lift.set(x, { height, wave });
    }
    // The mouse moves on as the check goes, so she is looked up every frame: the toss comes when the crest really reaches her.
    if (!wave.tossed) {
      const mouse = document.querySelector('.owlet');
      if (mouse?.offsetWidth && !mouse.classList.contains('is-gone')) {
        const box = mouse.getBoundingClientRect();
        const mouseX = (box.left + box.width / 2 - wave.left) / wave.scale;
        if (mouseX < wave.from - 4) wave.tossed = true; // she is behind the wave's start: leave her be
        else if (wave.centre >= mouseX - 6 && mouseX <= wave.width + 4) { wave.tossed = true; tossMouse(); }
      }
    }
  }
  for (const wave of barWaves) wave.shadows = [];
  for (const [x, { height, wave }] of lift) wave.shadows.push(`${x}px ${-height.toFixed(1)}px 0 0 ${x < filled ? accent : empty}`);
  for (const wave of barWaves) wave.element.style.boxShadow = wave.shadows.join(', ') || 'none';
  // One mask with a transparent window under every lifted cell.
  const gaps = [...lift.keys()].sort((a, b) => a - b);
  const stops = ['#000 0'];
  for (const x of gaps) stops.push(`#000 ${x}px`, `transparent ${x}px`, `transparent ${x + 5}px`, `#000 ${x + 5}px`);
  const mask = gaps.length ? `linear-gradient(90deg, ${stops.join(', ')})` : '';
  for (const layer of [fill, cellsLayer]) { layer.style.maskImage = mask; layer.style.webkitMaskImage = mask; }
  // A wave that reaches the end of the bar rocks the mouse hole; with the mouse at home that wakes and, in a row, annoys her.
  for (const wave of barWaves) if (!wave.hitHole && wave.centre >= wave.width - 16) { wave.hitHole = true; waveHitsHole(); }
  for (const wave of barWaves) if (!wave.hitCheese && wave.centre >= wave.cheeseAt - 6) {
    wave.hitCheese = true;
    if (!reducedMotion.matches) replayPoke(document.querySelector('.cheese'), 'is-hopping', 450);
  }
  for (let i = barWaves.length - 1; i >= 0; i--) if (barWaves[i].centre > barWaves[i].width + 40) { barWaves[i].element.remove(); barWaves.splice(i, 1); }
  barWaveLoop = barWaves.length ? requestAnimationFrame(drawBarWaves) : 0;
  if (!barWaves.length) for (const layer of [fill, cellsLayer]) { layer.style.maskImage = ''; layer.style.webkitMaskImage = ''; }
}
// The owl hears the mouse squeak: asleep, she wakes up for a few seconds and dozes off again; she comments now and then,
// not on every squeak (one time in five at most, and not within 30 s of the last such remark).
let lastSqueakRemark = 0;
// A sleeping owl opens her eyes for a while (a squeak, or anything she says) and then dozes off again.
function wakeOwl(ms) {
  const scene = document.querySelector('.owl-scene');
  const panel = document.querySelector('#progress');
  if (!scene?.offsetWidth || panel.classList.contains('is-active') || panel.classList.contains('is-error')) return;
  // Already awake: just stay awake longer, without restarting the eyes (repeated knocks made her blink every time).
  const until = Date.now() + ms;
  if (scene.classList.contains('is-woken') && until <= (scene.wokenUntil || 0)) return;
  scene.wokenUntil = Math.max(until, scene.wokenUntil || 0);
  scene.classList.add('is-woken');
  clearTimeout(scene.wokenTimer);
  scene.wokenTimer = setTimeout(() => scene.classList.remove('is-woken'), scene.wokenUntil - Date.now());
}
function owlHearsSqueak() {
  const scene = document.querySelector('.owl-scene');
  const panel = document.querySelector('#progress');
  const asleep = scene?.offsetWidth && !panel.classList.contains('is-active') && !panel.classList.contains('is-error');
  if (asleep) wakeOwl(3_200);
  const now = Date.now();
  if (now < owlFussUntil || now - lastSqueakRemark < 30_000 || Math.random() >= 0.2) return;
  lastSqueakRemark = now;
  setTimeout(() => showOwlFact(owlGrumble('squeak')), 500);
}
function tossMouse() {
  const mouse = document.querySelector('.owlet');
  mouse.classList.remove('is-tossed', 'is-jumping');
  void mouse.offsetWidth;
  mouse.classList.add('is-tossed');
  playMouseSqueak();
  owlHearsSqueak();
  clearTimeout(mouse.tossTimer);
  mouse.tossTimer = setTimeout(() => mouse.classList.remove('is-tossed'), 650);
}

// The mouse squeaks when clicked (sounds/mouse-squeak.m4a; bump the version when the file changes).
let mouseSqueakVersion = 2;
let mouseSqueakAudio = null;
let squeakCopies = 0;
function playMouseSqueak() {
  if (!owlPrefs.squeak) return;
  try {
    mouseSqueakAudio ??= Object.assign(new Audio(`/sounds/mouse-squeak.m4a?v=${mouseSqueakVersion}`), { volume: 0.6 });
    mouseSqueakAudio.volume = Math.min(1, owlPrefs.volume / 100 * 0.85);
    // A squeak still playing is not cut short: a copy plays alongside (waves can reach her one after another).
    const busy = !mouseSqueakAudio.paused && !mouseSqueakAudio.ended;
    // At most three squeaks at once: fast clicking must not pile up audio.
    if (busy && squeakCopies >= 2) return;
    const audio = busy ? Object.assign(mouseSqueakAudio.cloneNode(), { volume: mouseSqueakAudio.volume }) : mouseSqueakAudio;
    if (busy) { squeakCopies++; audio.addEventListener('ended', () => { squeakCopies--; }, { once: true }); audio.addEventListener('error', () => { squeakCopies--; }, { once: true }); }
    audio.currentTime = 0;
    void audio.play().catch(() => {});
  } catch { }
}
$('.owlet').addEventListener('animationend', event => { if (event.animationName === 'mouse-away') event.currentTarget.classList.add('is-gone'); });
$('.owlet').addEventListener('click', event => {
  trackActivity('mouse-click');
  const mouse = event.currentTarget;
  playMouseSqueak();
  if (overclicked('mouse')) pixelFuss('mouse');
  else owlHearsSqueak();
  mouse.classList.remove('is-jumping');
  void mouse.offsetWidth;
  mouse.classList.add('is-jumping');
  clearTimeout(mouse.jumpTimer);
  mouse.jumpTimer = setTimeout(() => mouse.classList.remove('is-jumping'), 420);
});

// A click on the owl plays a little trick; clicking again restarts it.
$('#progress').addEventListener('pointerdown', () => { shared.lastOwlPoke = Date.now(); });
// Sounds of the pixel props (sounds/pile.m4a, shelf.m4a, cheese.m4a): paper for the letters, a book for the shelf, a bite for the cheese.
const propSoundVersion = { pile: 2, shelf: 2, cheese: 2, patter: 1, knock: 2 };
// Some sounds are louder than the others: their own share of the volume.
const propSoundGain = { knock: 0.5 };
const propSounds = {};
const propSoundAt = {};
function playPropSound(kind) {
  if (!owlPrefs.props) return;
  // Clicks faster than 120 ms apart do not restart the same sound, so it does not stutter.
  if (Date.now() - (propSoundAt[kind] || 0) < 120) return;
  propSoundAt[kind] = Date.now();
  try {
    propSounds[kind] ??= new Audio(`/sounds/${kind}.m4a?v=${propSoundVersion[kind]}`);
    propSounds[kind].volume = Math.min(1, owlPrefs.volume / 100 * 0.8 * (propSoundGain[kind] ?? 1));
    propSounds[kind].currentTime = 0;
    void propSounds[kind].play().catch(() => {});
  } catch { }
}
// The owl's speech bubble over her head: a line by her state (model-written or stock), a new one each time.
let lastOwlFact = '';
// What is rated when the owl says `text`: where it comes from is found by the text itself.
const owlTopics = new Map(owlFactTopics); // fact about owls → its topic; the model's facts are added as they come
const owlModelLines = new Set(); // lines the model wrote; all others are built in
const countLineStart = /^Эх, мышь бы поймать… а тут ещё /;
const countLine = (count, word) => `Эх, мышь бы поймать… а тут ещё ${count} ${word}.`;
function owlTarget(text) {
  if (owlMailFactsList.includes(text)) return { source: 'mail', text, topic: owlMailTopics.get(text), lang: language(), account: owlMailFactsAccount };
  if (owlTopics.has(text) || owlFactsSeen.includes(text)) {
    const builtIn = owlFactTopics.has(text);
    return { source: 'owl', text, topic: owlTopics.get(text), lang: builtIn ? 'ru' : language(), builtIn };
  }
  // The number of letters changes, the line is the same.
  if (countLineStart.test(text)) return { source: 'line', text: countLine('куча', 'писем'), lang: 'ru', builtIn: true };
  const builtIn = !owlModelLines.has(text);
  return { source: 'line', text, lang: builtIn ? 'ru' : language(), builtIn };
}
const mouseTarget = text => ({ source: 'mouse', text, lang: 'ru', builtIn: true });
const isAllowedLine = text => isAllowed(owlTarget(text));
const targetWeight = target => textWeight(feedback, target.source, target.text, target.topic);
const owlWeight = text => targetWeight(owlTarget(text));
// A line of the owl (or, with mouseTarget, of the mouse) that is not rejected, a liked one twice as often; null when none is left.
function pickLine(list, targetOf = owlTarget) {
  return pickWeighted(list.filter(text => isAllowed(targetOf(text))), text => targetWeight(targetOf(text))) ?? null;
}
const pickMouseLine = list => pickLine(list, mouseTarget);
// What is ready ahead of time loses the rejected texts too.
function dropRejectedLines() {
  for (const list of [...Object.values(owlLineQueue), owlFactsQueue]) {
    const kept = list.filter(isAllowedLine);
    if (kept.length < list.length) list.splice(0, list.length, ...kept);
  }
}
// The story: the owl would love to catch the mouse, but the letters keep her busy, so she grumbles.
function owlGrumble(kind) {
  const left = Math.max(0, (lastProgress?.total || 0) - (lastProgress?.loaded || 0));
  const lines = {
    busy: [
      left ? countLine(left, plural(left, 'письмо', 'письма', 'писем')) : countLine('куча', 'писем'),
      'Пищит она тут! Вот разберу почту — и доберусь до тебя.',
      'Вижу, вижу тебя, мышь. Некогда мне, письма!',
      'Только на мышь нацелилась — опять конверт. Безобразие!',
      'Сначала почта, потом мышь. Порядок должен быть!',
      'Эта мышь мой сыр доест, пока я тут письма читаю… Тьфу.'
    ],
    squeak: ['Не пищи, я работаю!', 'Ш-ш! Письмо читаю.', 'Пищи-пищи. Вот закончу — поговорим.', 'Ух, распищалась тут!'],
    escaped: ['Всё разобрано. А мышь опять сыр утащила — ничего, в другой раз поймаю.', 'Почта по полочкам, а мышь — в норку. Зато письма в порядке.', 'Готово. Мышь опять удрала, хитрюга. Пойду вздремну.']
  }[kind];
  return pickLine(lines);
}
// How long a bubble stays: the mouse over it or the keyboard focus inside stops the clock, then it goes on with the time left.
function bubbleClock(bubble, ms, done, stayAwake = () => {}) {
  let left = ms;
  let since = 0;
  let timer = 0;
  let hovered = false;
  let stopped = false;
  const held = () => !stopped && bubble.isConnected && (hovered || Boolean(bubble.querySelector(':focus-visible')));
  const update = () => {
    if (stopped) return;
    clearTimeout(timer);
    if (since) left = Math.max(0, left - (Date.now() - since));
    since = 0;
    if (held()) {
      stayAwake(5_000);
      timer = setTimeout(update, 4_000);
      return;
    }
    since = Date.now();
    stayAwake(left);
    timer = setTimeout(done, left);
  };
  // Only a real mouse hovers: after a tap there is no leaving.
  bubble.addEventListener('pointerenter', event => { if (event.pointerType === 'mouse') { hovered = true; update(); } });
  bubble.addEventListener('pointerleave', () => { hovered = false; update(); });
  bubble.addEventListener('focusin', update);
  bubble.addEventListener('focusout', () => setTimeout(update));
  update();
  return {
    held,
    stop() { stopped = true; clearTimeout(timer); }
  };
}
// A bubble with a line and its 👍/👎; a click on it puts it out. Only the line is read out, not the buttons. Any
// rating takes the bubble away at once (`hide(true)`, no fade). 👎 also calls `sayElse`, which returns the bubble with another
// line, or nothing when there is none left; «Отменить» calls `sayAgain`.
function speechBubble(text, target, { hide, sayElse, sayAgain }) {
  const bubble = document.createElement('div');
  bubble.className = 'owl-bubble';
  const line = document.createElement('span');
  line.className = 'owl-bubble-text';
  line.setAttribute('role', 'status');
  // In the interface language at once: the bubble is placed by the size of its text.
  line.textContent = tr(text);
  line.title = 'Скрыть';
  const leave = rating => {
    const byKeyboard = Boolean(bubble.querySelector(':focus-visible'));
    const next = rating < 0 && sayElse();
    if (!next) hide(true);
    else if (byKeyboard) next.querySelector('[data-rating="-1"]').focus();
  };
  bubble.append(line, rateButtons(target, { snapshot: () => sayAgain, onRate: leave }));
  bubble.addEventListener('click', event => { event.stopPropagation(); hide(); });
  return bubble;
}
// Says a line in the bubble; with no text, a fact about the mail (now and then a grumble about the mouse instead).
// `null` is a group with every line rejected: she keeps silent. `instead`: in place of the bubble that is there now.
// Time to read a bubble: about 70 ms a character on top of 3 s, 7–14 s for the owl.
const owlBubbleMs = text => Math.min(14_000, Math.max(7_000, 3_000 + String(text || '').length * 70));
function showOwlFact(text, { instead = false } = {}) {
  const scene = document.querySelector('.owl-scene');
  if (text === null || !scene || !scene.offsetWidth || !document.querySelector('#progress:not(.hidden)')) return;
  // What she says on her own does not take away a bubble someone is reading.
  if (text && !instead && shared.owlBubble?.clock.held()) return;
  let toMouse = false;
  if (!text) {
    // What she says depends on her state: asleep (idle strip), busy with a check, or after an error.
    const panel = $('#progress');
    const state = panel.classList.contains('is-error') ? 'error' : shared.mailRefreshActive ? 'busy' : 'asleep';
    const justWoke = !instead && state === 'asleep' && Date.now() - owlWokeAt > 60_000;
    if (justWoke) owlWokeAt = Date.now();
    // Plain counts are not told any more: the observations come from the stored statistics (prepareOwlMailFacts()).
    const mailFactsNow = owlMailFactsList;
    const busyLines = [owlGrumble('busy')].filter(Boolean);
    // Facts come far more often than plain lines: about 85 % of what she says (the day's facts about the mail first, then owl facts).
    const fact = !justWoke && state !== 'error' && Math.random() < 0.85 ? nextOwlFact() : null;
    // A line the local model wrote in advance for this state, if one is ready; otherwise a stock line, so a click is never slow.
    const ready = !fact && !justWoke && Math.random() < 0.65 && owlLineQueue[state]?.shift();
    owlLogAdd({ kind: 'shown', state, source: fact ? `факт (${fact.kind})` : ready ? 'модель' : justWoke ? 'заготовка (только проснулась)' : 'заготовка', text: fact?.text || ready || null });
    if (fact) text = fact.text;
    else if (ready) {
      text = ready;
      toMouse = state === 'busy' && /мыш/i.test(text) && Math.random() < 0.6;
    } else {
      let line;
      // Owl facts: the model's fresh batch first, then the checked list; a fact once told is not told again.
      const facts = owlFactsQueue.length ? owlFactsQueue : owlFacts.filter(fact => !owlFactsSeen.includes(fact));
      for (let tries = 0; tries < 5; tries++) { line = owlLine(state, { mailFacts: mailFactsNow, busyLines, justWoke, facts, allowed: isAllowedLine, choose: list => pickWeighted(list, owlWeight) }); if (line?.text !== lastOwlFact) break; }
      // Every line she has for this state is rejected.
      if (!line) return void prefetchOwlLine(state);
      if (owlFactsQueue.includes(line.text)) owlFactsQueue.splice(owlFactsQueue.indexOf(line.text), 1);
      if (owlFactsQueue.length < 2) prefetchOwlFacts();
      text = line.text;
      toMouse = Boolean(line.toMouse);
    }
    prefetchOwlLine(state);
  }
  lastOwlFact = text;
  if ([...owlFacts, ...owlFactsGenerated].includes(text)) rememberOwlFact(text);
  recentOwlLines.push(text);
  if (recentOwlLines.length > 6) recentOwlLines.shift();
  shared.owlBubble?.clock.stop();
  shared.owlBubble?.remove();
  const bubble = shared.owlBubble = speechBubble(text, owlTarget(text), {
    hide: hideOwlBubble,
    sayElse: () => { showOwlFact('', { instead: true }); return shared.owlBubble === bubble ? null : shared.owlBubble; },
    sayAgain: () => showOwlFact(text, { instead: true })
  });
  shared.owlBubble.classList.add('is-side');
  document.body.append(shared.owlBubble);
  placeOwlBubble(shared.owlBubble, scene);
  mouseMakesRoom();
  // She talks awake: asleep, she opens her eyes while the bubble is shown.
  shared.owlBubble.clock = bubbleClock(shared.owlBubble, owlBubbleMs(text), hideOwlBubble, ms => wakeOwl(ms + 500));
  if (toMouse) setTimeout(mouseAnswers, 900);
}
let owlWokeAt = 0;
// Fun lines written by the local model (POST /api/owl-line; no mail content goes to it), one kept ready per state.
const owlLineQueue = { asleep: [], busy: [], done: [], error: [] };
const owlLineFetching = {};
const recentOwlLines = [];
// Owl facts from the local model (POST /api/owl-facts, from a Wikipedia article on one owl species); told ones are remembered.
const owlFactsQueue = [];
const owlFactsGenerated = [];
let owlFactsFetching = false;
let owlFactsSpecies = '';
const owlFactsSeenKey = 'mailRadar.owlFactsSeen';
const owlFactsSeen = (() => { try { return JSON.parse(localStorage.getItem(owlFactsSeenKey) || '[]'); } catch { return []; } })();
function rememberOwlFact(text) {
  if (owlFactsSeen.includes(text)) return;
  owlFactsSeen.push(text);
  if (owlFactsSeen.length > 1_000) owlFactsSeen.splice(0, owlFactsSeen.length - 1_000);
  try { localStorage.setItem(owlFactsSeenKey, JSON.stringify(owlFactsSeen)); } catch { }
}
async function prefetchOwlFacts() {
  if (owlFactsFetching || !owlPrefs.scene || document.documentElement.dataset.style !== 'mono') return;
  owlFactsFetching = true;
  const entry = owlLogAdd({ kind: 'owlfacts', state: 'asleep', status: 'идёт' });
  try {
    await serverKnowsLanguage;
    const response = await fetch('/api/owl-facts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ seen: owlFactsSeen.slice(-40) }) });
    const data = response.ok ? await response.json() : null;
    if (!response.ok) Object.assign(entry, { status: 'ошибка', error: (await response.json().catch(() => ({}))).error || String(response.status) });
    else {
      (data.facts || []).forEach((fact, index) => { if (!owlTopics.has(fact)) owlTopics.set(fact, data.topics?.[index]); });
      const fresh = (data.facts || []).filter(fact => !owlFactsSeen.includes(fact) && !owlFactsQueue.includes(fact) && isAllowedLine(fact));
      owlFactsQueue.push(...fresh);
      owlFactsGenerated.push(...fresh);
      owlFactsSpecies = data.debug?.species || owlFactsSpecies;
      Object.assign(entry, { status: 'готово', text: `${tr(`${fresh.length} фактов о виде «${data.debug?.species}»`)}${data.debug?.rejected?.length ? tr(`, отброшено проверкой: ${data.debug.rejected.length}`) : ''}`, debug: data.debug });
    }
  } catch (error) { Object.assign(entry, { status: 'ошибка', error: error.message }); } finally { owlFactsFetching = false; renderOwlLog(); }
}

// Observations about the mail, prepared by the model from exact statistics after the mail loads and after each check.
let owlMailFactsList = [];
let owlMailFactsAccount = '';
const owlMailTopics = new Map();
let owlMailStatsShown = '';
let owlMailFactsAt = null;
let owlMailFactsDay = '';
let owlMailStatsBytes = 0;
let owlMailFactsFetching = false;
async function prepareOwlMailFacts(force = false) {
  // The server keeps the statistics over time and remakes the facts only when the numbers change.
  owlMailFactsFetching = true;
  const entry = owlLogAdd({ kind: 'facts', state: 'asleep', status: 'идёт' });
  try {
    await serverKnowsLanguage;
    const response = await fetch(`/api/owl-mail-facts${force ? '?force=1' : ''}`);
    const data = response.ok ? await response.json() : null;
    if (!response.ok) Object.assign(entry, { status: 'ошибка', error: (await response.json().catch(() => ({}))).error || String(response.status) });
    else { owlMailFactsList = data.facts || []; owlMailFactsList.forEach((fact, index) => owlMailTopics.set(fact, data.topics?.[index])); owlMailFactsAccount = data.account || ''; if (owlMailFactsAccount !== feedbackAccount) void loadFeedback(owlMailFactsAccount); owlMailStatsShown = data.debug?.user || ''; owlMailFactsAt = new Date(); owlMailFactsDay = data.day || ''; owlMailStatsBytes = data.debug?.bytes || 0; Object.assign(entry, { status: 'готово', text: `${owlMailFactsList.length} фактов за ${owlMailFactsDay}`, debug: data.debug }); }
  } catch (error) { Object.assign(entry, { status: 'ошибка', error: error.message }); }
  owlMailFactsFetching = false;
  renderOwlLog();
}
// The next fact to tell: a fact of the day about the mail not yet told on this page, or an owl fact.
const owlMailFactsTold = new Set();
function nextOwlFact() {
  // Statistics come first (9 times in 10); once all are told they come round again, skipping the last few lines.
  // The topics the person likes come first more often.
  const allowed = owlMailFactsList.filter(isAllowedLine);
  if (allowed.length && allowed.every(fact => owlMailFactsTold.has(fact))) owlMailFactsTold.clear();
  const mail = allowed.filter(fact => !owlMailFactsTold.has(fact) && !recentOwlLines.includes(fact));
  if (mail.length && Math.random() < 0.9) {
    const text = pickWeighted(mail, owlWeight);
    owlMailFactsTold.add(text);
    return { text, kind: 'о почте' };
  }
  // Once more than 200 owl facts have been told, old ones may come back now and then: not the model's facts told in another
  // interface language (the built-in ones are translated). The topics the person likes come more often.
  const old = owlFactsSeen.length > 200 && Math.random() < 0.5 ? owlFactsSeen.filter(fact => !recentOwlLines.includes(fact) && (owlFacts.includes(fact) || !isOtherLanguage(fact, languageInfo().model))) : [];
  const text = pickLine(old) || pickLine(owlFactsQueue) || pickLine(owlFacts.filter(fact => !owlFactsSeen.includes(fact)));
  if (owlFactsQueue.includes(text)) owlFactsQueue.splice(owlFactsQueue.indexOf(text), 1);
  if (owlFactsQueue.length < 2) prefetchOwlFacts();
  return text ? { text, kind: 'о совах' } : null;
}
function pickOwlMailFacts() {
  return owlMailFactsList.filter(isAllowedLine).sort(() => Math.random() - 0.5).slice(0, 3);
}
async function prefetchOwlLine(state) {
  if (!owlPrefs.scene || document.documentElement.dataset.style !== 'mono') return;
  if ((owlLineQueue[state]?.length || 0) >= 1 || owlLineFetching[state]) return;
  owlLineFetching[state] = true;
  const entry = owlLogAdd({ kind: 'request', state, status: 'идёт', recent: [...recentOwlLines] });
  try {
    await serverKnowsLanguage;
    const response = await fetch('/api/owl-line', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ state, recent: recentOwlLines, mailFacts: pickOwlMailFacts() }) });
    const data = response.ok ? await response.json() : null;
    if (!response.ok) Object.assign(entry, { status: 'ошибка', error: (await response.json().catch(() => ({}))).error || String(response.status) });
    else Object.assign(entry, { status: data?.text ? 'готово' : 'пусто', text: data?.text, debug: data?.debug, duplicate: recentOwlLines.includes(data?.text) });
    if (data?.text) owlModelLines.add(data.text);
    if (data?.text && !recentOwlLines.includes(data.text) && isAllowedLine(data.text)) owlLineQueue[state].push(data.text);
  } catch (error) { Object.assign(entry, { status: 'ошибка', error: error.message }); } finally { owlLineFetching[state] = false; renderOwlLog(); }
}
// The mouse answers back in a little bubble of her own (only when she is on the strip).
let mouseBubble = null;
let mouseBubbleAnchor = null; // the mouse or her hole
// The mouse speaks now and then: at most once in 10 s; when pestered (fuss lines), after 4 s already.
let lastMouseLine = 0;
// `null` is a group with every line rejected: she keeps silent (false), as when it is too soon for a word.
function mouseAnswers(text = '', anchor = null, { pause = 10_000, instead = false } = {}) {
  // From her hole she can answer too: the bubble then points at the hole.
  const mouse = anchor || document.querySelector('.owlet');
  if (!mouse?.offsetWidth || (!anchor && mouse.classList.contains('is-gone')) || (!text && !shared.mailRefreshActive)) return false;
  if (!instead && (Date.now() - lastMouseLine < pause || mouseBubble?.clock.held())) return false;
  const line = text === null ? null : text || pickMouseLine(mouseReplies);
  if (!line) return false;
  const hide = (atOnce = false) => { bubble.clock.stop(); if (atOnce) return bubble.remove(); bubble.classList.add('is-leaving'); setTimeout(() => bubble.remove(), 300); };
  // Another line for the same occasion, or any of her replies.
  const others = [mouseReplies, ...Object.values(pixelFussLines)].find(list => list.includes(line)) || mouseReplies;
  const bubble = speechBubble(line, mouseTarget(line), {
    hide,
    sayElse: () => mouseAnswers(pickMouseLine(others) || pickMouseLine(mouseReplies), anchor, { instead: true }) && mouseBubble,
    sayAgain: () => mouseAnswers(line, anchor, { instead: true })
  });
  bubble.classList.add('is-mouse');
  document.body.append(bubble);
  if (!placeMouseBubble(bubble, mouse)) {
    bubble.remove();
    return false;
  }
  lastMouseLine = Date.now();
  mouseBubble?.clock.stop();
  mouseBubble?.remove();
  mouseBubble = bubble;
  mouseBubbleAnchor = mouse;
  playMouseSqueak();
  bubble.clock = bubbleClock(bubble, Math.min(6_000, Math.max(3_500, 2_000 + line.length * 60)), hide);
  return true;
}
// Where a placed bubble stands in the window, whatever its animation does.
function bubbleBox(bubble) {
  const left = parseFloat(bubble.style.left) - window.scrollX;
  const top = parseFloat(bubble.style.top) - window.scrollY;
  return { left, top, right: left + bubble.offsetWidth, bottom: top + bubble.offsetHeight };
}
// 10 px apart at least: on a phone the touch areas of 👍/👎 reach out of the bubbles.
function meetsOwlBubble(box) {
  if (!shared.owlBubble?.isConnected || shared.owlBubble.classList.contains('is-leaving')) return false;
  const owl = bubbleBox(shared.owlBubble);
  return box.left < owl.right + 10 && box.right > owl.left - 10 && box.top < owl.bottom + 10 && box.bottom > owl.top - 10;
}
// Above the mouse; under the plaque where the owl's bubble is in the way (a phone). False when neither place is free.
function placeMouseBubble(bubble, mouse) {
  const rect = mouse.getBoundingClientRect();
  if (!rect.width) return false;
  // Never wider than the plaque she runs on.
  const plaque = (mouse.closest('#progress') || document.body).getBoundingClientRect();
  const minLeft = Math.max(8, plaque.left + 8);
  const maxRight = Math.min(window.innerWidth - 8, plaque.right - 8);
  const centre = rect.left + rect.width / 2;
  bubble.style.left = '0'; // measured with the whole width free
  const place = (right, below = false) => {
    bubble.style.maxWidth = `${Math.max(120, right - minLeft)}px`;
    const width = bubble.offsetWidth;
    const height = bubble.offsetHeight;
    const left = Math.max(minLeft, Math.min(centre - 14, right - width));
    const top = below ? Math.max(rect.bottom, plaque.bottom) + 10 : rect.top - 4 - height;
    return { left, top, right: left + width, bottom: top + height };
  };
  let box = place(maxRight);
  // Never over the percent and Stop: aside, to the left of them.
  const corner = stopCorner();
  if (corner && box.right > corner.left - 6 && box.left < corner.right + 6 && box.top < corner.bottom + 4 && rect.top - 4 > corner.top - 4) box = place(corner.left - 8);
  const below = meetsOwlBubble(box);
  if (below) {
    box = place(maxRight, true);
    if (meetsOwlBubble(box)) return false;
  }
  bubble.classList.toggle('is-below', below);
  bubble.style.left = `${box.left + window.scrollX}px`;
  bubble.style.top = `${box.top + window.scrollY}px`;
  bubble.style.setProperty('--tail', `${Math.round(Math.max(10, Math.min(box.right - box.left - 10, centre - box.left)))}px`);
  return true;
}
// The owl has just begun to speak where the mouse's bubble stands: that one steps aside, or goes when there is no room.
function mouseMakesRoom() {
  if (!mouseBubble?.isConnected || mouseBubble.classList.contains('is-leaving') || !meetsOwlBubble(bubbleBox(mouseBubble))) return;
  if (placeMouseBubble(mouseBubble, mouseBubbleAnchor)) return;
  mouseBubble.clock.stop();
  mouseBubble.remove();
}
function hideOwlBubble(atOnce = false) {
  const bubble = shared.owlBubble;
  if (!bubble) return;
  bubble.clock.stop();
  const remove = () => { bubble.remove(); if (shared.owlBubble === bubble) { shared.owlBubble = null; owlMakesRoom(); } };
  if (atOnce) return remove();
  bubble.classList.add('is-leaving');
  setTimeout(remove, 300);
}
window.addEventListener('resize', () => { shared.owlBubble?.clock.stop(); shared.owlBubble?.remove(); shared.owlBubble = null; owlMakesRoom(); });

// The owl's bubble goes into free space in her plaque: first right of her head above the low shelf, then right of the
// shelf above the status line. Where nothing is free (a phone), the shelf and then the status line step aside while she talks
// (`.owl-talk-shelf`, `.owl-talk-phase` on #progress). The tail points left at her head.
function owlMakesRoom(...names) {
  const progress = $('#progress');
  for (const name of ['owl-talk-shelf', 'owl-talk-phase']) progress?.classList.toggle(name, names.includes(name));
}
// The percent and Stop of a running check: no bubble may cover them. Null while there is no check.
function stopCorner() {
  const boxes = [...document.querySelectorAll('#progress .progress-percent, #progress-stop')].map(element => element.getBoundingClientRect()).filter(box => box.width);
  return boxes.length ? { left: Math.min(...boxes.map(box => box.left)), right: Math.max(...boxes.map(box => box.right)), top: Math.min(...boxes.map(box => box.top)), bottom: Math.max(...boxes.map(box => box.bottom)) } : null;
}
function placeOwlBubble(bubble, scene) {
  const progress = scene.closest('#progress');
  const plaque = (progress || document.body).getBoundingClientRect();
  const rect = scene.getBoundingClientRect();
  const headY = rect.top + rect.height * 0.34;
  const shelf = scene.querySelector('.owl-shelf')?.getBoundingClientRect();
  const boxOf = element => {
    // Text blocks count by their text, not by the full row they stretch over.
    if (element.firstElementChild || !element.textContent.trim()) return element.getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(element);
    return range.getBoundingClientRect();
  };
  const obstacles = hidden => [...(progress?.querySelectorAll('*') || [])]
    .filter(element => !element.closest('.owl-scene, .owl-bubble') && !hidden.some(name => element.closest(`.${name === 'owl-talk-phase' ? 'progress-phase' : 'x'}`)))
    .filter(element => element.getClientRects().length && (!element.firstElementChild || element.matches('svg')) && getComputedStyle(element).visibility !== 'hidden')
    .map(boxOf).filter(box => box.width > 1 && box.height > 1)
    .concat(shelf && !hidden.includes('owl-talk-shelf') ? [shelf] : []);
  const fits = (left, top, blocked) => {
    const right = Math.min(window.innerWidth, plaque.right) - 8;
    // The widest box that clears what stands to its right in its rows.
    let width = Math.min(460, right - left);
    for (let pass = 0; pass < 3; pass++) {
      if (width < 150) return null;
      bubble.style.maxWidth = `${width}px`;
      const box = { left, top, right: left + bubble.offsetWidth, bottom: top + bubble.offsetHeight };
      if (box.bottom > plaque.bottom - 6) return null;
      const hit = blocked.filter(item => item.left < box.right + 6 && item.right > box.left - 6 && item.top < box.bottom + 4 && item.bottom > box.top - 4);
      if (!hit.length) return box;
      if (hit.some(item => item.left <= left + 6)) return null;
      width = Math.min(...hit.map(item => item.left)) - 10 - left;
    }
    return null;
  };
  const headRight = rect.left + rect.width * 0.66;
  const tries = [
    [[], headRight],
    [[], shelf ? shelf.right + 10 : headRight],
    [['owl-talk-shelf'], headRight],
    [['owl-talk-shelf', 'owl-talk-phase'], headRight]
  ];
  let place = null;
  for (const [hidden, left] of tries) {
    for (const top of [plaque.top + 6, ...obstacles(hidden).filter(item => item.right > left && item.left < plaque.right && item.bottom > plaque.top + 6).map(item => item.bottom + 6)]) {
      const box = fits(left, top, obstacles(hidden));
      if (box) { place = { box, hidden }; break; }
    }
    if (place) break;
  }
  // Nothing clears even then: right of her head, below the percent and Stop, over the plaque's lower edge if need be.
  if (!place) {
    const right = Math.min(window.innerWidth, plaque.right) - 8;
    const left = Math.min(headRight, right - 150);
    bubble.style.maxWidth = `${right - left}px`;
    place = { box: { left, top: Math.max(plaque.top, stopCorner()?.bottom || 0) + 6 }, hidden: ['owl-talk-shelf', 'owl-talk-phase'] };
  }
  owlMakesRoom(...place.hidden);
  bubble.style.left = `${place.box.left + window.scrollX}px`;
  bubble.style.top = `${place.box.top + window.scrollY}px`;
  bubble.style.setProperty('--tail-y', `${Math.round(Math.max(8, Math.min(bubble.offsetHeight - 8, headY - place.box.top)))}px`);
}

// Pokes a prop: replays a short CSS effect class on the element.
function replayPoke(element, name, ms) {
  element.classList.remove(name);
  void element.getBoundingClientRect();
  element.classList.add(name);
  clearTimeout(element[`${name}Timer`]);
  element[`${name}Timer`] = setTimeout(() => element.classList.remove(name), ms);
}
// Each pixel thing with a sound reacts on its own to fast clicking: 4 clicks within 2.5 s, about 85 times out of 100
// and at most once in 10 s per thing. The owl's general grumble waits 20 s after it.
const overclicks = {};
function overclicked(kind) {
  const state = overclicks[kind] ??= { clicks: [], last: 0 };
  const now = Date.now();
  state.clicks.push(now);
  while (state.clicks.length && now - state.clicks[0] > 2_500) state.clicks.shift();
  if (state.clicks.length < 4 || now - state.last < 10_000) return false;
  state.last = now;
  state.clicks.length = 0;
  if (Math.random() >= 0.85) return false;
  lastFuss = now;
  return true;
}
function pixelFuss(kind) {
  const scene = document.querySelector('.owl-scene');
  const lines = pixelFussLines;
  const owlSays = text => { if (!text) return; owlFussUntil = Date.now() + 3_500; showOwlFact(text); owlLogAdd({ kind: 'shown', state: 'asleep', source: `частые клики: ${kind}`, text }); };
  if (kind === 'mouse') { if (!reducedMotion.matches) replayPoke(document.querySelector('.owlet'), 'is-dizzy', 900); setTimeout(() => mouseAnswers(pickMouseLine(lines.mouse), null, { pause: 4_000 }), 300); }
  if (kind === 'cheese') { if (!reducedMotion.matches) replayPoke(document.querySelector('.cheese'), 'is-tumbling', 900); setTimeout(() => { if (!mouseAnswers(pickMouseLine(lines.cheeseMouse), null, { pause: 4_000 })) owlSays(pickLine(lines.cheese)); }, 300); }
  if (kind === 'pile') { if (!reducedMotion.matches) replayPoke(scene, 'is-scatter', 1_100); setTimeout(() => owlSays(pickLine(lines.pile)), 400); }
  if (kind === 'shelf') { if (!reducedMotion.matches) replayPoke(scene, 'is-quake', 1_100); setTimeout(() => owlSays(pickLine(lines.shelf)), 400); }
  if (kind === 'bar') { if (!reducedMotion.matches) replayPoke(document.querySelector('.owlet'), 'is-dizzy', 900); setTimeout(() => { if (!mouseAnswers(pickMouseLine(lines.bar), null, { pause: 4_000 })) owlSays(pickLine(lines.barOwl)); }, 300); }
}
// Pestered at home, the mouse peeks out of the hole: only her head shows, facing the cheese, then she hides again.
function peekMouse() {
  const peek = document.querySelector('.mouse-peek');
  if (!peek || reducedMotion.matches) return;
  if (!peek.firstChild) peek.append(document.querySelector('.owlet svg').cloneNode(true));
  replayPoke(peek, 'is-peeking', 3_300);
}
// A knock on the mouse hole: «тук-тук», the hole shudders and the «z» stop for a while; the mouse sometimes answers
// from inside when she is home, and grumbles at a knocking spree.
$('.mouse-hole-rim').addEventListener('click', event => {
  event.stopPropagation();
  const hole = $('.mouse-hole');
  playPropSound('knock');
  if (!reducedMotion.matches) replayPoke(hole, 'is-knocked', 320);
  replayPoke(hole, 'is-awake', 4_000);
  const home = $('#progress').classList.contains('is-idle') || document.querySelector('.owlet')?.classList.contains('is-gone');
  // The owl hears it: she glances at the hole (asleep, she opens her eyes for a moment) and now and then remarks on it.
  const scene = document.querySelector('.owl-scene');
  if (scene?.offsetWidth) {
    wakeOwl(2_400);
    // A glance at the hole, not restarted by every knock.
    if (!reducedMotion.matches && !scene.classList.contains('is-eyeing-mouse')) replayPoke(scene, 'is-eyeing-mouse', 1_600);
  }
  let mouseSpoke = false;
  if (overclicked('hole')) {
    if (home) peekMouse();
    mouseSpoke = mouseAnswers(pickMouseLine(pixelFussLines.holeFuss), hole, { pause: 4_000 });
  }
  else if (home && Math.random() < 0.4) mouseSpoke = mouseAnswers(pickMouseLine(pixelFussLines.hole), hole);
  if (!mouseSpoke && Date.now() > owlFussUntil && Date.now() - lastKnockRemark > 30_000 && Math.random() < 0.35) {
    lastKnockRemark = Date.now();
    setTimeout(() => showOwlFact(pickLine(pixelFussLines.knockOwl)), 600);
  }
});
let lastKnockRemark = 0;
$('.cheese').addEventListener('click', event => {
  event.stopPropagation();
  replayPoke(event.currentTarget, 'is-poked', 600);
  playPropSound('cheese');
  // The mouse minds her cheese: if she is on the bar, she hops at every touch of it and now and then squeaks;
  // when she is home, touching the crumbs wakes her in the hole: a squeak from inside and, now and then, a word.
  const mouse = document.querySelector('.owlet');
  const home = $('#progress').classList.contains('is-idle') || mouse?.classList.contains('is-gone');
  if (!home && overclicked('cheese')) return pixelFuss('cheese');
  if (home) {
    const hole = $('.mouse-hole');
    replayPoke(hole, 'is-awake', 3_000);
    if (overclicked('crumbs')) { peekMouse(); setTimeout(() => mouseAnswers(pickMouseLine(pixelFussLines.crumbs), hole, { pause: 4_000 }) || playMouseSqueak(), 500); return; }
    // A word comes with its own squeak; otherwise, now and then, just a squeak.
    setTimeout(() => { if (!(Math.random() < 0.5 && mouseAnswers(pickMouseLine(pixelFussLines.crumbs), hole)) && Math.random() < 0.5) playMouseSqueak(); }, 300);
    return;
  }
  if (!mouse?.offsetWidth) return;
  if (!reducedMotion.matches && !mouse.classList.contains('is-tossed')) replayPoke(mouse, 'is-jumping', 400);
  if (Math.random() < 0.4) setTimeout(playMouseSqueak, 120);
});
$('.owl-scene').addEventListener('click', event => {
  shared.lastOwlPoke = Date.now();
  const scene = event.currentTarget;
  // The pile and the shelf have their own little shows; only the owl herself does the trick.
  if (event.target.closest('.px-pile2')) { playPropSound('pile'); if (overclicked('pile')) return pixelFuss('pile'); return replayPoke(scene, 'is-poke-pile', 900); }
  if (event.target.closest('.owl-shelf, .px-sorted')) { playPropSound('shelf'); if (overclicked('shelf')) return pixelFuss('shelf'); return replayPoke(scene, 'is-poke-shelf', 1_000); }
  if (!event.target.closest('.owl, .owl-lens')) return;
  trackActivity('owl-click');
  // Fast clicks do not restart everything: a new line at most every 1.2 s, the trick only once it is half done,
  // and nothing replaces the grumble about the clicking while it is shown.
  const now = Date.now();
  if (now < owlFussUntil) return;
  if (now - lastOwlClickLine > 1_200) { lastOwlClickLine = now; showOwlFact(); }
  if (now - lastOwlTrick > 900) { lastOwlTrick = now; owlTrick(scene); }
});
let lastOwlClickLine = 0;
let lastOwlTrick = 0;
let owlFussUntil = 0;
// The owl notices fast clicking around the page, especially at things that make sounds, and sometimes grumbles about it:
// about 8 times out of 10 and at most once in 20 s, so it does not nag.
const fussClicks = [];
let lastFuss = 0;
let lastFussLine = '';
document.addEventListener('pointerdown', event => {
  // Rating several texts in a row is no fuss.
  if (event.target.closest?.('.rate-button')) return;
  const target = event.target.closest?.('.owl-scene, .owlet, .cheese, #progress, button, a, [role="tab"], summary, .card');
  if (!target) return;
  const now = Date.now();
  const loud = Boolean(event.target.closest('.owl-scene, .owlet, .cheese, #progress'));
  fussClicks.push({ at: now, weight: loud ? 2 : 1 });
  while (fussClicks.length && now - fussClicks[0].at > 5_000) fussClicks.shift();
  if (fussClicks.reduce((sum, click) => sum + click.weight, 0) < 10 || now - lastFuss < 20_000) return;
  // Counted as a fuss either way, so a skipped one does not fire again on the very next click.
  lastFuss = now;
  fussClicks.length = 0;
  if (Math.random() < 0.2) return;
  const fussLine = pickLine(fussLines.filter(line => line !== lastFussLine));
  if (!fussLine) return;
  lastFussLine = fussLine;
  setTimeout(() => {
    const scene = document.querySelector('.owl-scene');
    if (!scene?.offsetWidth) return;
    owlFussUntil = Date.now() + 3_500;
    if (!reducedMotion.matches) replayPoke(scene, 'is-ruffled', 700);
    showOwlFact(lastFussLine);
    owlLogAdd({ kind: 'shown', state: 'asleep', source: 'ворчит на частые клики', text: lastFussLine });
  }, 250);
}, { capture: true, passive: true });
function owlTrick(scene = document.querySelector('.owl-scene')) {
  if (!scene) return;
  scene.classList.remove('is-tricking');
  void scene.offsetWidth;
  scene.classList.add('is-tricking');
  playOwlHoot();
  clearTimeout(scene.trickTimer);
  scene.trickTimer = setTimeout(() => scene.classList.remove('is-tricking'), 1_900);
}

// The month title and the clock block bring the calendar back to today (the «Сегодня» button is hidden on desktop).
$('#calendar-title').addEventListener('click', () => $('#calendar-today').click());
// A tear-off calendar sheet under the today block: big date, holidays (NL, RU, world) and facts about the day.
let todaySheet = null;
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
// Per-account menu: open Gmail, re-grant access, copy the address, disconnect.
const accountMenu = $('#account-menu');
let accountMenuAnchor = null;
function closeAccountMenu() {
  accountMenu.classList.add('hidden');
  accountMenuAnchor?.setAttribute('aria-expanded', 'false');
  accountMenuAnchor = null;
}

function openAccountMenu(account, anchor) {
  if (accountMenuAnchor === anchor) return closeAccountMenu();
  closeAccountMenu();
  accountMenuAnchor = anchor;
  anchor.setAttribute('aria-expanded', 'true');
  const email = account.email || shared.currentEmail;
  const gmailHome = `https://mail.google.com/mail/u/0/${email ? `?authuser=${encodeURIComponent(email)}` : ''}#inbox`;
  const icon = path => `<svg viewBox="0 0 24 24" aria-hidden="true">${path}</svg>`;
  accountMenu.setAttribute('aria-label', email || 'Аккаунт Gmail');
  const keyIcon = icon('<circle cx="8" cy="15" r="4"/><path d="m11 12 8-8M16 7l2 2M13.5 9.5l2 2"/>');
  accountMenu.innerHTML = `<a class="menu-item" role="menuitem" href="${escapeText(gmailHome)}" target="_blank" rel="noreferrer">${icon('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m4 7 8 6 8-6"/>')}<span>Открыть Gmail</span></a>
    ${account.method === 'password'
      ? `<button class="menu-item" type="button" role="menuitem" data-action="password">${keyIcon}<span>${account.needsReauth ? 'Войти заново' : 'Сменить пароль приложения'}</span></button>`
      : `<a class="menu-item" role="menuitem" href="/auth/start?${email ? `email=${encodeURIComponent(email)}` : 'account=new'}">${keyIcon}<span>${account.needsReauth ? 'Войти заново' : 'Обновить доступ Google'}</span></a>`}
    <button class="menu-item" type="button" role="menuitem" data-action="method">${icon('<path d="M4 8h13l-3-3M20 16H7l3 3"/>')}<span>Сменить способ подключения</span></button>
    <button class="menu-item" type="button" role="menuitemcheckbox" aria-checked="${notificationsEnabled(account.id)}" data-action="notify">${icon('<path d="M6 16V11a6 6 0 1 1 12 0v5l2 2H4l2-2Z"/><path d="M10 20a2 2 0 0 0 4 0"/>')}<span>${notificationsEnabled(account.id) ? 'Уведомления включены' : 'Включить уведомления'}</span></button>
    <button class="menu-item" type="button" role="menuitem" data-action="copy">${icon('<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>')}<span>Скопировать адрес</span></button>
    <hr><button class="menu-item is-danger" type="button" role="menuitem" data-action="disconnect">${icon('<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3"/><path d="M10 17 5 12l5-5M5 12h11"/>')}<span>Отключить аккаунт</span></button>`;
  accountMenu.dataset.accountId = account.id;
  accountMenu.classList.remove('hidden');
  const rect = anchor.getBoundingClientRect();
  const width = accountMenu.offsetWidth;
  accountMenu.style.left = `${Math.max(8, Math.min(rect.left, innerWidth - width - 8))}px`;
  accountMenu.style.top = `${rect.bottom + 6}px`;
}

accountMenu.addEventListener('click', async event => {
  const item = event.target.closest('.menu-item');
  if (!item) return;
  const id = accountMenu.dataset.accountId;
  const account = shared.accounts.find(entry => entry.id === id) || { id, email: shared.currentEmail };
  const anchor = accountMenuAnchor;
  closeAccountMenu();
  const action = item.dataset.action;
  if (action === 'copy') {
    try { await navigator.clipboard.writeText(account.email); showToast('Адрес скопирован.'); }
    catch { setMessage('Не удалось скопировать адрес. Попробуйте ещё раз.', 'error'); }
  } else if (action === 'notify') {
    await setAccountNotifications(account, !notificationsEnabled(account.id));
  } else if (action === 'password' || action === 'method') {
    openConnect({ method: action === 'password' ? 'password' : '', email: account.email || shared.currentEmail });
  } else if (action === 'disconnect') {
    await disconnectAccount(account, anchor);
  }
});
document.addEventListener('click', event => {
  if (accountMenuAnchor && !accountMenu.contains(event.target) && !accountMenuAnchor.contains(event.target)) closeAccountMenu();
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && accountMenuAnchor) {
    const anchor = accountMenuAnchor;
    closeAccountMenu();
    anchor.focus();
  }
});
addEventListener('resize', closeAccountMenu);
addEventListener('scroll', closeAccountMenu, { passive: true });
$('#current-email').addEventListener('click', event => {
  const account = shared.accounts.find(entry => entry.id === shared.currentAccountId) || { id: shared.currentAccountId, email: shared.currentEmail };
  openAccountMenu(account, event.currentTarget);
});

// The app's own dialog, not window.confirm(): its buttons are in the interface language too. Resolves to true only after
// «Отключить аккаунт»; «Отмена» has the focus, so Enter and Esc leave the account as it is.
function confirmDisconnect(text) {
  const dialog = document.createElement('dialog');
  dialog.className = 'dialog';
  dialog.setAttribute('role', 'alertdialog');
  dialog.setAttribute('aria-labelledby', 'disconnect-title');
  dialog.setAttribute('aria-describedby', 'disconnect-text');
  dialog.innerHTML = `<h2 id="disconnect-title">Отключить аккаунт</h2>
    <p id="disconnect-text"></p>
    <form method="dialog" class="dialog-actions"><button class="secondary" value="cancel" autofocus>Отмена</button><button class="is-danger" value="disconnect">Отключить аккаунт</button></form>`;
  dialog.querySelector('p').textContent = text;
  document.body.append(dialog);
  dialog.showModal();
  return new Promise(resolve => dialog.addEventListener('close', () => {
    dialog.remove();
    resolve(dialog.returnValue === 'disconnect');
  }, { once: true }));
}

let disconnecting = false; // from the question to the end of the request: one at a time
async function disconnectAccount(account, anchor) {
  if (disconnecting) return;
  disconnecting = true;
  const several = shared.accounts.length > 1;
  const name = account.email || 'этот аккаунт';
  // Without an address some translations start with «this account»: a capital letter there, but never in an address.
  const line = text => account.email ? tr(text) : capitalize(tr(text));
  try {
    if (!await confirmDisconnect(line(several
      ? `Отключить ${name} и удалить его локальные данные Mail Radar? Письма в Gmail не изменятся.`
      : `Отключить ${name}? Mail Radar перестанет проверять почту, письма в Gmail не изменятся.`))) {
      anchor?.focus({ preventScroll: true });
      return;
    }
    const result = await api('/api/disconnect', { method: 'POST', headers: { 'X-Mail-Account': account.id || shared.currentAccountId } });
    const gone = account.id || shared.currentAccountId;
    if (gone === shared.currentAccountId) {
      // Drafts still open on the page must not be saved again.
      replyDrafts.clear();
      removedReplies.clear();
      closeReplyPopover();
    }
    forgetReplies(owner => owner === gone);
    if (several && account.id !== shared.currentAccountId) {
      await updateStatus();
      showToast(line(`${name} отключён.`));
      return;
    }
    const next = result.accounts?.[0]?.id;
    if (several && next) return switchAccount(next);
    // The server keeps the letters of the last account, so they stay on the page too (without the forgotten replies).
    render();
    await updateStatus();
    await loadSavedMessages();
    setMessage('Локальное подключение Gmail удалено.');
  } catch (error) {
    setMessage(error.message, 'error');
  } finally {
    disconnecting = false;
  }
}

render();
scheduleClock();


function applyMailData(data) {
  if (data.customCategories) setCustomCategories(data.customCategories, { rerender: false });
  if (data.mutedSenders) setMutedSenders(data.mutedSenders);
  const marksChanged = Boolean(data.hiddenEvents) && setHiddenEvents(data.hiddenEvents);
  const previousIds = shared.knownMessageIds;
  applyServerLists({ messages: data.messages || [], hiddenMessages: data.hiddenMessages || [], marketingMessages: data.marketingMessages || [], trashedMessages: data.trashedMessages || [] });
  shared.pinnedNewIds = updatePinnedNew(shared.pinnedNewIds, shared.allMessages, { reset: shared.resetPinnedNew, knownIds: previousIds });
  shared.resetPinnedNew = false;
  shared.newMessageIds = new Set(data.newMessageIds || []);
  shared.messagesLoaded = true;
  shared.loadFailure = '';
  showLastUpdated(data.lastRefreshAt);
  syncList();
  // Hidden in another window, or the titles were translated: the list of letters knows nothing of it.
  if (marksChanged) redrawCalendar();
  void loadCalendarSync();
}

// Notifications are macOS notifications sent by the server through «Mail Radar.app» (no browser, no page address).
// One switch for all accounts in «⋯», plus an opt-out per account in the account menu; both live in server settings.
let serverNotify = { enabled: false, disabled: [], available: false };
function applyNotifySettings(settings) {
  if (typeof settings.notifyEnabled !== 'boolean') return;
  serverNotify = { enabled: settings.notifyEnabled, disabled: settings.notifyDisabledAccounts || [], available: Boolean(settings.notificationsAvailable) };
  renderNotificationToggle();
}
function notificationsEnabled(accountId = shared.currentAccountId) {
  return serverNotify.available && serverNotify.enabled && !serverNotify.disabled.includes(accountId);
}

async function saveNotifySettings(enabled, disabled) {
  renderRefreshSettings(await api('/api/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ notifyEnabled: enabled, notifyDisabledAccounts: disabled }) }));
}

async function setAccountNotifications(account, enabled) {
  try {
    if (enabled && !serverNotify.enabled) {
      // Turning one account on with the global switch off: the others stay off.
      await saveNotifySettings(true, shared.accounts.map(entry => entry.id).filter(id => id !== account.id));
      void api('/api/notifications/test', { method: 'POST' }).catch(() => {});
    } else {
      const disabled = new Set(serverNotify.disabled);
      if (enabled) disabled.delete(account.id); else disabled.add(account.id);
      await saveNotifySettings(serverNotify.enabled, [...disabled]);
    }
    showToast(enabled ? `Уведомления для ${account.email} включены.` : `Уведомления для ${account.email} выключены.`);
  } catch (error) { setMessage(error.message, 'error'); }
}

function renderNotificationToggle() {
  const button = $('#toggle-notifications');
  const enabled = serverNotify.enabled && shared.accounts.some(account => !serverNotify.disabled.includes(account.id));
  button.disabled = !serverNotify.available;
  // A bell in the header showing the state: crossed out while notifications are off; the tooltip says what a click does.
  const label = !serverNotify.available ? 'Уведомления недоступны: нужно приложение Mail Radar для macOS. Чтобы установить его, дважды нажмите «Install Mail Radar» в папке Mail Radar' : enabled ? 'Выключить уведомления для всех аккаунтов' : 'Включить уведомления для всех аккаунтов';
  button.setAttribute('aria-pressed', String(enabled));
  button.setAttribute('aria-label', label);
  button.title = label;
}

// The global switch turns every account on or off at once.
$('#toggle-notifications').addEventListener('click', async () => {
  const enabled = serverNotify.enabled && shared.accounts.some(account => !serverNotify.disabled.includes(account.id));
  try {
    await saveNotifySettings(!enabled, []);
    if (enabled) return showToast('Уведомления выключены для всех аккаунтов.');
    showToast('Уведомления включены для всех аккаунтов. Пробное уведомление уже отправлено.');
    await api('/api/notifications/test', { method: 'POST' });
  } catch (error) { setMessage(error.message, 'error'); }
});
renderNotificationToggle();

// Page style from «⋯» → «Стиль»: «Моно» (data-style="mono", the default) or «Классический» (no attribute).
const styleKey = 'mailRadar.styleVariant';
function applyStyleVariant(choice) {
  if (choice === 'classic') delete document.documentElement.dataset.style;
  else document.documentElement.dataset.style = 'mono';
  for (const button of document.querySelectorAll('[data-style-choice]')) button.setAttribute('aria-pressed', String(button.dataset.styleChoice === (choice === 'classic' ? 'classic' : 'mono')));
  updateDocumentTitle();
  if (!shared.mailRefreshActive && typeof progressHideTimer !== 'undefined' && !progressHideTimer) showIdleOwl();
  // Widths change with the font: let sliding indicators and tab dividers re-measure.
  requestAnimationFrame(() => { moveTabIndicator(); shared.accountIndicator?.move(); });
}
for (const button of document.querySelectorAll('[data-style-choice]')) button.addEventListener('click', event => {
  event.stopPropagation();
  const choice = button.dataset.styleChoice;
  try { localStorage.setItem(styleKey, choice); } catch { }
  applyStyleVariant(choice);
});
applyStyleVariant((() => { try { return localStorage.getItem(styleKey) || 'mono'; } catch { return 'mono'; } })());

// Accent and logo colours from «⋯»: data-accent switches the accent tokens, --logo paints the logo and the tab icon.
const accentKey = 'mailRadar.accent';
const logoColorKey = 'mailRadar.logoColor';
const logoColors = {"red": "#d63a33", "crimson": "#b02a3e", "coral": "#f0705a", "orange": "#ef7d32", "amber": "#e0a21a", "olive": "#7b8a26", "lime": "#7ab51e", "green": "#3a944a", "forest": "#2f6b3e", "mint": "#22a884", "teal": "#138f9a", "cyan": "#1aa7c4", "sky": "#1e92d6", "blue": "#2f63d8", "navy": "#24427f", "indigo": "#4c4fd6", "lavender": "#9a86e8", "violet": "#7a4fe0", "plum": "#9a3f8e", "magenta": "#c23aa6", "pink": "#d8447f", "rose": "#e46f8f", "coffee": "#8a5a35", "graphite": "#4b5566"};
function applyColors() {
  // One choice colours both the accent and the logo.
  let accent = 'blue';
  try { accent = localStorage.getItem(accentKey) || 'blue'; } catch { }
  if (!logoColors[accent]) accent = 'blue';
  if (accent === 'blue') delete document.documentElement.dataset.accent; else document.documentElement.dataset.accent = accent;
  document.documentElement.style.setProperty('--logo', logoColors[accent]);
  for (const button of document.querySelectorAll('[data-accent-choice]')) button.setAttribute('aria-pressed', String(button.dataset.accentChoice === accent));
  updateDocumentTitle();
  requestAnimationFrame(() => { moveTabIndicator(); shared.accountIndicator?.move(); });
}
for (const row of document.querySelectorAll('.menu-colors')) {
  row.addEventListener('click', event => {
    event.stopPropagation();
    const toggle = event.target.closest('.menu-color-toggle');
    if (toggle) {
      const open = row.classList.toggle('is-open');
      toggle.setAttribute('aria-expanded', String(open));
      return;
    }
    const button = event.target.closest('[data-accent-choice]');
    if (!button) return;
    try { localStorage.setItem(accentKey, button.dataset.accentChoice); localStorage.removeItem(logoColorKey); } catch { }
    applyColors();
  });
}
applyColors();

// Theme: «Авто» follows the system, «Светлая»/«Тёмная» set data-theme on <html> (read early by a script in <head>).
// Sections of «⋯» fold; the ones left open stay open next time.
// The «⋯» menu ends above the bottom of the window (it scrolls inside): its height is fitted on open and on resize,
// from where it really starts (the header is taller on a phone).
function fitMoreMenu() {
  const list = document.querySelector('#more-menu > .menu-list');
  if (!list || !moreMenu.open) return;
  list.style.maxHeight = `${Math.max(160, window.innerHeight - list.getBoundingClientRect().top - 12)}px`;
}
moreMenu.addEventListener('toggle', fitMoreMenu);
// The interval switch lives in the menu: its sliding mark is measured once the menu (and the section) is open.
moreMenu.addEventListener('toggle', () => requestAnimationFrame(() => shared.frequencyIndicator?.move()), true);
addEventListener('resize', fitMoreMenu);
const menuSectionsKey = 'mailRadar.menuSections';
(() => {
  let open = [];
  try { open = JSON.parse(localStorage.getItem(menuSectionsKey) || '[]'); } catch { }
  for (const section of document.querySelectorAll('#more-menu .menu-section')) {
    section.open = open.includes(section.dataset.section);
    section.addEventListener('toggle', () => {
      const now = [...document.querySelectorAll('#more-menu .menu-section[open]')].map(element => element.dataset.section);
      try { localStorage.setItem(menuSectionsKey, JSON.stringify(now)); } catch { }
    });
  }
})();

// Monospace font of «Моно» («⋯ → Вид → Шрифт»): JetBrains Mono by default or Fira Code, both bundled in fonts/.
const fontKey = 'mailRadar.font';
const fontChoices = ['jetbrains', 'fira'];
function applyFont(choice) {
  if (choice && choice !== 'jetbrains' && fontChoices.includes(choice)) document.documentElement.dataset.font = choice;
  else delete document.documentElement.dataset.font;
  const current = document.documentElement.dataset.font || 'jetbrains';
  for (const button of document.querySelectorAll('[data-font-choice]')) button.setAttribute('aria-pressed', String(button.dataset.fontChoice === current));
  // Widths change with the font: let sliding indicators re-measure once it has loaded.
  void document.fonts?.ready.then(() => requestAnimationFrame(() => { moveTabIndicator(); shared.accountIndicator?.move(); }));
}
document.querySelector('.menu-font')?.addEventListener('click', event => {
  const button = event.target.closest('[data-font-choice]');
  if (!button) return;
  event.stopPropagation();
  try { if (button.dataset.fontChoice === 'jetbrains') localStorage.removeItem(fontKey); else localStorage.setItem(fontKey, button.dataset.fontChoice); } catch { }
  applyFont(button.dataset.fontChoice);
  trackActivity('style');
});
applyFont((() => { try { return localStorage.getItem(fontKey) || 'jetbrains'; } catch { return 'jetbrains'; } })());

// «Размер текста» (− / + in «⋯»): the whole page content (main) is zoomed 90–115 %; menus, bubbles and popovers outside main keep their size.
const textSizeKey = 'mailRadar.textSize';
function applyTextSize(value) {
  const size = Math.min(115, Math.max(90, Math.round(Number(value) / 5) * 5 || 100));
  document.documentElement.style.setProperty('--text-zoom', String(size / 100));
  const label = document.querySelector('#text-size-value');
  if (label) label.textContent = `${size} %`;
  const smaller = document.querySelector('#text-smaller');
  const bigger = document.querySelector('#text-bigger');
  if (smaller) smaller.disabled = size <= 90;
  if (bigger) bigger.disabled = size >= 115;
  textSize = size;
  requestAnimationFrame(() => { moveTabIndicator(); shared.accountIndicator?.move(); });
  return size;
}
// − and + step by 5 % (a slider made the page jump under the finger while dragging).
let textSize = 100;
for (const [id, step] of [['#text-smaller', -5], ['#text-bigger', 5]]) document.querySelector(id)?.addEventListener('click', event => {
  event.stopPropagation();
  const size = applyTextSize(textSize + step);
  try { if (size === 100) localStorage.removeItem(textSizeKey); else localStorage.setItem(textSizeKey, String(size)); } catch { }
});
applyTextSize((() => { try { return localStorage.getItem(textSizeKey) || 100; } catch { return 100; } })());

const themeKey = 'mailRadar.theme';
function applyTheme(choice) {
  if (choice === 'light' || choice === 'dark') document.documentElement.dataset.theme = choice;
  else delete document.documentElement.dataset.theme;
  for (const button of document.querySelectorAll('[data-theme-choice]')) button.setAttribute('aria-pressed', String(button.dataset.themeChoice === (choice || 'system')));
  // The red dot on the tab icon takes its colour from the theme.
  shared.faviconBadgeShown = null;
  updateDocumentTitle();
}
document.querySelector('.menu-theme').addEventListener('click', event => {
  const button = event.target.closest('[data-theme-choice]');
  if (!button) return;
  event.stopPropagation();
  const choice = button.dataset.themeChoice;
  try { if (choice === 'system') localStorage.removeItem(themeKey); else localStorage.setItem(themeKey, choice); } catch { }
  applyTheme(choice);
});
applyTheme((() => { try { return localStorage.getItem(themeKey) || 'system'; } catch { return 'system'; } })());


// With a mouse or trackpad the shortcut hints live under the keyboard icon in the header and open on hover;
// on touch screens they stay a row above the tabs that can be closed.
const shortcutMenu = $('#shortcut-menu');
const hoverDevice = matchMedia('(hover: hover) and (pointer: fine)');
function placeShortcutBar() {
  const bar = $('#shortcut-bar');
  if (hoverDevice.matches) {
    shortcutMenu.append(bar);
    bar.classList.remove('hidden');
  } else {
    $('#category-tabs').before(bar);
    let visible = true;
    try { visible = localStorage.getItem(shortcutBarKey) !== '0'; } catch { }
    bar.classList.toggle('hidden', !visible);
  }
}
const shortcutBarKey = 'mailRadar.shortcutBar';
function setShortcutBarVisible(visible) {
  $('#shortcut-bar').classList.toggle('hidden', !visible);
  try { localStorage.setItem(shortcutBarKey, visible ? '1' : '0'); } catch { }
}
$('#shortcut-button').addEventListener('click', clickEvent => {
  clickEvent.stopPropagation();
  shortcutMenu.classList.toggle('is-open');
});
document.addEventListener('click', clickEvent => { if (!shortcutMenu.contains(clickEvent.target)) shortcutMenu.classList.remove('is-open'); });
shortcutMenu.addEventListener('mouseleave', () => shortcutMenu.classList.remove('is-open'));
$('#shortcut-close').addEventListener('click', () => setShortcutBarVisible(false));
hoverDevice.addEventListener('change', placeShortcutBar);
placeShortcutBar();

$('#mail-period').addEventListener('input', event => showPeriod(Number(event.target.value)));
// Saved on release, not on every step of the drag. A longer period needs a check, a shorter one only trims the list.
$('#mail-period').addEventListener('change', async event => {
  const days = Number(event.target.value);
  const previous = mailPeriodDays;
  if (days === previous) return;
  try {
    renderRefreshSettings(await api('/api/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mailPeriodDays: days })
    }));
    await loadSavedMessages();
    if (shared.mailRefreshActive || refreshRun) {
      // A running check uses the old period: stop it and start again with the new one.
      showToast(`Перезапускаю проверку за ${periodLabel(days)}.`);
      await stopRefresh();
      void refresh();
    } else if (days > previous && shared.gmailStatus?.modelReady !== false) {
      showToast(`Проверяю почту за ${periodLabel(days)}.`);
      void refresh();
    } else showToast(`Показываю письма за ${periodLabel(days)}.`);
  } catch (error) {
    setMessage(error.message, 'error');
    showPeriod(previous);
  }
});

const searchInput = $('#mail-search');
searchInput.addEventListener('input', () => {
  shared.searchQuery = searchInput.value;
  render();
});
searchInput.addEventListener('keydown', event => {
  if (event.key !== 'Escape') return;
  event.stopPropagation();
  if (searchInput.value) {
    searchInput.value = '';
    shared.searchQuery = '';
    render();
  } else searchInput.blur();
});

function isTypingTarget(target) {
  return target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));
}

function focusCardAt(index) {
  const list = [...cards.querySelectorAll('.card[data-message-id]')];
  if (!list.length) return;
  const card = list[Math.max(0, Math.min(index, list.length - 1))];
  card.focus({ preventScroll: true });
  card.scrollIntoView({ block: 'nearest', behavior: reducedMotion.matches ? 'auto' : 'smooth' });
}

// Cmd+Backspace moves the focused mail to the Gmail Trash, as in Apple Mail; Cmd+] archives it (in «Архив» — returns it).
// event.code keeps ] working in the Russian layout; preventDefault stops the browser's own Cmd+] (forward).
document.addEventListener('keydown', event => {
  if (!event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
  const toTrash = event.key === 'Backspace';
  if (!toTrash && event.code !== 'BracketRight') return;
  if (event.defaultPrevented || isTypingTarget(event.target)) return;
  const current = targetCard();
  // A letter already on its way out (archived, trashed, returned) takes no second action.
  if (current?.classList.contains('is-out')) return;
  const button = current?.querySelector(toTrash ? '.mail-trash' : '.mail-action');
  const item = current && getMailById(current.dataset.messageId);
  if (!button || button.disabled || !item) return;
  event.preventDefault();
  button.disabled = true;
  // Trash, archive and restoring from the archive move the selection to the next letter at once (sendOff()).
  const restoring = !toTrash && (shared.activeCategory === 'archive' || shared.activeCategory === 'trash');
  const action = toTrash ? trashMail(item) : restoring ? restoreMails([item.id]) : archiveMail(item);
  void action.then(done => { if (!done || (restoring && findCard(item.id))) button.disabled = false; });
});

// Клавиши определяются по event.code, поэтому работают и в русской раскладке.
document.addEventListener('keydown', event => {
  if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || isTypingTarget(event.target)) return;
  if (moreMenu.open || modelMenu.open) return;
  const list = [...cards.querySelectorAll('.card[data-message-id]')];
  const current = document.activeElement?.closest?.('.card[data-message-id]');
  const index = current ? list.indexOf(current) : -1;
  if (event.code === 'Slash' && !event.shiftKey) {
    event.preventDefault();
    searchInput.focus();
    searchInput.select();
  } else if (event.shiftKey) {
    return;
  } else if (event.code === 'ArrowDown' || event.code === 'ArrowUp') {
    // Arrows move between mails from a card or from the page itself; other controls keep their own arrow keys.
    if (!current && !isIdleFocus()) return;
    if (!list.length) return;
    event.preventDefault();
    if (!current) return focusCardAt(Math.max(0, list.indexOf(firstCardOnScreen())));
    focusCardAt(event.code === 'ArrowDown' ? index + 1 : Math.max(0, index - 1));
  } else if ((event.code === 'Enter' || event.code === 'NumpadEnter') && current && event.target === current) {
    event.preventDefault();
    toggleCardDetails(current);
  }
});

async function loadSavedMessages() {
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
async function refreshAccountCounts() {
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
function renderModelBusy() {
  const busy = shared.modelBusyOnServer || shared.modelWorkHere > 0;
  $('#model-status')?.classList.toggle('is-thinking', busy);
  $('#model-status')?.classList.toggle('has-problem', Boolean(shared.modelProblem));
  // Hover over the model: what it is doing right now, one line per task (or why it cannot work).
  const lines = shared.modelTasksNow.length ? shared.modelTasksNow : busy ? [shared.modelWorkHere ? 'Пишет черновик ответа' : 'Проверяет почту'] : shared.modelProblem ? [shared.modelProblem] : [];
  const activity = $('#model-activity');
  if (activity && activity.textContent !== lines.map(tr).join('')) activity.replaceChildren(...lines.map(text => Object.assign(document.createElement('span'), { textContent: text })));
}
async function withModelWork(promise) {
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
function renderModelJobs() {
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
// Hovering the species name shows a card: photo, range map and summary from Wikipedia (through the server) and a few facts.
const owlSpeciesCards = {};
let owlSpeciesCard = null;
let owlSpeciesCardTimer = 0;
function hideOwlSpeciesCard() {
  clearTimeout(owlSpeciesCardTimer);
  owlSpeciesCardTimer = setTimeout(() => { owlSpeciesCard?.remove(); owlSpeciesCard = null; }, 180);
}
async function showOwlSpeciesCard(link) {
  clearTimeout(owlSpeciesCardTimer);
  const info = owlSpeciesByKey[link.dataset.species];
  if (!info) return;
  if (owlSpeciesCard?.dataset.species === info.key) return;
  owlSpeciesCard?.remove();
  const card = owlSpeciesCard = document.createElement('div');
  card.className = 'owl-species-card';
  card.dataset.species = info.key;
  card.setAttribute('role', 'tooltip');
  card.addEventListener('pointerenter', () => clearTimeout(owlSpeciesCardTimer));
  card.addEventListener('pointerleave', hideOwlSpeciesCard);
  const render = data => {
    card.innerHTML = `<h4>${escapeText(info.name)} <i>${escapeText(info.latin)}</i></h4>
      ${data?.photo || data?.map ? `<div class="owl-species-card-images">${data.photo ? `<figure><img src="${escapeText(data.photo)}" alt="" loading="lazy" referrerpolicy="no-referrer"><figcaption>Фото</figcaption></figure>` : ''}${data.map ? `<figure><img class="is-map" src="${escapeText(data.map)}" alt="" loading="lazy" referrerpolicy="no-referrer"><figcaption>Ареал обитания</figcaption></figure>` : ''}</div>` : ''}
      ${data?.extract ? `<p>${escapeText(data.extract)}</p>` : data === undefined ? '<p class="owl-species-card-source">Загружаю из Википедии…</p>' : ''}
      <ul>${info.facts.map(fact => `<li>${escapeText(fact)}</li>`).join('')}</ul>
      <span class="owl-species-card-source">Фото, карта и описание — Википедия</span>`;
    place();
  };
  const place = () => {
    const rect = link.getBoundingClientRect();
    const menu = link.closest('.menu-list, .menu-owl')?.getBoundingClientRect() || rect;
    const width = card.offsetWidth, height = card.offsetHeight;
    let left = menu.left - width - 12;
    let top = Math.min(Math.max(12, rect.top - 60), innerHeight - height - 12);
    if (left < 12) { left = Math.min(Math.max(12, rect.left), innerWidth - width - 12); top = Math.min(rect.bottom + 8, innerHeight - height - 12); }
    card.style.left = `${left}px`;
    card.style.top = `${Math.max(12, top)}px`;
  };
  document.body.append(card);
  render(owlSpeciesCards[info.key]);
  if (owlSpeciesCards[info.key] === undefined) {
    try { const response = await fetch(`/api/owl-species/${encodeURIComponent(info.key)}`); owlSpeciesCards[info.key] = response.ok ? await response.json() : null; }
    catch { owlSpeciesCards[info.key] = null; }
    if (owlSpeciesCard === card) render(owlSpeciesCards[info.key]);
  }
}
const owlSpeciesLine = document.querySelector('#owl-species');
if (matchMedia('(hover: hover)').matches) {
  owlSpeciesLine?.addEventListener('pointerover', event => { const link = event.target.closest('.owl-species-link'); if (link) void showOwlSpeciesCard(link); });
  owlSpeciesLine?.addEventListener('pointerout', event => { if (event.target.closest('.owl-species-link')) hideOwlSpeciesCard(); });
}
owlSpeciesLine?.addEventListener('focusin', event => { const link = event.target.closest('.owl-species-link'); if (link) void showOwlSpeciesCard(link); });
owlSpeciesLine?.addEventListener('focusout', hideOwlSpeciesCard);
document.querySelector('#more-menu')?.addEventListener('toggle', event => { if (!event.currentTarget.open) { owlSpeciesCard?.remove(); owlSpeciesCard = null; } });
document.querySelector('#owl-volume')?.addEventListener('input', event => {
  owlPrefs.volume = Number(event.target.value);
  saveOwlPrefs();
});
document.querySelector('#owl-volume')?.addEventListener('change', () => playOwlHoot());
applyOwlPrefs();

// During a check the owl glances at the mouse every ~25 s and grumbles that the letters keep her from it.
setInterval(() => {
  if (!shared.mailRefreshActive || shared.owlBubble || document.hidden) return;
  const scene = document.querySelector('.owl-scene');
  if (!scene?.offsetWidth) return;
  replayPoke(scene, 'is-eyeing-mouse', 1_600);
  setTimeout(() => { showOwlFact(owlLineQueue.busy.shift() || owlGrumble('busy')); prefetchOwlLine('busy'); }, 400);
}, 25_000);

// The first line is prepared soon after the page has the mail.
// Facts first, so the first prepared line can already use them.
setTimeout(() => prepareOwlMailFacts().finally(() => prefetchOwlLine(shared.mailRefreshActive ? 'busy' : 'asleep')).finally(prefetchOwlFacts), 4_000);


// Charts for the debug panel from the stored statistics (GET /api/owl-stats): plain SVG bars in token colours.
let owlStatsData = null;
async function loadOwlStats() {
  try { owlStatsData = await (await fetch('/api/owl-stats')).json(); } catch { }
  renderOwlLog();
}
function owlChartsHtml() {
  if (!owlStatsData) return '<p class="owl-debug-empty">Загружаю статистику…</p>';
  const { days, weeks = {}, activity, labels, bytes = 0 } = owlStatsData;
  const today = new Date();
  const dayKeys = Array.from({ length: 30 }, (_, index) => { const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 29 + index); return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`; });
  const W = 540, H = 90;
  const bars = (values, { stacked = null, labelsUnder = null } = {}) => {
    const series = stacked || [values];
    const totals = series[0].map((_, index) => series.reduce((sum, list) => sum + list[index], 0));
    const max = Math.max(1, ...totals);
    const width = W / totals.length;
    let svg = `<svg class="owl-chart" viewBox="0 0 ${W} ${H + 14}" role="img">`;
    totals.forEach((_, index) => {
      let y = H;
      series.forEach((list, layer) => {
        const h = list[index] / max * H;
        if (h > 0) svg += `<rect class="owl-chart-s${layer}" x="${index * width + 1}" y="${y - h}" width="${Math.max(1, width - 2)}" height="${h}"><title>${list[index]}</title></rect>`;
        y -= h;
      });
      if (labelsUnder && labelsUnder[index]) svg += `<text x="${index * width + width / 2}" y="${H + 11}" text-anchor="middle">${labelsUnder[index]}</text>`;
    });
    return `${svg}<text class="owl-chart-max" x="${W}" y="9" text-anchor="end">макс. ${max}</text></svg>`;
  };
  const hoursSum = (source, keys, pick) => { const out = new Array(24).fill(0); for (const key of keys) (pick(source[key]) || []).forEach((value, hour) => { out[hour] += value; }); return out; };
  const hourLabels = Array.from({ length: 24 }, (_, hour) => (hour % 3 === 0 ? String(hour) : ''));
  const dayLabels = dayKeys.map((key, index) => (index % 5 === 0 ? key.slice(8) : ''));
  const mailStack = [dayKeys.map(key => days[key]?.important || 0), dayKeys.map(key => days[key]?.archived || 0), dayKeys.map(key => days[key]?.ads || 0)];
  const actionTotals = {};
  for (const key of dayKeys) for (const [type, value] of Object.entries(activity.days?.[key]?.counts || {})) actionTotals[type] = (actionTotals[type] || 0) + value;
  const actionRows = Object.entries(actionTotals).sort((a, b) => b[1] - a[1]);
  const actionMax = Math.max(1, ...actionRows.map(([, value]) => value));
  const reaction = activity.reaction || {};
  const avg = key => reaction[key]?.count ? `${(reaction[key].sum / reaction[key].count).toLocaleString(uiLocale(), { minimumFractionDigits: 1, maximumFractionDigits: 1 })} ч` : '—';
  // Maps summed over the 30 days, shown as bar rows.
  const sumMaps = (source, pick) => { const out = {}; for (const key of dayKeys) for (const [name, value] of Object.entries(pick(source[key]) || {})) out[name] = (out[name] || 0) + value; return out; };
  const rows = (map, names = {}, limit = 8) => {
    const list = Object.entries(map).sort((a, b) => b[1] - a[1]).slice(0, limit);
    if (!list.length) return '<p class="owl-debug-empty">Пока нет данных.</p>';
    const max = Math.max(1, ...list.map(([, value]) => value));
    return `<div class="owl-chart-rows">${list.map(([name, value]) => `<div class="owl-chart-row"><span${names[name] ? '' : ' class="owl-debug-raw"'}>${escapeText(names[name] || name)}</span><span class="owl-chart-track"><span style="width: ${value / max * 100}%"></span></span><b>${value}</b></div>`).join('')}</div>`;
  };
  // A year by weeks: folded weeks plus the recent days summed into their weeks.
  const weekOf = key => { const date = new Date(`${key}T12:00:00`); date.setDate(date.getDate() - (date.getDay() + 6) % 7); return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`; };
  const byWeek = {};
  for (const [key, bucket] of [...Object.entries(weeks), ...Object.entries(days)]) {
    const week = byWeek[weekOf(key)] ??= [0, 0, 0];
    week[0] += bucket.important || 0; week[1] += bucket.archived || 0; week[2] += bucket.ads || 0;
  }
  const weekKeys = Object.keys(byWeek).sort().slice(-53);
  const weekStack = [0, 1, 2].map(layer => weekKeys.map(key => byWeek[key][layer]));
  const average = (key, unit, scale = 1) => { let sum = 0, count = 0; for (const day of dayKeys) { sum += activity.days?.[day]?.[key]?.sum || 0; count += activity.days?.[day]?.[key]?.count || 0; } return count ? `${Math.round(sum / count / scale)} ${tr(unit)}` : '—'; };
  const minutes = dayKeys.map(key => Math.round((activity.days?.[key]?.secs || 0) / 60));
  const counts = actionTotals;
  const head = `<p class="owl-debug-empty">Обновляется само каждые 15 секунд и после твоих действий · файл статистики ${(bytes / 1024).toFixed(1)} КБ</p>`;
  // Each chart is its own block; the blocks sit in a grid, so a wide debug screen does not blow them up.
  const body = `<h4>Письма за 30 дней</h4><p class="owl-chart-legend"><i class="owl-chart-s0"></i>важные <i class="owl-chart-s1"></i>в архиве <i class="owl-chart-s2"></i>реклама</p>${bars(null, { stacked: mailStack, labelsUnder: dayLabels })}
    <h4>Все письма по дням, включая неважные</h4>${bars(dayKeys.map(key => days[key]?.meta?.all || 0), { labelsUnder: dayLabels })}
    <h4>Год по неделям (${weekKeys.length})</h4>${bars(null, { stacked: weekStack, labelsUnder: weekKeys.map((key, index) => (index % 4 === 0 ? key.slice(5).replace('-', '.') : '')) })}
    <h4>Когда приходят письма (по часам, 30 дней)</h4>${bars(hoursSum(days, dayKeys, day => day?.hours), { labelsUnder: hourLabels })}
    <h4>Частые слова (30 дней)</h4>${rows(sumMaps(days, day => day?.words), {}, 12)}
    <h4>Языки писем</h4>${rows(sumMaps(days, day => day?.meta?.langs), { ru: 'русский', en: 'английский', nl: 'нидерландский', other: 'другие' })}
    <h4>Длина писем</h4>${rows(sumMaps(days, day => day?.meta?.sizes), { short: 'короткие', medium: 'средние', long: 'длинные' })}
    <h4>Домены отправителей</h4>${rows(sumMaps(days, day => day?.meta?.domains))}
    <p>С вложениями: <b>${dayKeys.reduce((sum, key) => sum + (days[key]?.meta?.attached || 0), 0)}</b> · новых отправителей: <b>${dayKeys.reduce((sum, key) => sum + (days[key]?.newSenders || 0), 0)}</b></p>
    <h4>Минуты на странице по дням</h4>${bars(minutes, { labelsUnder: dayLabels })}
    <h4>Когда ты на сайте (действия по часам, 30 дней)</h4>${bars(hoursSum(activity.days || {}, dayKeys, day => day?.hours), { labelsUnder: hourLabels })}
    <h4>Действия за 30 дней</h4>${actionRows.length ? `<div class="owl-chart-rows">${actionRows.map(([type, value]) => `<div class="owl-chart-row"><span>${escapeText(labels[type] || type)}</span><span class="owl-chart-track"><span style="width: ${value / actionMax * 100}%"></span></span><b>${value}</b></div>`).join('')}</div>` : '<p class="owl-debug-empty">Действий ещё не было.</p>'}
    <h4>Вкладки</h4>${rows(sumMaps(activity.days || {}, day => day?.tabs))}
    <h4>Скорость</h4><p>До первого действия после захода: <b>${average('firstAction', 'сек')}</b> · до разбора новых писем: <b>${average('toZero', 'мин', 60)}</b> · горячих клавиш: <b>${counts.shortcut || 0}</b> · проверок вручную / всего: <b>${counts['check-manual'] || 0} / ${counts.check || 0}</b></p>
    <p>От прихода письма до архива: <b>${avg('archive')}</b>, до корзины: <b>${avg('trash')}</b>, до открытия подробностей: <b>${avg('details')}</b>. Проверка почты в среднем: <b>${reaction['check-ms']?.count ? `${Math.round(reaction['check-ms'].sum / reaction['check-ms'].count / 1000)} с` : '—'}</b>.</p>`;
  return `${head}<div class="owl-charts">${body.split(/(?=<h4>)/).filter(part => part.trim()).map(part => `<div class="owl-chart-block">${part}</div>`).join('')}</div>`;
}
// While the charts are open they follow the statistics: every 15 seconds and shortly after each tracked action.
let owlStatsReloadTimer = 0;
function chartsOpen() { return owlPrefs.debug && owlDebugOpen === 'charts' && !document.querySelector('.owl-debug')?.classList.contains('is-collapsed') && !document.hidden; }
function scheduleOwlStatsReload(delay = 1_500) {
  if (!chartsOpen()) return;
  clearTimeout(owlStatsReloadTimer);
  owlStatsReloadTimer = setTimeout(() => { if (chartsOpen()) loadOwlStats(); }, delay);
}
setInterval(() => { if (chartsOpen()) loadOwlStats(); }, 15_000);

// Owl debug panel (bottom left, «⋯ → Инструменты разработчика → Отладка совы»): the three pipelines behind the owl's speech and a timeline of model calls.
const owlLog = [];
function owlLogAdd(entry) {
  const item = { at: new Date(), ...entry };
  owlLog.unshift(item);
  owlLog.length = Math.min(owlLog.length, 40);
  renderOwlLog();
  return item;
}
const owlStateNames = { asleep: 'спит', busy: 'работает', done: 'закончила', error: 'ошибка' };
const owlDebug = document.createElement('section');
owlDebug.className = 'owl-debug';
owlDebug.hidden = !owlPrefs.debug;
// Tabs, one per source of what the owl says, plus the timeline of model calls; each tab has a one-line note and its own
// buttons. «×» in the head switches the panel off (with «Вернуть» in the notice), Esc folds it. The page translates the
// panel like any other text; what the model or the letters wrote is marked .owl-debug-raw and stays as it is.
const owlDebugTabs = [
  { key: 'mail', name: 'Факты о почте', note: 'Раз в сутки модель читает сводку статистики почты и пишет факты дня. Их рассказывает сова.' },
  { key: 'owl', name: 'Факты о совах', note: 'Модель пишет факты по статье Википедии об одном виде сов; запас пополняется сам.' },
  { key: 'lines', name: 'Реплики', note: 'Сервер держит запас реплик для каждого состояния совы и пополняет его, пока модель свободна.' },
  { key: 'charts', name: 'Графики', note: 'Сохранённая статистика почты и действий на странице.' },
  { key: 'log', name: 'Лента', note: 'Последние 40 событий: запросы к модели, их время и что показала сова.' }
];
owlDebug.innerHTML = `<header class="owl-debug-head"><button type="button" class="owl-debug-toggle" aria-expanded="false"><span>Отладка совы</span><span class="owl-debug-summary"></span><svg class="owl-debug-caret" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" fill="none" stroke="currentColor" stroke-width="2"/></svg></button><button type="button" class="owl-debug-close" aria-label="Закрыть отладку" title="Закрыть отладку"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></button></header>
  <div class="owl-debug-body">
    <div class="owl-debug-tabs" role="tablist" aria-label="Разделы отладки">${owlDebugTabs.map(tab => `<button type="button" role="tab" class="owl-debug-tab" data-card="${tab.key}" aria-selected="false"><span class="owl-debug-dot"></span><span>${tab.name}</span><span class="owl-debug-count"></span></button>`).join('')}</div>
    <section class="owl-debug-pane" role="tabpanel">
      <div class="owl-debug-pane-head"><p class="owl-debug-note"></p><span class="owl-debug-pane-actions"></span></div>
      <div class="owl-debug-detail"></div>
    </section>
  </div>`;
document.querySelector('.toolbar').after(owlDebug);
let owlDebugOpen = 'mail';
let owlDebugShowStats = false;
// A full-width screen under the check panel that drops down on click.
owlDebug.classList.add('is-collapsed');
function setOwlDebugCollapsed(collapsed) {
  owlDebug.classList.toggle('is-collapsed', collapsed);
  owlDebug.querySelector('.owl-debug-toggle').setAttribute('aria-expanded', String(!collapsed));
  if (!collapsed && owlDebugOpen === 'charts') loadOwlStats();
}
owlDebug.querySelector('.owl-debug-toggle').addEventListener('click', () => setOwlDebugCollapsed(!owlDebug.classList.contains('is-collapsed')));
owlDebug.querySelector('.owl-debug-close').addEventListener('click', () => {
  owlPrefs.debug = false;
  saveOwlPrefs();
  showToast('Отладка совы закрыта. Включить снова: ⋯ → Инструменты разработчика.', { actionLabel: 'Вернуть', onAction: () => { owlPrefs.debug = true; saveOwlPrefs(); } });
});
owlDebug.addEventListener('keydown', event => {
  if (event.key === 'Escape' && !owlDebug.classList.contains('is-collapsed')) { event.stopPropagation(); setOwlDebugCollapsed(true); owlDebug.querySelector('.owl-debug-toggle').focus(); }
  // Arrow keys move between the tabs, as in any tab list.
  const tab = event.target.closest('.owl-debug-tab');
  if (tab && (event.key === 'ArrowRight' || event.key === 'ArrowLeft')) {
    const tabs = [...owlDebug.querySelectorAll('.owl-debug-tab')];
    const next = tabs[(tabs.indexOf(tab) + (event.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
    next.focus();
    next.click();
  }
});
owlDebug.addEventListener('click', event => {
  const action = event.target.closest('[data-action]')?.dataset.action;
  if (action === 'refresh') return prepareOwlMailFacts(true);
  if (action === 'more') return prefetchOwlFacts();
  if (action === 'stats') { owlDebugShowStats = !owlDebugShowStats; return renderOwlLog(); }
  const card = event.target.closest('.owl-debug-tab')?.dataset.card;
  if (card) { owlDebugOpen = card; renderOwlLog(); if (card === 'charts') loadOwlStats(); }
});
function renderOwlLog() {
  if (!owlPrefs.debug) return;
  const readyLines = Object.values(owlLineQueue).reduce((sum, list) => sum + list.length, 0);
  // A one-line summary in the head, so the collapsed row still tells what is ready.
  owlDebug.querySelector('.owl-debug-summary').textContent = `${owlMailFactsList.length} фактов дня · ${owlFactsQueue.length} о совах в запасе · реплик готово ${readyLines}`;
  const time = date => date ? date.toLocaleTimeString(uiLocale(), { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '—';
  // Each tab: a status dot and a count.
  const tabState = {
    mail: [owlMailFactsFetching ? 'busy' : owlMailFactsList.length ? 'ok' : 'empty', owlMailFactsList.length],
    owl: [owlFactsFetching ? 'busy' : owlFactsQueue.length ? 'ok' : 'empty', owlFactsQueue.length],
    lines: [Object.values(owlLineFetching).some(Boolean) ? 'busy' : readyLines ? 'ok' : 'empty', readyLines],
    charts: [owlStatsData ? 'ok' : 'empty', owlStatsData ? Object.keys(owlStatsData.days).length : ''],
    log: [owlLog.some(item => item.status === 'идёт') ? 'busy' : owlLog.some(item => item.status === 'ошибка') ? 'error' : owlLog.length ? 'ok' : 'empty', owlLog.length]
  };
  for (const tab of owlDebug.querySelectorAll('.owl-debug-tab')) {
    const [state, count] = tabState[tab.dataset.card];
    tab.dataset.state = state;
    tab.setAttribute('aria-selected', String(tab.dataset.card === owlDebugOpen));
    tab.tabIndex = tab.dataset.card === owlDebugOpen ? 0 : -1;
    tab.querySelector('.owl-debug-count').textContent = String(count);
  }
  const info = owlDebugTabs.find(tab => tab.key === owlDebugOpen);
  const meta = {
    mail: [`Сводка за ${owlMailFactsDay || '—'}`, owlMailStatsBytes && `${(owlMailStatsBytes / 1024).toFixed(1)} КБ для модели`, `рассказано ${owlMailFactsTold.size}`],
    owl: [`${owlFactsSeen.length} рассказано`, owlFactsSpecies ? `последняя статья: ${owlFactsSpecies}` : 'статья ещё не загружалась']
  }[owlDebugOpen]?.filter(Boolean).map(tr).join(' · ');
  owlDebug.querySelector('.owl-debug-note').innerHTML = `${escapeText(info.note)}${meta ? `<small>${escapeText(meta)}</small>` : ''}`;
  owlDebug.querySelector('.owl-debug-pane-actions').innerHTML = {
    mail: `<button type="button" data-action="refresh">Пересобрать сейчас</button><button type="button" data-action="stats" aria-pressed="${owlDebugShowStats}">Сводка для модели</button>`,
    owl: '<button type="button" data-action="more">Ещё партию</button>'
  }[owlDebugOpen] || '';
  const detail = owlDebug.querySelector('.owl-debug-detail');
  // The page leaves these lists alone; told lines and facts may be built-in ones, so they go through tr() as in the bubble.
  const listHtml = (title, items, empty) => `<h4>${title}</h4>${items.length ? `<ul class="owl-debug-raw">${items.map(text => `<li>${escapeText(text)}</li>`).join('')}</ul>` : `<p class="owl-debug-empty">${empty}</p>`}`;
  if (owlDebugOpen !== 'log') {
    detail.innerHTML = owlDebugOpen === 'owl' ? listHtml('В запасе', owlFactsQueue, 'Запас пуст — партия готовится.') + listHtml(`Уже рассказаны (повторяются, когда их больше 200)`, [...owlFactsSeen].reverse().slice(0, 30).map(tr), 'Пока ни одного.')
      : owlDebugOpen === 'charts' ? owlChartsHtml()
      : owlDebugOpen === 'lines' ? `<p class="owl-debug-chips">${Object.entries(owlLineQueue).map(([state, list]) => `<span class="owl-debug-chip${list.length ? ' is-ready' : ''}${owlLineFetching[state] ? ' is-busy' : ''}">${tr(owlStateNames[state])} ${owlLineFetching[state] ? '…' : list.length}</span>`).join('')}</p>` + listHtml('Готовые реплики', Object.entries(owlLineQueue).flatMap(([state, list]) => list.map(text => `${tr(owlStateNames[state])}: ${text}`)), 'Пока нет — пишутся в фоне.') + listHtml('Последние показанные', [...recentOwlLines].reverse().map(tr), 'Сова ещё ничего не говорила.')
      : listHtml('Факты дня (их рассказывает сова)', owlMailFactsList, 'Пока нет — модель ещё не собрала.') + (owlDebugShowStats ? `<h4>Сводка статистики, которую модель читает раз в сутки</h4><pre>${escapeText(owlMailStatsShown || tr('Сводка не менялась с прошлого раза: наблюдения взяты из сохранённых.'))}</pre>` : '');
    return;
  }
  if (!detail.querySelector('.owl-debug-timeline')) detail.innerHTML = '<ol class="owl-debug-timeline"></ol>';
  // Timeline: what happened, how long the model took, what came back.
  const kinds = { request: 'Реплика', facts: 'Наблюдения', owlfacts: 'Факты о совах', shown: 'Показано' };
  if (!owlLog.length) { detail.innerHTML = '<p class="owl-debug-empty">Событий пока нет.</p>'; return; }
  detail.querySelector('.owl-debug-timeline').replaceChildren(...owlLog.map(item => {
    const row = document.createElement('li');
    row.className = `owl-debug-event is-${item.kind}`;
    const status = item.kind === 'shown' ? (item.source || '') : item.status;
    const tone = item.kind === 'shown' ? 'shown' : item.status === 'идёт' ? 'busy' : item.status === 'ошибка' ? 'error' : 'ok';
    const ms = item.debug?.ms || 0;
    row.innerHTML = `<div class="owl-debug-event-head"><time>${time(item.at)}</time><span class="owl-debug-kind">${kinds[item.kind] || item.kind}</span>${item.state && item.kind !== 'facts' && item.kind !== 'owlfacts' ? `<span class="owl-debug-state">${owlStateNames[item.state] || ''}</span>` : ''}<span class="owl-debug-status is-${tone}">${escapeText(status)}${item.duplicate ? ' · повтор, отброшено' : ''}</span>${ms ? `<span class="owl-debug-ms">${(ms / 1000).toFixed(1)} с</span>` : ''}</div>${ms ? `<div class="owl-debug-bar"><span style="width: ${Math.min(100, ms / 600)}%"></span></div>` : ''}${item.text ? `<p class="owl-debug-text${item.kind === 'request' ? ' owl-debug-raw' : ''}">${escapeText(item.text)}</p>` : ''}${item.error ? `<p class="owl-debug-text is-error">${escapeText(item.error)}</p>` : ''}`;
    if (item.debug) {
      const more = document.createElement('details');
      more.innerHTML = `<summary>Промпт и ответ · ${escapeText(item.debug.model || '')}</summary><pre></pre>`;
      more.querySelector('pre').textContent = [['СИСТЕМА:', item.debug.system], ['ПОЛЬЗОВАТЕЛЬ:', item.debug.user], ['ОТВЕТ МОДЕЛИ:', item.debug.raw]].map(([name, text]) => `${tr(name)}\n${text}`).join('\n\n');
      row.append(more);
    }
    return row;
  }));
}
renderOwlLog();

// What the user does on the page, counted on the server for the owl's statistics (POST /api/activity; no content is sent).
// Activity for the owl's statistics: counts and times only, nothing of the mail itself.
const activityThrottle = {};
function trackActivity(type, extra = {}) {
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
async function askMailTime(intervals = null) {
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

let mailTimeOpen = false;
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

