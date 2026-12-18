const $ = selector => document.querySelector(selector);
const startInput = $('#start');
const endInput = $('#end');
const cards = $('#cards');
const message = $('#message');
let allMessages = [];
let autoTimer;
let autoRefreshAt = 0;
let calendarMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
let selectedCalendarDate = '';
const maxTimerDelay = 2_147_000_000;
const intervalUnits = { minutes: 60_000, hours: 3_600_000, days: 86_400_000, weeks: 604_800_000 };

function dateInputValue(date) {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 10);
}

function initializeDates() {
  const now = new Date();
  const weekAgo = new Date(now);
  weekAgo.setDate(weekAgo.getDate() - 6);
  startInput.value = dateInputValue(weekAgo);
  endInput.value = dateInputValue(now);
}

function localDayStart(value) {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, month - 1, day).getTime();
}

function localDayEndExclusive(value) {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, month - 1, day + 1).getTime();
}

function formatDate(value) {
  return new Intl.DateTimeFormat('ru-RU', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
}

function escapeText(value) {
  return String(value || '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
}

function renderCalendar() {
  const monthLabel = new Intl.DateTimeFormat('ru-RU', { month: 'long', year: 'numeric' }).format(calendarMonth);
  $('#calendar-title').textContent = monthLabel[0].toLocaleUpperCase('ru-RU') + monthLabel.slice(1);
  const eventsByDate = new Map();
  for (const mail of allMessages) {
    for (const event of mail.events || []) {
      if (!eventsByDate.has(event.date)) eventsByDate.set(event.date, []);
      eventsByDate.get(event.date).push({ ...event, mail });
    }
  }
  const days = $('#calendar-days');
  days.replaceChildren();
  const year = calendarMonth.getFullYear();
  const month = calendarMonth.getMonth();
  const first = new Date(year, month, 1);
  const offset = (first.getDay() + 6) % 7;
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
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `calendar-day${events.length ? ' has-events' : ''}${date === selectedCalendarDate ? ' selected' : ''}`;
    button.textContent = String(day);
    button.setAttribute('aria-label', events.length ? `${day}, событий: ${events.map(event => event.title).join(', ')}` : String(day));
    button.title = events.map(event => event.title).join('\n');
    button.addEventListener('click', () => {
      selectedCalendarDate = selectedCalendarDate === date ? '' : date;
      renderCalendar();
    });
    cell.append(button);
    if (events.length) {
      const marker = document.createElement('span');
      marker.className = 'calendar-dot';
      cell.append(marker);
    }
    days.append(cell);
  }
  const detail = $('#calendar-events');
  detail.replaceChildren();
  const selectedEvents = eventsByDate.get(selectedCalendarDate) || [];
  if (!selectedCalendarDate || !selectedEvents.length) {
    detail.textContent = 'Красным отмечены даты встреч, напоминаний и сроков из писем.';
    return;
  }
  const heading = document.createElement('strong');
  heading.className = 'calendar-event-date';
  heading.textContent = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'long' }).format(new Date(`${selectedCalendarDate}T12:00:00`));
  detail.append(heading);
  for (const event of selectedEvents) {
    const row = document.createElement('div');
    row.className = 'calendar-event';
    const description = document.createElement('span');
    description.textContent = `${event.title} · ${event.mail.senderName} <${event.mail.senderEmail}>`;
    row.append(description);
    if (event.mail.viewUrl) {
      const link = document.createElement('a');
      link.href = event.mail.viewUrl;
      link.target = '_blank';
      link.rel = 'noreferrer';
      link.textContent = 'Открыть письмо';
      row.append(link);
    }
    detail.append(row);
  }
}

