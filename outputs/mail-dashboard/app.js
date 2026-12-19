const $ = selector => document.querySelector(selector);
const cards = $('#cards');
const message = $('#message');
const categoryTabs = $('#category-tabs');
const refreshFrequencyOptions = $('#refresh-frequency-options');
let allMessages = [];
let hiddenMessages = [];
let newMessageIds = new Set();
let gmailModifyEnabled = false;
let readVisibilityObserver;
let readStatusQueue = Promise.resolve();
let mailRefreshActive = false;
const pendingReadTimers = new Map();
const readStatusInFlight = new Set();
const suppressAutoReadUntilExit = new Set();
let refreshIntervalHours = 1;
let activeCategory = 'all';
let calendarMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
let selectedCalendarDate = '';

const messageCategories = ['security', 'appointments', 'finance', 'other'];
const categoryLabels = { all: 'Все', security: 'Безопасность', appointments: 'События', finance: 'Финансы', other: 'Остальное', archive: 'Архив' };

function renderRefreshSettings(intervalHours) {
  refreshIntervalHours = Number(intervalHours);
  for (const option of refreshFrequencyOptions.querySelectorAll('[data-interval-hours]')) {
    option.setAttribute('aria-pressed', String(Number(option.dataset.intervalHours) === refreshIntervalHours));
  }
}

async function loadRefreshSettings() {
  const settings = await api('/api/settings');
  renderRefreshSettings(settings.intervalHours);
}

function categoryOf(item) {
  return messageCategories.includes(item.category) ? item.category : 'other';
}

