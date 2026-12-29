// Connecting an account, on the real server: a pretend Gmail (tools/fake-mail-server.mjs) for app passwords, and answers
// of Google written here for the key. Nothing goes to the network.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { toApiId } from './gmail-imap.js';
import { plainLetter, startFakeGmail } from './tools/fake-mail-server.mjs';

const source = path.dirname(fileURLToPath(import.meta.url));
const email = 'anna@example.com';
const password = 'abcdefghijklmnop';
const spaced = 'abcd efgh ijkl mnop'; // as Google shows it
const msgid = index => String(1844674407370955100n + BigInt(index));
const id = index => toApiId(msgid(index));
const hoursAgo = hours => new Date(Math.floor(Date.now() / 1000) * 1000 - hours * 3_600_000);
const card = (index, more = {}) => ({ id: id(index), threadId: id(index), senderName: 'Lena', senderEmail: 'lena@example.com', subject: `Letter ${index}`, date: hoursAgo(index).toISOString(), headline: 'A letter', summary: 'About it.', category: 'other', categoryVersion: 2, events: [], viewUrl: 'https://mail.google.com/', ...more });
const letters = count => Array.from({ length: count }, (_, index) => plainLetter({ msgid: msgid(index + 1), subject: `Letter ${index + 1}`, date: hoursAgo(index + 1) }));
const googleToken = { access_token: 'google-access', refresh_token: 'google-refresh', scope: 'https://www.googleapis.com/auth/gmail.modify https://www.googleapis.com/auth/calendar.events', expiry_date: Date.now() + 3_600_000, obtainedAt: Date.now() };
const exists = file => fs.access(file).then(() => true, () => false);

// Google inside the server's process: GOOGLE_FAKE is a file with { path: [status, answer] }, read again for each request.
const preload = `data:text/javascript,${encodeURIComponent(`import fs from 'node:fs';
globalThis.fetch = async url => {
  const { pathname } = new URL(url);
  const [status, data] = JSON.parse(fs.readFileSync(process.env.GOOGLE_FAKE, 'utf8'))[pathname.replace('/gmail/v1/users/me/', '')] || [404, { error: { message: 'Requested entity was not found.' } }];
  return new Response(JSON.stringify(data), { status });
};`)}`;
const freePort = () => new Promise(resolve => { const probe = net.createServer().listen(0, '127.0.0.1', () => { const { port } = probe.address(); probe.close(() => resolve(port)); }); });