async function api(url, options) {
  const timeoutMs = url.startsWith('/api/messages?') ? 300_000 : 5_000;
  const response = await fetch(url, { signal: AbortSignal.timeout(timeoutMs), ...options });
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
  const gmailState = status.connected ? 'Gmail подключён' : status.configured ? 'Нужно подключить Gmail' : 'Нужна настройка Google OAuth';
  const modelState = status.modelReady ? 'локальная модель готова' : status.available ? 'модель не загружена' : 'Ollama не запущена';
  $('#status').textContent = `${gmailState} · ${modelState}`;
  $('#setup').classList.toggle('hidden', status.configured);
  $('#connect').classList.toggle('hidden', !status.configured || status.connected);
  $('#disconnect').classList.toggle('hidden', !status.connected);
  $('#refresh').disabled = !status.connected || !status.modelReady;
  if (!status.configured) message.textContent = 'Скопируйте Client ID и Client secret из Google Cloud и сохраните их здесь.';
  else if (!status.connected) message.textContent = 'Подключите почту через Google, чтобы загружать письма.';
  else if (!status.available) message.textContent = 'Откройте приложение Ollama, чтобы анализировать письма локально.';
  else if (!status.modelReady) message.textContent = `Выполните в Terminal: ollama run ${status.modelName}`;
}

function render() {
  const visible = $('#onlyImportant').checked ? allMessages.filter(item => item.important) : allMessages;
  $('#summary').textContent = allMessages.length ? `Писем: ${allMessages.length} · важных: ${allMessages.filter(item => item.important).length}` : '';
  renderCalendar();
  cards.replaceChildren();
  if (!visible.length) {
    const empty = document.createElement('div');
    empty.className = 'empty';
    empty.textContent = allMessages.length ? 'За этот период писем с ярлыком «Важное» нет.' : 'За выбранный период писем не найдено.';
    cards.append(empty);
    return;
  }
  for (const item of visible) {
    const card = document.createElement('article');
    card.className = 'card';
    card.innerHTML = `<div class="row"><div class="from"><strong>${escapeText(item.senderName)}</strong><span class="email">${escapeText(item.senderEmail)}</span></div><time datetime="${escapeText(item.date)}">${escapeText(formatDate(item.date))}</time></div>
      <div class="ai-summary">${escapeText(item.summary)}</div>
      <div class="actions">${item.important ? '<span class="badge">Важное</span>' : ''}<a href="${escapeText(item.viewUrl)}" target="_blank" rel="noreferrer">Открыть в Gmail</a></div>`;
    card.querySelector('.mark')?.addEventListener('click', async event => {
      event.currentTarget.disabled = true;
      try {
        await api(`/api/messages/${encodeURIComponent(item.id)}/important`, { method: 'POST' });
        item.important = true;
        render();
        message.textContent = 'Добавлен ярлык «Важное».';
      } catch (error) {
        message.textContent = error.message;
        event.currentTarget.disabled = false;
      }
    });
    cards.append(card);
  }
}

async function refresh() {
  const start = localDayStart(startInput.value);
  const end = localDayEndExclusive(endInput.value);
  if (!startInput.value || !endInput.value || start >= end) {
    message.textContent = 'Проверьте выбранный период.';
    return;
  }
  $('#refresh').disabled = true;
  message.textContent = 'Читаю письма и готовлю русские саммари локально. Первый анализ может занять несколько минут…';
  try {
    const data = await api(`/api/messages?start=${start}&end=${end}`);
    allMessages = data.messages;
    render();
    message.textContent = data.labelWarning || (data.truncated ? 'Показаны первые 100 переписок; сузьте период для полного списка.' : `Обновлено ${formatDate(new Date())}.`);
  } catch (error) {
    message.textContent = error.message;
  } finally {
    $('#refresh').disabled = false;
  }
}

