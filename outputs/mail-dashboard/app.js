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
let archiveOpen = false;
let activeCategory = 'all';
let calendarMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
let selectedCalendarDate = '';

const messageCategories = ['security', 'appointments', 'finance', 'other'];
const categoryLabels = { all: 'Все', security: 'Безопасность', appointments: 'События', finance: 'Финансы', other: 'Остальное' };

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

function showLastUpdated(value) {
  if ((!message.textContent || message.classList.contains('success')) && value) {
    setMessage(`Обновлено ${formatDate(value)}.`, 'success');
  }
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
  $('#header-refresh-indicator').classList.toggle('is-active', Boolean(progress?.active));
  if (!progress || progress.phase === 'idle') {
    panel.classList.add('hidden');
    return;
  }
  panel.classList.remove('hidden', 'active');
  if (progress.active) panel.classList.add('active');
  $('#progressCounts').textContent = `Новых писем: ${progress.newMailTotal || 0} · Только заголовки: ${progress.headerOnly || 0} · Полный текст: ${progress.fullText || 0}`;
}

function escapeText(value) {
  return String(value || '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
}

function renderCalendar() {
  const eventsByDate = new Map();
  for (const mail of allMessages) {
    for (const event of mail.events || []) {
      if (!eventsByDate.has(event.date)) eventsByDate.set(event.date, []);
      eventsByDate.get(event.date).push({ ...event, mail, isNew: newMessageIds.has(mail.id) });
    }
  }
  const firstMonth = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth(), 1);
  const nextMonth = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + 1, 1);
  const afterSecondMonth = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + 2, 1);
  const selectedTime = selectedCalendarDate ? new Date(`${selectedCalendarDate}T00:00:00`).getTime() : 0;
  if (selectedTime && (selectedTime < firstMonth.getTime() || selectedTime >= afterSecondMonth.getTime())) selectedCalendarDate = '';

  function renderMonth(monthStart, title, days) {
    const monthLabel = new Intl.DateTimeFormat('ru-RU', { month: 'long', year: 'numeric' }).format(monthStart);
    title.textContent = monthLabel[0].toLocaleUpperCase('ru-RU') + monthLabel.slice(1);
    days.replaceChildren();
    const year = monthStart.getFullYear();
    const month = monthStart.getMonth();
    const offset = (new Date(year, month, 1).getDay() + 6) % 7;
    const count = new Date(year, month + 1, 0).getDate();
    const total = Math.ceil((offset + count) / 7) * 7;
    for (let index = 0; index < total; index++) {
      const day = index - offset + 1;
      const cell = document.createElement('div');
      cell.className = 'calendar-cell';
      if (day < 1 || day > count) {
        cell.classList.add('outside');
        days.append(cell);
        continue;
      }
      const date = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const events = eventsByDate.get(date) || [];
      const hasEvents = events.length > 0;
      const hasNewEvents = events.some(event => event.isNew);
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `calendar-day${hasEvents ? ' has-events' : ''}${hasNewEvents ? ' new-events' : ''}${date === selectedCalendarDate ? ' selected' : ''}`;
      button.textContent = String(day);
      button.setAttribute('aria-label', events.length ? `${day}, событий: ${events.map(event => event.title).join(', ')}` : String(day));
      const eventKinds = { deadline: 'Дедлайн', appointment: 'Запись', meeting: 'Встреча', reminder: 'Напоминание' };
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
  }

  renderMonth(firstMonth, $('#calendar-title'), $('#calendar-days'));
  renderMonth(nextMonth, $('#next-calendar-title'), $('#next-calendar-days'));
  const detail = $('#calendar-events');
  detail.replaceChildren();
  const selectedEvents = eventsByDate.get(selectedCalendarDate) || [];
  if (!selectedCalendarDate || !selectedEvents.length) {
    detail.textContent = 'Выберите дату. Новые события отмечены точкой.';
    return;
  }
  const heading = document.createElement('strong');
  heading.className = 'calendar-event-date';
  heading.textContent = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'long' }).format(new Date(`${selectedCalendarDate}T12:00:00`));
  detail.append(heading);
  for (const event of selectedEvents) {
    const row = document.createElement('div');
    row.className = 'calendar-event';
    const eventSummary = document.createElement('div');
    eventSummary.className = 'calendar-event-summary';
    const description = document.createElement('span');
    description.textContent = event.mail.senderName ? `${event.title} · ${event.mail.senderName}` : event.title;
    eventSummary.append(description);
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
        archiveOpen = true;
        render();
        setMessage('Письмо перемещено в архив. При восстановлении события вернутся в календарь.', 'success');
      } catch (error) {
        removeButton.disabled = false;
        setMessage(error.message, 'error');
      }
    });
    eventSummary.append(removeButton);
    row.append(eventSummary);
    if (event.mail.viewUrl) {
      const link = document.createElement('a');
      link.href = event.mail.viewUrl;
      link.target = '_blank';
      link.rel = 'noreferrer';
      link.textContent = 'Открыть письмо';
      row.append(link);
    }
    if (event.location) {
      const mapLink = document.createElement('a');
      mapLink.className = 'calendar-event-location';
      mapLink.href = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(event.location)}`;
      mapLink.target = '_blank';
      mapLink.rel = 'noreferrer';
      mapLink.textContent = `Открыть на карте · ${event.location}`;
      row.append(mapLink);
    }
    detail.append(row);
  }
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
  $('#status').setAttribute('aria-label', gmailState);
  $('#status').title = gmailState;
  $('#gmail-indicator').classList.toggle('is-ready', status.connected);
  $('#gmail-indicator').classList.toggle('is-offline', !status.connected);
  $('#model-status').setAttribute('aria-label', modelState);
  $('#model-status').title = modelState;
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

  const readIcon = isRead
    ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 10V6h18v4"/><path d="m3 10 5 6m13-6-5 6"/><path d="m3 10 9 5 9-5"/></svg>'
    : '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg>';
  const readLabel = isRead ? 'Отметить непрочитанным' : 'Отметить прочитанным';
  for (const card of document.querySelectorAll('.card[data-message-id]')) {
    if (card.dataset.messageId !== id) continue;
    const isNew = newMessageIds.has(id);
    card.classList.toggle('new-mail', isNew);
    const heading = card.querySelector('.mail-heading');
    let badge = heading?.querySelector('.new-mail-badge');
    if (isNew && heading && !badge) {
      badge = document.createElement('span');
      badge.className = 'new-mail-badge';
      badge.textContent = 'Новое';
      heading.append(badge);
    } else if (!isNew) badge?.remove();
    const button = card.querySelector('.mail-read-action');
    if (!button) continue;
    button.classList.toggle('is-unread', !isRead);
    button.setAttribute('aria-label', readLabel);
    button.title = gmailModifyEnabled ? readLabel : 'Обновите доступ Gmail, чтобы менять статус письма';
    button.disabled = !gmailModifyEnabled;
    button.innerHTML = readIcon;
  }
  renderCalendar();
}

async function syncReadStatusWithGmail(id, isRead, notify = false) {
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
    if (notify) setMessage(result.isRead ? 'Письмо отмечено прочитанным в Gmail.' : 'Письмо отмечено непрочитанным в Gmail.', 'success');
    return true;
  } catch (error) {
    setMessage(error.message, 'error');
    return false;
  } finally {
    readStatusInFlight.delete(id);
  }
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
      const visible = entry.isIntersecting && entry.intersectionRatio >= 0.5;
      if (!visible || document.visibilityState !== 'visible') {
        clearReadTimer(id);
        if (!entry.isIntersecting || entry.intersectionRatio < 0.5) suppressAutoReadUntilExit.delete(id);
        continue;
      }
      if (!item || item.isRead || mailRefreshActive || suppressAutoReadUntilExit.has(id) || readStatusInFlight.has(id) || pendingReadTimers.has(id)) continue;
      const timer = setTimeout(() => {
        pendingReadTimers.delete(id);
        if (!card.isConnected || document.visibilityState !== 'visible' || mailRefreshActive || getMailById(id)?.isRead) return;
        void syncReadStatusWithGmail(id, true);
      }, 2_000);
      pendingReadTimers.set(id, timer);
    }
  }, { threshold: [0, 0.5] });
  document.querySelectorAll('.card[data-message-id]').forEach(card => readVisibilityObserver.observe(card));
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
  const isNew = newMessageIds.has(item.id);
  const isRead = item.isRead === true;
  card.className = `card${archived ? ' archived-mail' : ''}${isNew ? ' new-mail' : ''}`;
  const actionLabel = archived ? 'Вернуть в список' : 'В архив';
  const mailIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6"/><path d="M20 4 11 13"/><path d="M18 13v5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h5"/></svg>';
  const readIcon = isRead
    ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 10V6h18v4"/><path d="m3 10 5 6m13-6-5 6"/><path d="m3 10 9 5 9-5"/></svg>'
    : '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg>';
  const readActionLabel = isRead ? 'Отметить непрочитанным' : 'Отметить прочитанным';
  const archiveIcon = archived
    ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16l1 4H3l1-4Z"/><path d="M5 9v10h14V9"/><path d="m9 14 3 3 3-3"/><path d="M12 12v5"/></svg>'
    : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16l1 4H3l1-4Z"/><path d="M5 9v10h14V9"/><path d="M9 13h6"/></svg>';
  card.innerHTML = `<div class="mail-title-row"><div class="mail-heading"><h2 class="mail-headline">${escapeText(item.headline || item.subject || 'Важное письмо')}</h2>${isNew ? '<span class="new-mail-badge">Новое</span>' : ''}</div>
    <div class="mail-title-actions"><button type="button" class="mail-read-action${isRead ? '' : ' is-unread'}" aria-label="${readActionLabel}" title="${gmailModifyEnabled ? readActionLabel : 'Обновите доступ Gmail, чтобы менять статус письма'}"${gmailModifyEnabled ? '' : ' disabled'}>${readIcon}</button><a href="${escapeText(item.viewUrl || '#')}" target="_blank" rel="noreferrer" aria-label="Открыть в Gmail" title="Открыть в Gmail">${mailIcon}</a><button type="button" class="mail-action" aria-label="${actionLabel}" title="${actionLabel}">${archiveIcon}</button></div></div>
    <p class="mail-meta">${escapeText(item.senderName || '')} · ${escapeText(formatDate(item.date))}</p>
    <div class="ai-summary">${escapeText(item.summary || '')}</div>`;
  card.querySelector('.mail-read-action').addEventListener('click', async event => {
    const button = event.currentTarget;
    button.disabled = true;
    const currentIsRead = getMailById(item.id)?.isRead === true;
    await syncReadStatusWithGmail(item.id, !currentIsRead, true);
    if (button.isConnected) button.disabled = !gmailModifyEnabled;
  });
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

function render() {
  const visible = activeCategory === 'all' ? allMessages : allMessages.filter(item => categoryOf(item) === activeCategory);
  const archived = hiddenMessages;
  const archive = $('#archive-cards');
  const archiveReadTop = $('#archive-read-top');
  const archiveReadBottom = $('#archive-read-bottom');
  $('#archive-count').textContent = String(hiddenMessages.length);
  for (const tab of categoryTabs.querySelectorAll('.category-tab')) {
    const category = tab.dataset.category;
    tab.setAttribute('aria-selected', String(category === activeCategory));
    tab.tabIndex = category === activeCategory ? 0 : -1;
    const count = category === 'all'
      ? allMessages.length
      : allMessages.filter(item => categoryOf(item) === category).length;
    $(`#category-count-${category}`).textContent = String(count);
  }
  $('#archive-toggle').setAttribute('aria-expanded', String(archiveOpen));
  $('#archive-panel').classList.toggle('hidden', !archiveOpen);
  renderCalendar();
  cards.replaceChildren();
  archiveReadTop.replaceChildren();
  archiveReadBottom.replaceChildren();
  archive.replaceChildren();
  if (visible.length) {
    archiveReadTop.append(createArchiveReadButton());
    archiveReadBottom.append(createArchiveReadButton());
  }
  if (!visible.length) {
    const empty = document.createElement('div');
    empty.className = 'empty';
    empty.textContent = activeCategory === 'all' ? 'Важных писем не найдено.' : `В категории «${categoryLabels[activeCategory]}» пока нет важных писем.`;
    cards.append(empty);
  } else {
    for (const item of visible) cards.append(renderMailCard(item));
  }
  if (!archived.length) {
    const empty = document.createElement('div');
    empty.className = 'empty';
    empty.textContent = 'В архиве писем пока нет.';
    archive.append(empty);
  } else {
    for (const item of archived) archive.append(renderMailCard(item, true));
  }
  observeUnreadCards();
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
    allMessages = result.messages || allMessages;
    hiddenMessages = result.hiddenMessages || hiddenMessages;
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
    showLastUpdated(data.lastRefreshAt);
    render();
    setMessage(`Обновлено ${formatDate(data.lastRefreshAt || new Date())}.`, 'success');
  } catch (error) {
    setMessage(error.message, 'error');
  } finally {
    $('#refresh').disabled = false;
  }
}

$('#refresh').addEventListener('click', refresh);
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
$('#archive-toggle').addEventListener('click', () => {
  archiveOpen = !archiveOpen;
  render();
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
updateStatus().catch(error => {
  $('#status').textContent = 'Нет связи с локальным приложением';
  $('#refresh').disabled = true;
  setMessage(location.protocol === 'file:'
    ? 'Откройте страницу через http://localhost:8765, а не как файл.'
    : `Не удалось подключиться к серверу. Проверьте http://localhost:8765 и повторите загрузку. (${error.message})`, 'error');
});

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

loadSavedMessages();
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
