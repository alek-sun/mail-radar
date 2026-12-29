// First: the page starts in this order.
import { $ } from './language.js';

export const cards = $('#cards');
export const message = $('#message');
export const categoryTabs = $('#category-tabs');
export const refreshFrequencyOptions = $('#refresh-frequency-options');
// What several modules change: an imported variable is read-only, a field of this object is not.
export const shared = {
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
export const marketingLevelOptions = [
  { label: 'Все', hint: 'Все рассылки, даже без выгоды' },
  { label: 'Акции', hint: 'Любые акции, в том числе слабые скидки' },
  { label: 'Выгодные', hint: 'Скидки от 20 %, бесплатное, промокоды, сгорающие баллы' },
  { label: 'Лучшие', hint: 'Скидки от 40 % и крупное бесплатное' }
];
export const marketingLevelKey = 'mailRadar.marketingLevel';
shared.marketingLevel = (() => { try { const value = Number(localStorage.getItem(marketingLevelKey)); return Number.isInteger(value) && value >= 0 && value <= 3 && localStorage.getItem(marketingLevelKey) !== null ? value : 2; } catch { return 2; } })();
// A mailing that one of the user's categories took is shown in that tab, not in «Маркетинг».
export const marketingVisible = () => { const taken = new Set(shared.customCategories.flatMap(category => category.ids || [])); return shared.marketingMessages.filter(item => (item.level ?? 2) >= shared.marketingLevel && !taken.has(item.id)); };
// The letters a user's category can hold: important mail and «Маркетинг».
export const customPool = () => [...shared.allMessages, ...shared.marketingMessages];
// «Все»: important mail plus the mailings the user's categories took (they are letters there, not ads).
export const allWithTaken = () => { const taken = new Set(shared.customCategories.flatMap(category => category.ids || [])); return [...shared.allMessages, ...shared.marketingMessages.filter(item => taken.has(item.id))]; };

// One pill slides under the selected item of a segmented control (categories, accounts, refresh frequency).
export function createSlidingIndicator(container, selector) {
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
export const jobCubes = 14;
export const jobRows = new Map(); // key → { row, bar, stepper }
export const pendingReadTimers = new Map();
export const readStatusInFlight = new Set();
export const suppressAutoReadUntilExit = new Set();
export const calendarExpandedKey = 'mailRadar.calendarMonths';
shared.calendarExpanded = (() => { try { return localStorage.getItem(calendarExpandedKey) === '3'; } catch { return false; } })();
export const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
// The narrow layout of index.html: one row of tabs, a short period date, a folding header, a low strip of the dozing owl.
export const narrowPage = window.matchMedia('(max-width: 620px)');
export const accountKey = 'mailRadar.account';
export const skipAutoRefreshKey = 'mailRadar.skipAutoRefresh';
export const storage = {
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