async function install(t, { mail = [], files = {}, google = {}, setting = '', accounts = { [email]: password }, env = {} } = {}) {
  const gmail = await startFakeGmail({ accounts, letters: mail });
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'mail-radar-'));
  for (const name of await fs.readdir(source)) if (/\.(js|html|json|txt)$/.test(name) && !name.endsWith('.test.js')) await fs.copyFile(path.join(source, name), path.join(root, name));
  const data = path.join(root, '.data');
  for (const [name, value] of Object.entries(files)) {
    await fs.mkdir(path.dirname(path.join(data, name)), { recursive: true });
    await fs.writeFile(path.join(data, name), JSON.stringify(value));
  }
  const fake = path.join(root, 'google.json');
  const setGoogle = answers => fs.writeFile(fake, JSON.stringify({ '/token': [200, { ...googleToken, expires_in: 3600 }], profile: [200, { emailAddress: email }], ...answers }));
  await setGoogle(google);
  const port = await freePort();
  const child = spawn(process.execPath, ['--import', preload, path.join(root, 'server.js')], { env: { PATH: process.env.PATH, HOME: root, PORT: String(port), OLLAMA_PORT: '1', MAIL_TEST_SERVER: setting || gmail.setting, GOOGLE_FAKE: fake, GOOGLE_CLIENT_ID: '1-x.apps.googleusercontent.com', GOOGLE_CLIENT_SECRET: 'client-secret', ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  const app = { gmail, data, setGoogle, log: '', base: `http://127.0.0.1:${port}` };
  t.after(async () => {
    const closed = new Promise(resolve => child.once('close', resolve));
    child.kill('SIGKILL');
    await closed;
    gmail.stop();
    await fs.rm(root, { recursive: true, force: true });
  });
  await new Promise((resolve, reject) => {
    for (const stream of [child.stdout, child.stderr]) stream.on('data', chunk => { app.log += chunk; if (app.log.includes('Mail Radar: http')) resolve(); });
    child.once('exit', () => reject(new Error(app.log)));
  });
  app.answers = '';
  app.ask = async (url, options = {}) => {
    const response = await fetch(app.base + url, options);
    const text = await response.text();
    app.answers += text;
    return { code: response.status, ...JSON.parse(text) };
  };
  app.post = (url, body = {}, headers = {}) => app.ask(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
  app.connect = (secret = spaced, address = email, headers) => app.post('/api/connect/app-password', { email: address, password: secret }, headers);
  app.file = (name, account = 'main') => path.join(data, 'accounts', account, name);
  // The way back from Google's sign-in page.
  app.callback = async (query = 'code=1') => {
    const start = await fetch(`${app.base}/auth/start`, { redirect: 'manual' });
    const state = new URL(start.headers.get('location')).searchParams.get('state');
    const response = await fetch(`${app.base}/oauth2callback?state=${state}&${query}`, { redirect: 'manual', headers: { Cookie: `oauth_state=${state}` } });
    return { code: response.status, location: response.headers.get('location'), page: await response.text() };
  };
  return app;
}
const googleAccount = { 'accounts.json': { accounts: [{ id: 'main', email }] }, 'accounts/main/token.json': googleToken };

test('what is not an app password never reaches Google, and each refusal names its cause', async t => {
  const app = await install(t);
  for (const wrong of ['MyRealPassword1!', 'short', `${password}q`, '1234567890123456', '']) {
    const answer = await app.connect(wrong);
    assert.deepEqual([answer.code, answer.field], [400, 'password'], wrong);
  }
  assert.equal((await app.connect(spaced, 'anna')).field, 'email');
  assert.equal((await app.connect(spaced, 'a"b@example.com')).field, 'email');
  assert.equal((await app.connect(spaced, email, { Origin: 'https://evil.example' })).code, 403);
  assert.equal(app.gmail.signIns, 0);

  assert.equal((await app.connect('ponmlkjihgfedcba')).code, 400);
  const cause = async change => { Object.assign(app.gmail, { imapRefusal: '', smtpRefusal: '', hideAllMail: false }, change); return (await app.connect()).code === 400 && (await app.connect()).error; };
  assert.match(await cause({ imapRefusal: '[AUTHENTICATIONFAILED] Invalid credentials (Failure)' }), /не принял пароль приложения/);
  assert.match(await cause({ imapRefusal: '[ALERT] Your account is not enabled for IMAP use. (Failure)' }), /выключен IMAP/);
  assert.match(await cause({ hideAllMail: true }), /«Вся почта» скрыта/);
  assert.match(await cause({ smtpRefusal: '534 5.7.14 Please log in via your web browser\r\n' }), /заблокировал вход/);
  assert.deepEqual((await app.ask('/api/status')).accounts, []);
  assert.equal(await exists(path.join(app.data, 'accounts')), false);

  const offline = await install(t, { setting: '127.0.0.1:1:1' });
  assert.match((await offline.connect()).error, /Нет связи с Google/);
});

test('an account on an app password: letters, archive, Trash, reply, unsubscribe, disconnect', async t => {
  const mail = letters(3);
  mail[1].headers += 'List-Unsubscribe: <mailto:leave@list.example?subject=stop>\r\n';
  mail[0].seen = true;
  mail[0].headers += 'References: <first@example.com>\r\n';
  const app = await install(t, { mail });
  const { accountId, code } = await app.connect();
  assert.equal(code, 200);
  const file = app.file('app-password.json', accountId);
  assert.equal((await fs.stat(file)).mode & 0o777, 0o600);
  const status = await app.ask('/api/status');
  assert.deepEqual([status.connected, status.method, status.canModifyGmail, status.canUseCalendar, status.needsReauth, status.emailAddress], [true, 'password', true, false, false, email]);
  assert.equal(status.redirectUri, `http://localhost:${new URL(app.base).port}/oauth2callback`);
  assert.equal((await app.ask('/api/calendar/match')).status, 'unavailable');

  await fs.writeFile(app.file('important-mail.json', accountId), JSON.stringify({ messages: [card(1), card(2), card(3)] }));
  await fs.writeFile(app.file('calendar-removed.json', accountId), JSON.stringify({ [id(1)]: ['event-1'] }));
  const [first, second] = [app.gmail.find(msgid(1)), app.gmail.find(msgid(2))];
  assert.deepEqual((await app.ask('/api/messages')).messages.map(item => item.isRead), [true, false, false]);
  await app.post(`/api/messages/${id(2)}/read-status`, { isRead: true });
  assert.equal(second.seen, true);
  assert.equal((await app.post(`/api/messages/${id(1)}/original`)).text, 'Hello Anna');

  await app.post(`/api/messages/${id(1)}/hide`);
  assert.deepEqual(first.labels, []);
  await app.post(`/api/messages/${id(1)}/restore`);
  assert.deepEqual(first.labels, ['\\Inbox']);
  await app.post(`/api/messages/${id(1)}/trash`);
  assert.equal(first.folder, '[Gmail]/Trash');
  const back = await app.post(`/api/messages/${id(1)}/untrash`);
  assert.deepEqual([back.code, first.folder === second.folder, first.labels], [200, true, ['\\Inbox']]);
  // The events removed under the Google key wait for it.
  assert.deepEqual(JSON.parse(await fs.readFile(app.file('calendar-removed.json', accountId), 'utf8')), { [id(1)]: ['event-1'] });

  const sent = await app.post(`/api/messages/${id(1)}/reply-send`, { text: 'Привет!' });
  assert.deepEqual([sent.code, sent.to], [200, 'lena@example.com']);
  assert.match(app.gmail.sent[0].raw, new RegExp(`In-Reply-To: <${msgid(1)}@example.com>\r\nReferences: <first@example.com> <${msgid(1)}@example.com>\r\n`));
  assert.equal((await app.post(`/api/messages/${id(2)}/unsubscribe`)).method, 'mailto');
  assert.deepEqual(app.gmail.sent[1].to, ['leave@list.example']);
  app.gmail.dropAfterData = true;
  assert.match((await app.post(`/api/messages/${id(1)}/reply-send`, { text: 'Ещё раз' })).error, /^Связь оборвалась во время отправки/);
  assert.equal(app.gmail.sent.length, 3);

  // The only account keeps its letters, but not the password.
  assert.equal((await app.post('/api/disconnect')).code, 200);
  assert.equal(await exists(file), false);
  assert.equal(await exists(app.file('important-mail.json', accountId)), true);
  assert.equal((await app.ask('/api/status')).connected, false);
  for (const text of [app.log, app.answers]) assert.ok(!text.includes(password) && !text.includes(spaced));
  assert.ok(!app.gmail.commands.some(line => /EXPUNGE|Deleted|APPEND/i.test(line)));
});

test('mail is checked without a Google key', async t => {
  // One answer of the model that fits every question of a check.
  const results = [1, 2].map(index => ({ id: id(index), candidate: true, important: index === 1, category: 'finance', headline: `Headline ${index}`, summary: 'Pay by Friday.', events: [], level: 0 }));
  const google = { '/api/tags': [200, { models: [{ name: 'qwen3.5:4b' }] }], '/api/chat': [200, { message: { content: JSON.stringify({ results, reply: [1], ids: [] }) } }] };
  const own = plainLetter({ msgid: msgid(7), from: email, to: 'lena@example.com', labels: ['\\Sent'], subject: 'Sent by me' });
  const mail = letters(2);
  mail[0].headers += 'List-Unsubscribe: <mailto:leave@list.example?subject=stop>\r\n';
  const app = await install(t, { mail: [...mail, own], google, env: { GOOGLE_CLIENT_ID: '', GOOGLE_CLIENT_SECRET: '' } });
  assert.equal((await app.ask('/api/status')).configured, false);
  await app.connect();
  const checked = async (before = 0) => {
    let progress;
    for (let attempt = 0; attempt < 100 && !(['complete', 'error'].includes(progress?.phase) && progress.lastUpdated !== before); attempt++) {
      await new Promise(resolve => setTimeout(resolve, 50));
      progress = await app.ask('/api/progress');
    }
    assert.deepEqual([progress.phase, progress.error || ''], ['complete', '']);
    return progress.lastUpdated;
  };
  const first = await checked();
  const { messages } = await app.ask('/api/messages');
  assert.deepEqual(messages.map(item => [item.id, item.threadId, item.subject, item.headline, item.senderEmail, item.isRead]), [[id(1), id(1), 'Letter 1', 'Headline 1', 'lena@example.com', false]]);
  assert.equal(messages[0].date, app.gmail.find(msgid(1)).date.toISOString());

  // «Отписано» outlives the next check, which builds the letters anew.
  assert.equal((await app.post(`/api/messages/${id(1)}/unsubscribe`)).method, 'mailto');
  assert.equal((await app.post('/api/refresh')).code, 202);
  await checked(first);
  assert.equal((await app.ask('/api/messages')).messages[0].unsubscribed, 'mailto');
});

test('«Архивировать прочитанные» takes only the letters the page shows', async t => {
  const mail = letters(3);
  mail[0].seen = mail[1].seen = true;
  const app = await install(t, { mail });
  const { accountId } = await app.connect();
  await fs.writeFile(app.file('important-mail.json', accountId), JSON.stringify({ messages: [card(1), card(2), card(3)] }));
  assert.equal((await app.post('/api/messages/archive-read', { category: 'all' })).code, 400);
  const answer = await app.post('/api/messages/archive-read', { category: 'all', ids: [id(1), id(3)] });
  assert.deepEqual([answer.code, answer.archivedCount, answer.messages.map(item => item.id)], [200, 1, [id(2), id(3)]]);
  assert.deepEqual([1, 2, 3].map(index => app.gmail.find(msgid(index)).labels), [[], ['\\Inbox'], ['\\Inbox']]);
});

test('archiving a letter removes its own calendar event, not one with a similar title', async t => {
  const date = new Date().toISOString().slice(0, 10);
  const day = { start: { date }, end: { date: new Date(Date.now() + 86_400_000).toISOString().slice(0, 10) } };
  const event = title => [{ date, title, kind: 'deadline', location: '' }];
  const events = '/calendar/v3/calendars/primary/events';
  const app = await install(t, {
    files: { ...googleAccount, 'accounts/main/important-mail.json': { messages: [card(1, { events: event('Pay Amsterdam hotel') }), card(2, { events: event('Parcel from Utrecht') })] } },
    google: {
      [events]: [200, { items: [{ id: 'dinner', summary: 'Dinner Amsterdam', ...day }, { id: 'parcel', summary: 'Parcel from Utrecht', ...day }] }],
      [`${events}/dinner`]: [200, {}], [`${events}/parcel`]: [200, {}],
      'messages/batchModify': [200, {}], [`messages/${id(1)}/modify`]: [200, {}], [`messages/${id(2)}/modify`]: [200, {}]
    }
  });
  assert.deepEqual(Object.values((await app.ask('/api/calendar/match')).matches).map(match => match.id), ['dinner', 'parcel']);
  assert.deepEqual((await app.post(`/api/messages/${id(1)}/hide`)).calendar, { removed: 0 });
  assert.deepEqual((await app.post(`/api/messages/${id(2)}/hide`)).calendar, { removed: 1 });
  assert.deepEqual(JSON.parse(await fs.readFile(app.file('calendar-removed.json'), 'utf8')), { [id(2)]: ['parcel'] });
});

test('a revoked password asks for a new one; a busy or lost server does not', async t => {
  const app = await install(t, { mail: letters(1) });
  const { accountId } = await app.connect();
  await fs.writeFile(app.file('important-mail.json', accountId), JSON.stringify({ messages: [card(1)] }));
  const read = () => app.post(`/api/messages/${id(1)}/original`);
  const needsReauth = async () => (await app.ask('/api/status')).needsReauth;
  assert.equal((await read()).code, 200);
  app.gmail.imapRefusal = '[ALERT] Too many simultaneous connections. (Failure)';
  app.gmail.drop();
  assert.equal((await read()).code, 502);
  assert.equal(await needsReauth(), false);
  app.gmail.imapRefusal = '';
  assert.equal((await read()).code, 200);

  app.gmail.accounts[email] = 'ponmlkjihgfedcba';
  app.gmail.drop();
  // By the name of the button the page learns that it has to show it (noteLostSignIn()).
  assert.match((await read()).error, /больше не принимает пароль приложения.*«Войти заново»/);
  assert.equal(await needsReauth(), true);
  // No more attempts with the refused password.
  const { signIns } = app.gmail;
  await read();
  await app.ask('/api/messages');
  assert.equal(app.gmail.signIns, signIns);
  assert.equal((await app.connect('ponmlkjihgfedcba')).accountId, accountId);
  assert.equal(await needsReauth(), false);
  assert.equal((await read()).code, 200);
});

test('the first status after a revoked Google access already asks to sign in again', async t => {
  const files = { ...googleAccount, 'accounts/main/token.json': { ...googleToken, expiry_date: 1 }, 'accounts/main/important-mail.json': { messages: [card(1)] } };
  const app = await install(t, { files, google: { '/token': [400, { error: 'invalid_grant' }] } });
  const status = await app.ask('/api/status');
  assert.deepEqual([status.needsReauth, status.emailAddress], [true, email]);
  assert.match((await app.post(`/api/messages/${id(1)}/original`)).error, /«Войти заново»/);
});

test('switching from the Google key to a password and back keeps the data', async t => {
  const kept = { 'important-mail.json': { messages: [card(1), card(2)], hiddenMessages: [card(9)] }, 'muted-senders.json': { senders: [{ email: 'shop@example.com', name: 'Shop' }] }, 'calendar-removed.json': { [id(1)]: ['event-1'] } };
  const files = { ...googleAccount, ...Object.fromEntries(Object.entries(kept).map(([name, value]) => [`accounts/main/${name}`, value])) };
  const app = await install(t, { mail: letters(3), files });
  const same = async () => { for (const [name, value] of Object.entries(kept)) assert.deepEqual(JSON.parse(await fs.readFile(app.file(name), 'utf8')), value, name); };
  assert.equal((await app.ask('/api/status')).method, 'google');
  // Case makes no difference: it is the same account.
  assert.deepEqual([(await app.connect(spaced, 'Anna@Example.com')).accountId, await exists(app.file('token.json'))], ['main', false]);
  await same();
  assert.deepEqual((await app.ask('/api/status')).accounts.map(account => [account.id, account.email, account.method]), [['main', email, 'password']]);

  const answer = index => [200, { id: id(index), internalDate: String(hoursAgo(index).getTime()), payload: { headers: [{ name: 'Subject', value: `Letter ${index}` }] } }];
  await app.setGoogle({ [`messages/${id(1)}`]: answer(1), [`messages/${id(2)}`]: answer(3) });
  // Another letter under the same id: refused, the password stays.
  const refused = await app.callback();
  assert.deepEqual([refused.code, /Способ не изменён/.test(refused.page), await exists(app.file('token.json')), await exists(app.file('app-password.json'))], [409, true, false, true]);
  await app.setGoogle({ [`messages/${id(1)}`]: answer(1), [`messages/${id(2)}`]: answer(2) });
  assert.equal((await app.callback()).location, '/?account=main');
  assert.deepEqual([await exists(app.file('token.json')), await exists(app.file('app-password.json'))], [true, false]);
  await same();
});

test('a switch is refused when the saved letters are not found or differ', async t => {
  for (const [name, mail] of Object.entries({ nowhere: [], subject: [plainLetter({ msgid: msgid(1), subject: 'Other', date: hoursAgo(1) })], date: [plainLetter({ msgid: msgid(1), subject: 'Letter 1', date: hoursAgo(30) })] })) {
    const app = await install(t, { mail, files: { ...googleAccount, 'accounts/main/important-mail.json': { messages: [card(1)] } } });
    const answer = await app.connect();
    assert.deepEqual([answer.code, /Способ не изменён/.test(answer.error)], [409, true], name);
    assert.deepEqual([await exists(app.file('token.json')), await exists(app.file('app-password.json'))], [true, false], name);
    assert.equal((await app.ask('/api/status')).method, 'google');
  }
});

test('two accounts with different methods; one leaves with its folder', async t => {
  const app = await install(t, { files: googleAccount, accounts: { 'work@anna.example': password } });
  const { accountId } = await app.connect(spaced, 'work@anna.example');
  const methods = async () => (await app.ask('/api/status')).accounts.map(account => [account.email, account.method]);
  assert.deepEqual(await methods(), [[email, 'google'], ['work@anna.example', 'password']]);
  assert.equal((await app.ask('/api/status', { headers: { 'X-Mail-Account': accountId } })).method, 'password');
  await app.post('/api/disconnect', {}, { 'X-Mail-Account': accountId });
  assert.deepEqual(await methods(), [[email, 'google']]);
  assert.equal(await exists(path.dirname(app.file('x', accountId))), false);
});

test('an error page of the Google sign-in leads back to the step to fix', async t => {
  const app = await install(t);
  const stepOf = ({ page }) => Number(/connect=google&amp;step=(\d)/.exec(page)?.[1]);
  assert.equal(stepOf(await app.callback('error=access_denied')), 7);
  await app.setGoogle({ '/token': [401, { error: 'invalid_client', error_description: 'The provided client secret is invalid.' }] });
  assert.equal(stepOf(await app.callback()), 6);
  await app.setGoogle({ profile: [403, { error: { message: 'Gmail API has not been used in project 1 before or it is disabled.' } }] });
  assert.equal(stepOf(await app.callback()), 2);
  await app.setGoogle({ '/token': [400, { error: 'server_error', error_description: 'Something <else>' }] });
  const other = await app.callback();
  assert.ok(Number.isNaN(stepOf(other)) && other.page.includes('Something &lt;else&gt;') && other.page.includes('href="/"'));
});

test('another Google key: accounts of the old one have to sign in again', async t => {
  const app = await install(t, { files: googleAccount });
  const save = clientId => app.post('/api/setup', { clientId, clientSecret: 's' });
  await save('1-x.apps.googleusercontent.com');
  assert.equal((await app.ask('/api/status')).needsReauth, false);
  await save('2-y.apps.googleusercontent.com');
  assert.equal((await app.ask('/api/status')).needsReauth, true);
});
