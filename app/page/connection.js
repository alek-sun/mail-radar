// First: the page starts in this order.
import './calendar.js';
import { tr, uiLocale } from '../i18n.js';
import { modelChecklist, parseGoogleClient, startState } from '../mail-helpers.js';
import { renderAccounts } from './accounts.js';
import { renderCategorySuggest } from './categories.js';
import { $ } from './language.js';
import { render } from './list.js';
import { renderModelBusy } from './loading.js';
import { messageText, setMessage, showCurrentEmail, showToast } from './notices.js';
import { refresh, serverStopped } from './refresh.js';
import { forgetReplies } from './replies.js';
import { accountKey, reducedMotion, shared, storage } from './state.js';

export async function api(url, options) {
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
export function renderStartBlock() {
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
export function openConnect({ method = '', email = '', step = 0 } = {}) {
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
export async function saveGoogleKey(clientId, clientSecret) {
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
export function returnFocus(button) {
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
export async function checkModel() {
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

export async function updateStatus() {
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