function formatDate(value) {
  return new Intl.DateTimeFormat('ru-RU', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
}

function startOfDay(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function formatRelativeDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const time = new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit' }).format(date);
  const days = Math.round((startOfDay(new Date()) - startOfDay(date)) / 86_400_000);
  if (days === 0) return `Сегодня, ${time}`;
  if (days === 1) return `Вчера, ${time}`;
  if (days > 1 && days < 7) {
    const weekday = new Intl.DateTimeFormat('ru-RU', { weekday: 'short' }).format(date);
    return `${weekday[0].toLocaleUpperCase('ru-RU')}${weekday.slice(1)}, ${time}`;
  }
  return new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(date);
}

function categoryIcon(category) {
  return categoryTabs.querySelector(`[data-category="${category}"] svg`)?.outerHTML || '';
}

function updateCurrentDateTime() {
  const now = new Date();
  const time = new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit' }).format(now);
  $('#today-time').textContent = time;
  $('#today-time').dateTime = now.toISOString();
  $('#today-weekday').textContent = capitalize(new Intl.DateTimeFormat('ru-RU', { weekday: 'long' }).format(now));
  $('#today-date').textContent = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' }).format(now).replace(/\s?г\.$/, '');
  $('#today-block').title = `Часовой пояс: ${Intl.DateTimeFormat().resolvedOptions().timeZone}`;
}

let clockDate = isoDate(new Date());
function scheduleClock() {
  const now = new Date();
  if (isoDate(now) !== clockDate) {
    clockDate = isoDate(now);
    renderCalendar();
  } else updateCurrentDateTime();
  setTimeout(scheduleClock, (60 - now.getSeconds()) * 1000 - now.getMilliseconds() + 50);
}

function showLastUpdated(value) {
  const element = $('#last-updated');
  if (!value) return;
  const label = formatRelativeDate(value);
  element.textContent = `Обновлено ${label[0].toLocaleLowerCase('ru-RU')}${label.slice(1)}`;
  element.title = formatDate(value);
}

let toastTimer;
function showToast(text) {
  const toast = $('#toast');
  toast.textContent = text;
  toast.classList.add('is-visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('is-visible'), 4_500);
}

function showCurrentEmail(emailAddress) {
  const element = $('#current-email');
  const visible = Boolean(emailAddress);
  const value = visible ? emailAddress : '';
  element.textContent = value;
  element.title = value;
  element.classList.toggle('hidden', !visible);
}

function setMessage(text, kind = '') {
  if (kind === 'success') {
    if (text) showToast(text);
    text = '';
    kind = '';
  }
  message.textContent = text;
  message.classList.remove('error', 'success', 'loading');
  if (kind) message.classList.add(kind);
}

function clearConnectionNotice() {
  const text = message.textContent;
  if (text === 'Failed to fetch' || text.startsWith('Нет связи с локальным сервером') || text.startsWith('Не удалось подключиться к серверу')) setMessage('');
}

function renderProgress(progress) {
  const wasActive = mailRefreshActive;
  mailRefreshActive = Boolean(progress?.active);
  if (mailRefreshActive) {
    readVisibilityObserver?.disconnect();
    for (const id of pendingReadTimers.keys()) clearReadTimer(id);
  } else if (wasActive) observeUnreadCards();
  const panel = $('#progress');
  $('#refresh').classList.toggle('is-busy', Boolean(progress?.active));
  if (!progress || progress.phase === 'idle') {
    panel.classList.add('hidden');
    return;
  }
  panel.classList.remove('hidden', 'active');
  if (progress.active) panel.classList.add('active');
  $('#progressCounts').textContent = `${progress.active ? 'Проверяю почту… ' : ''}Новых писем: ${progress.newMailTotal || 0} · Только заголовки: ${progress.headerOnly || 0} · Полный текст: ${progress.fullText || 0}`;
}

function escapeText(value) {
  return String(value || '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
}

const eventKinds = { deadline: 'Дедлайн', appointment: 'Запись', meeting: 'Встреча', reminder: 'Напоминание' };

function isoDate(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function capitalize(text) {
  return text ? text[0].toLocaleUpperCase('ru-RU') + text.slice(1) : text;
}

function renderCalendarEvent(event) {
  const date = new Date(`${event.date}T12:00:00`);
  const row = document.createElement('article');
  row.className = `calendar-event${event.isNew ? ' is-new' : ''}`;
  const dateBlock = document.createElement('div');
  dateBlock.className = 'calendar-event-day';
  const dayNumber = document.createElement('strong');
  dayNumber.textContent = String(date.getDate());
  const weekday = document.createElement('span');
  weekday.textContent = new Intl.DateTimeFormat('ru-RU', { weekday: 'short' }).format(date);
  dateBlock.append(dayNumber, weekday);
  const body = document.createElement('div');
  body.className = 'calendar-event-body';
  const title = document.createElement('p');
  title.className = 'calendar-event-title';
  title.textContent = event.title;
  const meta = document.createElement('p');
  meta.className = 'calendar-event-meta';
  meta.textContent = [eventKinds[event.kind] || 'Событие', event.mail.senderName].filter(Boolean).join(' · ');
  body.append(title, meta);
  const links = document.createElement('div');
  links.className = 'calendar-event-links';
  if (event.mail.viewUrl) {
    const link = document.createElement('a');
    link.href = event.mail.viewUrl;
    link.target = '_blank';
    link.rel = 'noreferrer';
    link.textContent = 'Письмо';
    links.append(link);
  }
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
  const removeButton = document.createElement('button');
  removeButton.className = 'calendar-event-remove';
  removeButton.type = 'button';
  removeButton.setAttribute('aria-label', 'Переместить письмо в архив');
  removeButton.title = 'Переместить письмо в архив';
  removeButton.textContent = '×';
  removeButton.addEventListener('click', async () => {
    removeButton.disabled = true;
    try {
      const result = await api(`/api/messages/${encodeURIComponent(event.mail.id)}/hide`, { method: 'POST' });
      allMessages = result.messages || allMessages.filter(item => item.id !== event.mail.id);
      hiddenMessages = result.hiddenMessages || [...hiddenMessages, event.mail];
      render();
      setMessage('Письмо перемещено в архив. При восстановлении события вернутся в календарь.', 'success');
    } catch (error) {
      removeButton.disabled = false;
      setMessage(error.message, 'error');
    }
  });
  row.append(dateBlock, body, removeButton);
  return row;
}

function renderCalendar() {
  updateCurrentDateTime();
  const eventsByDate = new Map();
  for (const mail of allMessages) {
    for (const event of mail.events || []) {
      if (!eventsByDate.has(event.date)) eventsByDate.set(event.date, []);
      eventsByDate.get(event.date).push({ ...event, mail, isNew: newMessageIds.has(mail.id) });
    }
  }
  const monthStart = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth(), 1);
  const year = monthStart.getFullYear();
  const month = monthStart.getMonth();
  const todayDate = isoDate(new Date());
  if (selectedCalendarDate && !selectedCalendarDate.startsWith(`${year}-${String(month + 1).padStart(2, '0')}-`)) selectedCalendarDate = '';

  $('#calendar-title').textContent = capitalize(new Intl.DateTimeFormat('ru-RU', { month: 'long', year: 'numeric' }).format(monthStart));
  const days = $('#calendar-days');
  days.replaceChildren();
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
    const hasNewEvents = events.some(event => event.isNew);
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `calendar-day${events.length ? ' has-events' : ''}${hasNewEvents ? ' new-events' : ''}${date === todayDate ? ' today' : ''}${date === selectedCalendarDate ? ' selected' : ''}`;
    button.textContent = String(day);
    button.setAttribute('aria-label', `${day}${date === todayDate ? ', сегодня' : ''}${events.length ? `, событий: ${events.map(event => event.title).join(', ')}` : ''}`);
    button.setAttribute('aria-pressed', String(date === selectedCalendarDate));
    button.title = events.map(event => `${eventKinds[event.kind] || 'Событие'}: ${event.title}`).join('\n');
    button.addEventListener('click', () => {
      selectedCalendarDate = selectedCalendarDate === date ? '' : date;
      renderCalendar();
    });
    cell.append(button);
    if (hasNewEvents) {
      const marker = document.createElement('span');
      marker.className = 'calendar-dot';
      cell.append(marker);
    }
    days.append(cell);
  }

  const detail = $('#calendar-events');
  detail.replaceChildren();
  const head = document.createElement('div');
  head.className = 'calendar-events-head';
  const heading = document.createElement('h3');
  head.append(heading);
  detail.append(head);
  let list;
  if (selectedCalendarDate) {
    heading.textContent = capitalize(new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', weekday: 'long' }).format(new Date(`${selectedCalendarDate}T12:00:00`)));
    const showAll = document.createElement('button');
    showAll.type = 'button';
    showAll.className = 'link-button';
    showAll.textContent = 'Все ближайшие';
    showAll.addEventListener('click', () => { selectedCalendarDate = ''; renderCalendar(); });
    head.append(showAll);
    list = eventsByDate.get(selectedCalendarDate) || [];
  } else {
    heading.textContent = 'Ближайшие события';
    list = [...eventsByDate.entries()]
      .filter(([date]) => date >= todayDate)
      .sort(([a], [b]) => a.localeCompare(b))
      .flatMap(([, events]) => events)
      .slice(0, 8);
  }
  if (!list.length) {
    const empty = document.createElement('p');
    empty.className = 'calendar-events-empty';
    empty.textContent = selectedCalendarDate ? 'В этот день событий нет.' : 'Ближайших событий из писем нет.';
    detail.append(empty);
    return;
  }
  for (const event of list) detail.append(renderCalendarEvent(event));
}

async function api(url, options) {
  let response;
  try {
    response = await fetch(url, { signal: AbortSignal.timeout(5_000), ...options });
  } catch (error) {
    if (error.name === 'TimeoutError' || error.name === 'AbortError') throw new Error('Локальный сервер долго отвечает. Подождите и повторите попытку.');
    if (error instanceof TypeError) throw new Error('Нет связи с локальным сервером. Повторяю подключение…');
    throw error;
  }
  const data = await response.json();
  if (!response.ok) {
    const error = data.error || `Ошибка ${response.status}`;
    if (/quota exceeded|rate limit|user rate limit/i.test(error)) throw new Error('Google временно ограничил запросы. Подождите около минуты и нажмите «Обновить» ещё раз.');
    throw new Error(error);
  }
  return data;
}

async function updateStatus() {
  const status = await api('/api/status');
  const gmailState = status.connected ? 'Gmail подключён' : status.configured ? 'Gmail не подключён' : 'Gmail не настроен';
  const modelState = status.modelReady ? 'Локальная модель готова' : status.available ? 'Модель не загружена' : 'Ollama не запущена';
  $('#status').title = `${gmailState}. Открыть Google Cloud: OAuth-клиент и доступы`;
  if (status.googleCloudUrl) $('#status').href = status.googleCloudUrl;
  $('#gmail-indicator').classList.toggle('is-ready', status.connected);
  $('#gmail-indicator').classList.toggle('is-offline', !status.connected);
  $('#model-status').title = `${modelState}. Открыть ${status.modelName || 'модель'} в Ollama`;
  if (status.modelName) $('#model-status').href = `https://ollama.com/library/${encodeURIComponent(status.modelName).replace('%3A', ':')}`;
  $('#model-indicator').classList.toggle('is-ready', status.modelReady);
  $('#model-indicator').classList.toggle('is-offline', !status.modelReady);
  showCurrentEmail(status.connected ? status.emailAddress : '');
  $('#setup').classList.toggle('hidden', status.configured);
  $('#connect').classList.toggle('hidden', !status.configured || status.connected);
  $('#reauthorize').classList.toggle('hidden', !status.connected || status.canModifyGmail);
  $('#disconnect').classList.toggle('hidden', !status.connected);
  const canModifyGmail = Boolean(status.canModifyGmail);
  const permissionChanged = gmailModifyEnabled !== canModifyGmail;
  gmailModifyEnabled = canModifyGmail;
  $('#clear-new-cache').disabled = !gmailModifyEnabled;
  $('#clear-new-cache').title = gmailModifyEnabled ? 'Вернуть архивные письма в категории и пометить сохранённые непрочитанными' : 'Нажмите «Обновить доступ Gmail», чтобы разрешить смену статуса писем';
  if (permissionChanged && (allMessages.length || hiddenMessages.length)) render();
  $('#refresh').disabled = !status.connected || !status.modelReady;
  if (!status.configured) setMessage('Скопируйте Client ID и Client secret из Google Cloud и сохраните их здесь.');
  else if (!status.connected) setMessage('Подключите почту через Google, чтобы загружать письма.');
  else if (!status.available) setMessage('Откройте приложение Ollama, чтобы анализировать письма локально.');
  else if (!status.modelReady) setMessage(`Выполните в Terminal: ollama run ${status.modelName}`);
}

function getMailById(id) {
  return allMessages.find(item => item.id === id) || hiddenMessages.find(item => item.id === id);
}

function clearReadTimer(id) {
  const timer = pendingReadTimers.get(id);
  if (timer) clearTimeout(timer);
  pendingReadTimers.delete(id);
}

function updateReadStateLocally(id, isRead) {
  allMessages = allMessages.map(item => item.id === id ? { ...item, isRead } : item);
  hiddenMessages = hiddenMessages.map(item => item.id === id ? { ...item, isRead } : item);
  if (isRead) {
    newMessageIds.delete(id);
    suppressAutoReadUntilExit.delete(id);
  } else {
    newMessageIds.add(id);
    suppressAutoReadUntilExit.add(id);
  }
  clearReadTimer(id);
  for (const card of document.querySelectorAll('.card[data-message-id]')) {
    if (card.dataset.messageId !== id) continue;
    card.classList.toggle('unread-mail', !isRead);
  }
  updateListSummary();
  renderCalendar();
}

async function syncReadStatusWithGmail(id, isRead) {
  if (!gmailModifyEnabled || readStatusInFlight.has(id)) return false;
  readStatusInFlight.add(id);
  try {
    const request = readStatusQueue.then(() => api(`/api/messages/${encodeURIComponent(id)}/read-status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isRead })
      }));
    readStatusQueue = request.then(() => undefined, () => undefined);
    const result = await request;
    updateReadStateLocally(id, result.isRead);
    return true;
  } catch (error) {
    setMessage(error.message, 'error');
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
  if (!item || item.isRead || mailRefreshActive || suppressAutoReadUntilExit.has(id) || readStatusInFlight.has(id) || pendingReadTimers.has(id)) return;
  const timer = setTimeout(() => {
    pendingReadTimers.delete(id);
    if (!card.isConnected || document.visibilityState !== 'visible' || mailRefreshActive || !isCardVisibleInViewport(card) || getMailById(id)?.isRead) return;
    void syncReadStatusWithGmail(id, true);
  }, 1_000);
  pendingReadTimers.set(id, timer);
}

function observeUnreadCards() {
  readVisibilityObserver?.disconnect();
  for (const id of pendingReadTimers.keys()) clearReadTimer(id);
  if (!gmailModifyEnabled || mailRefreshActive || typeof IntersectionObserver === 'undefined') return;
  readVisibilityObserver = new IntersectionObserver(entries => {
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
    readVisibilityObserver.observe(card);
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

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    readVisibilityObserver?.disconnect();
    for (const id of pendingReadTimers.keys()) clearReadTimer(id);
  } else observeUnreadCards();
});

function renderMailCard(item, archived = false) {
  const card = document.createElement('article');
  card.dataset.messageId = item.id;
  const isRead = item.isRead === true;
  card.className = `card${archived ? ' archived-mail' : ''}${!isRead ? ' unread-mail' : ''}`;
  const actionLabel = archived ? 'Вернуть в список' : 'В архив';
  const archiveIcon = archived
    ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16l1 4H3l1-4Z"/><path d="M5 9v10h14V9"/><path d="m9 14 3 3 3-3"/><path d="M12 12v5"/></svg>'
    : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16l1 4H3l1-4Z"/><path d="M5 9v10h14V9"/><path d="M9 13h6"/></svg>';
  const category = categoryOf(item);
  const viewUrl = escapeText(item.viewUrl || '#');
  card.dataset.category = category;
  card.innerHTML = `<div class="mail-title-row"><h2 class="mail-headline"><span class="unread-dot" aria-hidden="true"></span><a class="mail-headline-link" href="${viewUrl}" target="_blank" rel="noreferrer" title="Открыть в Gmail">${escapeText(item.headline || item.subject || 'Важное письмо')}</a></h2>
    <div class="mail-title-actions"><button type="button" class="mail-action" aria-label="${actionLabel}" title="${actionLabel}">${archiveIcon}</button></div></div>
    <p class="mail-meta"><span class="category-badge">${categoryIcon(category)}${escapeText(categoryLabels[category])}</span><span class="mail-sender">${escapeText(item.senderName || '')}</span><time datetime="${escapeText(item.date)}" title="${escapeText(formatDate(item.date))}">${escapeText(formatRelativeDate(item.date))}</time></p>
    <div class="ai-summary">${escapeText(item.summary || '')}</div>`;
  card.querySelector('.mail-action').addEventListener('click', async event => {
    event.currentTarget.disabled = true;
    try {
      const action = archived ? 'restore' : 'hide';
      const result = await api(`/api/messages/${encodeURIComponent(item.id)}/${action}`, { method: 'POST' });
      allMessages = result.messages || (archived ? [...allMessages, item] : allMessages.filter(mail => mail.id !== item.id));
      hiddenMessages = result.hiddenMessages || (archived ? hiddenMessages.filter(mail => mail.id !== item.id) : [...hiddenMessages, item]);
      render();
    } catch (error) {
      setMessage(error.message, 'error');
      event.currentTarget.disabled = false;
    }
  });
  return card;
}

function visibleMessages() {
  if (activeCategory === 'archive') return hiddenMessages;
  return activeCategory === 'all' ? allMessages : allMessages.filter(item => categoryOf(item) === activeCategory);
}

function updateListSummary() {
  const summary = $('#list-summary');
  if (!summary) return;
  const visible = visibleMessages();
  const unread = visible.filter(item => item.isRead !== true).length;
  summary.textContent = activeCategory === 'archive'
    ? 'Важные письма хранятся 7 дней'
    : `${visible.length} ${plural(visible.length, 'письмо', 'письма', 'писем')}${unread ? ` · ${unread} ${plural(unread, 'новое', 'новых', 'новых')}` : ''}`;
}

function render() {
  const showingArchive = activeCategory === 'archive';
  const visible = visibleMessages();
  const listToolbar = $('#list-toolbar');
  for (const tab of categoryTabs.querySelectorAll('.category-tab')) {
    const category = tab.dataset.category;
    tab.setAttribute('aria-selected', String(category === activeCategory));
    tab.tabIndex = category === activeCategory ? 0 : -1;
    const count = category === 'archive' ? hiddenMessages.length
      : category === 'all' ? allMessages.length
      : allMessages.filter(item => categoryOf(item) === category).length;
    $(`#category-count-${category}`).textContent = String(count);
  }
  renderCalendar();
  cards.replaceChildren();
  listToolbar.replaceChildren();
  if (visible.length) {
    const summary = document.createElement('span');
    summary.className = 'list-summary';
    summary.id = 'list-summary';
    listToolbar.append(summary);
    updateListSummary();
    if (!showingArchive) listToolbar.append(createArchiveReadButton());
  }
  if (!visible.length) {
    const empty = document.createElement('div');
    empty.className = 'empty';
    empty.textContent = showingArchive ? 'В архиве писем пока нет.'
      : activeCategory === 'all' ? 'Важных писем не найдено.' : `В категории «${categoryLabels[activeCategory]}» пока нет важных писем.`;
    cards.append(empty);
  } else {
    for (const item of visible) cards.append(renderMailCard(item, showingArchive));
  }
  observeUnreadCards();
}

function plural(count, one, few, many) {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

function createArchiveReadButton() {
  const button = document.createElement('button');
  button.className = 'bulk-archive-button';
  button.type = 'button';
  button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16l1 4H3l1-4Z"/><path d="M5 9v10h14V9"/><path d="M9 13h6"/></svg><span>Архивировать прочитанные</span>';
  button.addEventListener('click', archiveReadMessages);
  return button;
}

async function archiveReadMessages() {
  const buttons = [...document.querySelectorAll('.bulk-archive-button')];
  buttons.forEach(button => { button.disabled = true; });
  try {
    const result = await api('/api/messages/archive-read', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ category: activeCategory })
    });
    const previousReadStatus = new Map([...allMessages, ...hiddenMessages].map(item => [item.id, item.isRead]));
    allMessages = (result.messages || allMessages).map(item => ({ ...item, isRead: typeof item.isRead === 'boolean' ? item.isRead : previousReadStatus.get(item.id) }));
    hiddenMessages = (result.hiddenMessages || hiddenMessages).map(item => ({ ...item, isRead: typeof item.isRead === 'boolean' ? item.isRead : previousReadStatus.get(item.id) }));
    if (result.newMessageIds) newMessageIds = new Set(result.newMessageIds);
    render();
    setMessage(result.archivedCount
      ? `В архив Mail Radar перемещено прочитанных писем: ${result.archivedCount}.`
      : 'Прочитанных писем в этой категории нет.', 'success');
  } catch (error) {
    setMessage(error.message, 'error');
  } finally {
    buttons.forEach(button => { button.disabled = false; });
  }
}

async function refresh() {
  $('#refresh').disabled = true;
  try {
    await api('/api/refresh', { method: 'POST' });
    let progress;
    do {
      progress = await api('/api/progress');
      renderProgress(progress);
      if (progress.phase === 'error') throw new Error(progress.error || progress.status || 'Не удалось обновить почту.');
      if (progress.active) await new Promise(resolve => setTimeout(resolve, 750));
    } while (progress.active);
    const data = await api('/api/messages');
    allMessages = data.messages;
    hiddenMessages = data.hiddenMessages || [];
    newMessageIds = new Set(data.newMessageIds || []);
    showLastUpdated(data.lastRefreshAt || new Date().toISOString());
    render();
    if (message.classList.contains('loading')) setMessage('');
  } catch (error) {
    setMessage(error.message, 'error');
  } finally {
    $('#refresh').disabled = false;
  }
}

$('#refresh').addEventListener('click', refresh);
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
$('#restart-server').addEventListener('click', async () => {
  const button = $('#restart-server');
  button.disabled = true;
  try {
    await api('/api/restart', { method: 'POST' });
    setMessage('Загружаются сообщения…', 'loading');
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
    button.disabled = false;
  }
});
$('#clear-new-cache').addEventListener('click', async () => {
  if (!window.confirm('Очистить кэш и вернуть письма из архива в категории? Все сохранённые письма будут помечены непрочитанными в Gmail и в Mail Radar.')) return;
  const visibleIdsBeforeReset = getVisibleMailIds();
  const button = $('#clear-new-cache');
  button.disabled = true;
  try {
    const result = await api('/api/new-marks/mark-all', { method: 'POST' });
    const data = await api('/api/messages');
    newMessageIds = new Set(result.newMessageIds || data.newMessageIds || []);
    const resetUnreadIds = new Set(result.newMessageIds || []);
    allMessages = data.messages.map(item => resetUnreadIds.has(item.id) ? { ...item, isRead: false } : item);
    hiddenMessages = (data.hiddenMessages || []).map(item => resetUnreadIds.has(item.id) ? { ...item, isRead: false } : item);
    suppressAutoReadUntilExit.clear();
    for (const id of visibleIdsBeforeReset) if (resetUnreadIds.has(id)) suppressAutoReadUntilExit.add(id);
    render();
    setMessage(result.restored ? `Из архива возвращено писем: ${result.restored}. Все ${result.marked} сохранённых писем помечены непрочитанными.` : result.marked ? `Все ${result.marked} сохранённых писем помечены непрочитанными.` : 'Сохранённых писем для отметки нет.', 'success');
  } catch (error) {
    setMessage(error.message, 'error');
  } finally {
    button.disabled = false;
  }
});
refreshFrequencyOptions.addEventListener('click', async event => {
  const option = event.target.closest('[data-interval-hours]');
  if (!option) return;
  const intervalHours = Number(option.dataset.intervalHours);
  if (intervalHours === refreshIntervalHours) return;
  const options = [...refreshFrequencyOptions.querySelectorAll('[data-interval-hours]')];
  options.forEach(item => { item.disabled = true; });
  try {
    const settings = await api('/api/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ intervalHours })
    });
    renderRefreshSettings(settings.intervalHours);
  } catch (error) {
    setMessage(error.message, 'error');
  } finally {
    options.forEach(item => { item.disabled = false; });
  }
});
categoryTabs.addEventListener('click', event => {
  const tab = event.target.closest('.category-tab');
  if (!tab) return;
  activeCategory = tab.dataset.category;
  render();
});
categoryTabs.addEventListener('keydown', event => {
  const tab = event.target.closest('.category-tab');
  if (!tab) return;
  const tabs = [...categoryTabs.querySelectorAll('.category-tab')];
  const index = tabs.indexOf(tab);
  let nextIndex = index;
  if (event.key === 'ArrowRight') nextIndex = (index + 1) % tabs.length;
  else if (event.key === 'ArrowLeft') nextIndex = (index - 1 + tabs.length) % tabs.length;
  else if (event.key === 'Home') nextIndex = 0;
  else if (event.key === 'End') nextIndex = tabs.length - 1;
  else return;
  event.preventDefault();
  activeCategory = tabs[nextIndex].dataset.category;
  render();
  tabs[nextIndex].focus();
});
$('#calendar-prev').addEventListener('click', () => { calendarMonth.setMonth(calendarMonth.getMonth() - 1); renderCalendar(); });
$('#calendar-next').addEventListener('click', () => { calendarMonth.setMonth(calendarMonth.getMonth() + 1); renderCalendar(); });
$('#calendar-today').addEventListener('click', () => {
  calendarMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  selectedCalendarDate = '';
  renderCalendar();
});
$('#setup').addEventListener('submit', async event => {
  event.preventDefault();
  const button = event.currentTarget.querySelector('button[type=submit]');
  button.disabled = true;
  try {
    await api('/api/setup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ clientId: $('#clientId').value, clientSecret: $('#clientSecret').value }) });
    $('#clientSecret').value = '';
    setMessage('Настройки сохранены локально. Теперь подключите Gmail через Google.', 'success');
    await updateStatus();
  } catch (error) {
    setMessage(error.message, 'error');
  } finally {
    button.disabled = false;
  }
});
$('#disconnect').addEventListener('click', async () => {
  await api('/api/disconnect', { method: 'POST' });
  allMessages = [];
  newMessageIds = new Set();
  cards.replaceChildren();
  await updateStatus();
  setMessage('Локальное подключение Gmail удалено.');
});
renderCalendar();
scheduleClock();

async function loadSavedMessages() {
  try {
    const data = await api('/api/messages');
    allMessages = data.messages;
    hiddenMessages = data.hiddenMessages || [];
    newMessageIds = new Set(data.newMessageIds || []);
    showLastUpdated(data.lastRefreshAt);
    render();
    clearConnectionNotice();
  } catch (error) {
    setMessage(error.message, 'error');
  }
}

async function initializePage() {
  try {
    await updateStatus();
  } catch (error) {
    $('#status').textContent = 'Нет связи с локальным приложением';
    $('#refresh').disabled = true;
    setMessage(location.protocol === 'file:'
      ? 'Откройте страницу через http://localhost:8765, а не как файл.'
      : `Не удалось подключиться к серверу. Проверьте http://localhost:8765 и повторите загрузку. (${error.message})`, 'error');
    return;
  }
  await loadSavedMessages();
  if (!$('#refresh').disabled) await refresh();
}

initializePage();
setInterval(loadSavedMessages, 60_000);
loadRefreshSettings().catch(error => setMessage(error.message, 'error'));

async function loadProgress() {
  try {
    const progress = await api('/api/progress');
    renderProgress(progress);
    const error = progress.phase === 'error' ? progress.error || progress.status : '';
    if (error && message.textContent !== error) setMessage(error, 'error');
    clearConnectionNotice();
  }
  catch { }
}

loadProgress();
setInterval(loadProgress, 1_500);