$('#refresh').addEventListener('click', refresh);
$('#calendar-prev').addEventListener('click', () => { calendarMonth.setMonth(calendarMonth.getMonth() - 1); renderCalendar(); });
$('#calendar-next').addEventListener('click', () => { calendarMonth.setMonth(calendarMonth.getMonth() + 1); renderCalendar(); });
$('#setup').addEventListener('submit', async event => {
  event.preventDefault();
  const button = event.currentTarget.querySelector('button[type=submit]');
  button.disabled = true;
  try {
    await api('/api/setup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ clientId: $('#clientId').value, clientSecret: $('#clientSecret').value }) });
    $('#clientSecret').value = '';
    message.textContent = 'Настройки сохранены локально. Теперь подключите Gmail через Google.';
    await updateStatus();
  } catch (error) {
    message.textContent = error.message;
  } finally {
    button.disabled = false;
  }
});
$('#disconnect').addEventListener('click', async () => {
  await api('/api/disconnect', { method: 'POST' });
  allMessages = [];
  cards.replaceChildren();
  await updateStatus();
  message.textContent = 'Локальное подключение Gmail удалено.';
});
$('#onlyImportant').addEventListener('change', render);
function saveAutoRefreshSettings() {
  try {
    localStorage.setItem('mailAutoRefresh', JSON.stringify({
      enabled: $('#autoRefresh').checked,
      amount: $('#refreshAmount').value,
      unit: $('#refreshUnit').value
    }));
  } catch { }
}

function normalizedRefreshAmount() {
  const field = $('#refreshAmount');
  const amount = Math.min(1000, Math.max(1, Number(field.value) || 1));
  field.value = String(amount);
  return amount;
}

function updateRefreshUnitLabel() {
  const amount = normalizedRefreshAmount();
  const lastTwo = amount % 100;
  const last = amount % 10;
  const form = lastTwo >= 11 && lastTwo <= 14 ? 2 : last === 1 ? 0 : last >= 2 && last <= 4 ? 1 : 2;
  const labels = {
    minutes: ['минута', 'минуты', 'минут'],
    hours: ['час', 'часа', 'часов'],
    days: ['день', 'дня', 'дней'],
    weeks: ['неделя', 'недели', 'недель']
  };
  for (const option of $('#refreshUnit').options) option.textContent = labels[option.value][form];
}

function scheduleAutoRefresh(reset = true) {
  clearTimeout(autoTimer);
  if (!$('#autoRefresh').checked) {
    autoRefreshAt = 0;
    return;
  }
  const amount = normalizedRefreshAmount();
  const interval = amount * intervalUnits[$('#refreshUnit').value];
  if (reset || !autoRefreshAt) autoRefreshAt = Date.now() + interval;
  const remaining = autoRefreshAt - Date.now();
  autoTimer = setTimeout(() => {
    if (Date.now() < autoRefreshAt) {
      scheduleAutoRefresh(false);
      return;
    }
    if ($('#refresh').disabled) {
      autoRefreshAt = Date.now() + 60_000;
      scheduleAutoRefresh(false);
      return;
    }
    autoRefreshAt = 0;
    refresh().finally(() => scheduleAutoRefresh());
  }, Math.min(remaining, maxTimerDelay));
}

function restoreAutoRefreshSettings() {
  try {
    const saved = JSON.parse(localStorage.getItem('mailAutoRefresh') || '{}');
    if (saved.amount) $('#refreshAmount').value = saved.amount;
    if (intervalUnits[saved.unit]) $('#refreshUnit').value = saved.unit;
    $('#autoRefresh').checked = saved.enabled === true;
  } catch { }
  updateRefreshUnitLabel();
  scheduleAutoRefresh();
}

$('#autoRefresh').addEventListener('change', () => {
  saveAutoRefreshSettings();
  scheduleAutoRefresh();
});
$('#refreshAmount').addEventListener('change', () => {
  updateRefreshUnitLabel();
  saveAutoRefreshSettings();
  if ($('#autoRefresh').checked) scheduleAutoRefresh();
});
$('#refreshUnit').addEventListener('change', () => {
  updateRefreshUnitLabel();
  saveAutoRefreshSettings();
  if ($('#autoRefresh').checked) scheduleAutoRefresh();
});

initializeDates();
restoreAutoRefreshSettings();
renderCalendar();
updateStatus().catch(error => {
  $('#status').textContent = 'Нет связи с локальным приложением';
  $('#refresh').disabled = true;
  message.textContent = location.protocol === 'file:'
    ? 'Откройте страницу через http://localhost:8765, а не как файл.'
    : `Не удалось подключиться к серверу. Проверьте http://localhost:8765 и повторите загрузку. (${error.message})`;
});
