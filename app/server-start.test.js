// The real server on a copy of its files in a temporary folder: which built-in category tabs an install starts with,
// and the one-time codes and attachment flags in the list of letters.
// No account here has a token, so nothing goes to the network.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const source = path.dirname(fileURLToPath(import.meta.url));
const all = ['security', 'appointments', 'finance', 'other'];

const freePort = () => new Promise(resolve => {
  const probe = net.createServer().listen(0, '127.0.0.1', () => { const { port } = probe.address(); probe.close(() => resolve(port)); });
});

// `files`: what already lies in .data; `env`: more variables for the server.
async function install(t, files = {}, env = {}) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'mail-radar-'));
  for (const name of await fs.readdir(source)) {
    if (/\.(js|html|json|txt)$/.test(name) && !name.endsWith('.test.js')) await fs.copyFile(path.join(source, name), path.join(root, name));
  }
  const data = path.join(root, '.data');
  await fs.mkdir(data);
  for (const [name, text] of Object.entries(files)) await fs.writeFile(path.join(data, name), text);
  let child;
  const stop = async () => {
    if (!child || child.exitCode !== null || child.signalCode) return;
    const closed = new Promise(resolve => child.once('close', resolve));
    child.kill('SIGKILL');
    await closed;
  };
  t.after(async () => { await stop(); await fs.rm(root, { recursive: true, force: true }); });
  const app = {
    data,
    async start() {
      await stop();
      const port = await freePort();
      app.base = `http://127.0.0.1:${port}`;
      // The same time zone as the test: both must agree on what day it is.
      const zone = process.env.TZ ? { TZ: process.env.TZ } : {};
      child = spawn(process.execPath, [path.join(root, 'server.js')], { env: { PATH: process.env.PATH, HOME: root, PORT: String(port), ...zone, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
      let log = '';
      await new Promise((resolve, reject) => {
        for (const stream of [child.stdout, child.stderr]) stream.on('data', chunk => { log += chunk; if (log.includes('Mail Radar: http')) resolve(); });
        child.once('exit', () => reject(new Error(log)));
      });
    },
    settings: async change => {
      const response = await fetch(`${app.base}/api/settings`, change && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(change) });
      assert.equal(response.status, 200);
      const { hiddenCategories, suggestCategories } = await response.json();
      return { hiddenCategories, suggestCategories };
    },
    // The built-in tabs hidden in the page before any script runs.
    hiddenTabs: async () => [...(await (await fetch(`${app.base}/`)).text()).matchAll(/id="category-tab-([a-z]+)" hidden/g)].map(match => match[1])
  };
  await app.start();
  return app;
}

test('a new install starts without built-in tabs and remembers it', async t => {
  const app = await install(t);
  assert.deepEqual(await app.settings(), { hiddenCategories: all, suggestCategories: true });
  assert.deepEqual(await app.hiddenTabs(), all);
  // Gmail was connected and no setting was ever changed: still the same install after a restart.
  await fs.writeFile(path.join(app.data, 'accounts.json'), JSON.stringify({ accounts: [{ id: 'main', email: 'anna@example.com' }] }));
  await app.start();
  assert.deepEqual(await app.settings(), { hiddenCategories: all, suggestCategories: true });
});

test('the row of basic categories goes away for good', async t => {
  const app = await install(t);
  assert.deepEqual(await app.settings({ hiddenCategories: ['appointments', 'finance', 'other'] }), { hiddenCategories: ['appointments', 'finance', 'other'], suggestCategories: true });
  assert.deepEqual(await app.hiddenTabs(), ['appointments', 'finance', 'other']);
  assert.equal((await app.settings({ hiddenCategories: ['other'] })).suggestCategories, false); // all three added
  assert.equal((await app.settings({ hiddenCategories: ['finance', 'other'] })).suggestCategories, false); // one removed again
  await app.start();
  assert.deepEqual(await app.settings(), { hiddenCategories: ['finance', 'other'], suggestCategories: false });

  const closed = await install(t);
  assert.deepEqual(await closed.settings({ suggestCategories: false }), { hiddenCategories: all, suggestCategories: false });
  await closed.start();
  assert.deepEqual(await closed.settings(), { hiddenCategories: all, suggestCategories: false });
});

test('the list carries the one-time code of a fresh letter and stores it nowhere', async t => {
  const letter = (id, hoursAgo, category = 'security') => ({ id, threadId: id, senderName: 'Acme', senderEmail: 'no-reply@acme.example', subject: 'Sign in to Acme', date: new Date(Date.now() - hoursAgo * 3_600_000).toISOString(), headline: 'Sign-in code', summary: 'A code to sign in.', category, categoryVersion: 2, events: [], viewUrl: 'https://mail.google.com/' });
  const letters = [letter('fresh', 1), letter('other', 2, 'other'), letter('old', 25), letter('two', 1)];
  const archived = letter('archived', 3);
  const cache = Object.fromEntries([...letters, archived].map(item => [item.id, { ...item, important: true, snippet: item.id === 'two' ? 'Your code: 482913 or 591827' : 'Your sign-in code is 482913.' }]));
  const app = await install(t, { 'important-mail.json': JSON.stringify({ messages: letters, hiddenMessages: [archived], hiddenById: { archived: archived.date } }), 'summary-cache.json': JSON.stringify(cache) });
  const { messages, hiddenMessages } = await (await fetch(`${app.base}/api/messages`)).json();
  assert.deepEqual(Object.fromEntries([...messages, ...hiddenMessages].map(item => [item.id, item.signInCode])), { fresh: '482913', other: '482913', old: '', two: '', archived: '482913' });
  for (const file of await fs.readdir(app.data, { recursive: true, withFileTypes: true })) {
    if (file.isFile()) assert.ok(!(await fs.readFile(path.join(file.parentPath, file.name), 'utf8')).includes('signInCode'), file.name);
  }
});

test('every list carries the attachment flag of the cache, and nothing where it is unknown', async t => {
  const letter = id => ({ id, threadId: id, senderName: 'Acme', senderEmail: 'anna@acme.example', subject: 'Contract', date: new Date(Date.now() - 3_600_000).toISOString(), headline: 'Contract', summary: 'The contract to sign.', category: 'other', categoryVersion: 2, events: [], viewUrl: 'https://mail.google.com/' });
  const lists = { messages: ['file', 'plain', 'old'], hiddenMessages: ['archived'], marketingMessages: ['offer'], trashedMessages: ['trashed', 'gone'] };
  const flags = { file: true, plain: false, old: undefined, archived: true, offer: true, trashed: true };
  const cache = Object.fromEntries(Object.entries(flags).map(([id, attach]) => [id, { ...letter(id), important: true, attach }]));
  const app = await install(t, {
    'important-mail.json': JSON.stringify({ messages: lists.messages.map(letter), hiddenMessages: lists.hiddenMessages.map(letter), marketingMessages: lists.marketingMessages.map(letter) }),
    'summary-cache.json': JSON.stringify(cache)
  });
  await fs.writeFile(path.join(app.data, 'accounts', 'main', 'trashed-mail.json'), JSON.stringify(lists.trashedMessages.map(id => ({ item: letter(id), wasHidden: false, trashedAt: new Date().toISOString() }))));
  const answer = await (await fetch(`${app.base}/api/messages`)).json();
  for (const [name, ids] of Object.entries(lists)) {
    assert.deepEqual(Object.fromEntries(answer[name].map(item => [item.id, item.attach])), Object.fromEntries(ids.map(id => [id, flags[id]])), name);
  }
});

test('«Ответ не нужен» is kept for listed letters only, goes both ways and survives a restart', async t => {
  const letter = id => ({ id, threadId: id, senderName: 'Anna', senderEmail: 'anna@acme.example', subject: 'Lunch', date: new Date(Date.now() - 3_600_000).toISOString(), headline: 'Lunch', summary: 'Anna asks about lunch.', category: 'other', categoryVersion: 2, events: [], viewUrl: 'https://mail.google.com/' });
  const day = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
  // «bare»: an archive entry without a saved card, listed from `hiddenById` and the summary cache.
  const cache = { bare: { ...letter('bare'), important: true, events: [{ title: 'Lunch', date: day, kind: 'meeting' }] } };
  const app = await install(t, {
    'important-mail.json': JSON.stringify({ messages: [letter('one'), letter('two')], hiddenMessages: [letter('archived')], hiddenById: { archived: letter('archived').date, bare: letter('bare').date } }),
    'summary-cache.json': JSON.stringify(cache)
  });
  const account = path.join(app.data, 'accounts', 'main');
  const file = path.join(account, 'no-reply-needed.json');
  const ids = ['one', 'two', 'archived', 'bare', 'trashed'];
  await fs.writeFile(path.join(account, 'trashed-mail.json'), JSON.stringify([{ item: letter('trashed'), wasHidden: false, trashedAt: new Date().toISOString() }]));
  await fs.writeFile(path.join(account, 'replyable.json'), JSON.stringify(Object.fromEntries(ids.map(id => [id, true]))));
  await fs.writeFile(path.join(account, 'replied.json'), JSON.stringify({ two: true }));
  const mark = (id, body, headers = {}) => fetch(`${app.base}/api/messages/${id}/awaiting-reply`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
  const lists = async () => {
    const { messages, hiddenMessages, trashedMessages } = await (await fetch(`${app.base}/api/messages`)).json();
    return Object.fromEntries([...messages, ...hiddenMessages, ...trashedMessages].map(item => [item.id, [item.canReply, item.replied, item.replyDismissed]]));
  };
  const saved = async () => Object.keys(JSON.parse(await fs.readFile(file, 'utf8'))).sort();
  const fresh = [true, false, false];
  assert.deepEqual(await lists(), { one: fresh, two: [true, true, false], archived: fresh, bare: fresh, trashed: fresh });

  assert.equal((await mark('one', { awaiting: false }, { Origin: 'https://evil.example' })).status, 403);
  assert.equal((await mark('unknown', { awaiting: false })).status, 404);
  assert.equal((await mark('__proto__', { awaiting: false })).status, 404);
  for (const wrong of [{}, { awaiting: 'no' }, null]) assert.equal((await mark('one', wrong)).status, 400);
  assert.equal(await exists(file), false);

  // No Gmail and no model here: the mark needs neither. Sent at once, all are kept.
  const answers = await Promise.all(ids.map(id => mark(id, { awaiting: false })));
  for (const answer of answers) assert.deepEqual([answer.status, await answer.json()], [200, { replyDismissed: true }]);
  assert.deepEqual(await saved(), [...ids].sort());
  assert.equal((await fs.stat(file)).mode & 0o777, 0o600);

  const marked = [true, false, true];
  const all = { one: marked, two: [true, true, true], archived: marked, bare: marked, trashed: marked };
  assert.deepEqual(await lists(), all);
  // The mark of a letter that is no longer listed goes with the next change.
  await fs.writeFile(file, JSON.stringify({ ...Object.fromEntries(ids.map(id => [id, true])), gone: true }));
  await app.start();
  assert.deepEqual(await lists(), all);
  assert.deepEqual(await (await mark('one', { awaiting: true })).json(), { replyDismissed: false });
  assert.deepEqual(await saved(), ['archived', 'bare', 'trashed', 'two']);
  await app.start();
  assert.deepEqual(await lists(), { ...all, one: fresh });

  // A damaged file means no marks, not a failed list.
  await fs.writeFile(file, '{ "one": ');
  await app.start();
  assert.deepEqual((await lists()).archived, fresh);
});

// Likes and dislikes: two accounts, `ask` for GET, `rate` for POST.
const twoAccounts = { 'accounts.json': JSON.stringify({ accounts: [{ id: 'main', email: 'anna@example.com' }, { id: 'work', email: 'work@anna.example' }] }) };
const feedbackOf = app => ({
  ask: async (query = '') => (await fetch(`${app.base}/api/feedback${query}`)).json(),
  rate: (body, headers = {}) => fetch(`${app.base}/api/feedback`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) })
});
const exists = file => fs.access(file).then(() => true, () => false);

test('ratings are saved, replaced, taken back and cleared', async t => {
  const app = await install(t, twoAccounts);
  const { ask, rate } = feedbackOf(app);
  const line = { source: 'line', text: 'Чай опять остыл.', topic: '', lang: 'ru' };
  assert.deepEqual(await ask(), { account: '', ratings: [], total: 0 });
  assert.deepEqual(await (await rate({ ...line, rating: 1 })).json(), { total: 1 });
  assert.deepEqual(await (await rate({ ...line, rating: -1 })).json(), { total: 1 });
  await rate({ source: 'owl', text: 'Совы летают бесшумно.', topic: 'body', lang: 'en', rating: 1 });
  const file = path.join(app.data, 'feedback.json');
  assert.equal((await fs.stat(file)).mode & 0o777, 0o600);
  await app.start();
  const { ratings } = await ask();
  assert.deepEqual(ratings.map(({ at, ...item }) => item), [{ ...line, topic: 'other', rating: -1 }, { source: 'owl', text: 'Совы летают бесшумно.', topic: 'body', lang: 'en', rating: 1 }]);
  assert.ok(ratings.every(item => Math.abs(Date.now() - item.at) < 60_000));
  assert.deepEqual(await (await rate({ ...line, rating: 0 })).json(), { total: 1 });
  await rate({ source: 'mail', text: 'Acme пишет чаще всех.', rating: 1, account: 'work' });
  assert.equal((await ask()).total, 2);
  assert.deepEqual(await (await fetch(`${app.base}/api/feedback`, { method: 'DELETE' })).json(), { total: 0 });
  assert.deepEqual(await ask('?account=work'), { account: 'work', ratings: [], total: 0 });
  assert.equal(await exists(path.join(app.data, 'accounts', 'work', 'feedback.json')), false);
});

test('ratings sent at once are all kept', async t => {
  const app = await install(t);
  const { ask, rate } = feedbackOf(app);
  await Promise.all(Array.from({ length: 20 }, (_, index) => rate({ source: 'mouse', text: `Пи ${index}`, rating: 1 })));
  assert.equal((await ask()).ratings.length, 20);
});

test('wrong ratings are refused and a damaged file means no ratings', async t => {
  const app = await install(t, { ...twoAccounts, 'feedback.json': '{ "ratings": [' });
  const { ask, rate } = feedbackOf(app);
  assert.deepEqual((await ask()).ratings, []);
  const good = { source: 'line', text: 'Факт.', rating: 1 };
  const status = async (...args) => (await rate(...args)).status;
  for (const wrong of [{ source: 'letter' }, { rating: 2 }, { rating: '1' }, { text: ' ' }, { text: 5 }, { text: 'x'.repeat(301) }, { extra: 'x'.repeat(5_000) }]) {
    assert.equal(await status({ ...good, ...wrong }), 400, JSON.stringify(wrong).slice(0, 40));
  }
  assert.equal(await status('{'), 400);
  assert.equal(await status(good, { Origin: 'https://evil.example' }), 403);
  assert.equal((await fetch(`${app.base}/api/feedback`, { method: 'DELETE', headers: { Origin: 'https://evil.example' } })).status, 403);
  // No fallback to the first account.
  assert.equal(await status({ ...good, source: 'mail', account: 'gone' }), 404);
  assert.equal(await status({ ...good, source: 'mail' }), 404);
  assert.equal((await fetch(`${app.base}/api/feedback?account=gone`)).status, 404);
  assert.equal(await exists(path.join(app.data, 'accounts', 'gone')), false);
  assert.deepEqual((await ask()).ratings, []);
  assert.equal(await status(good), 200);
  assert.equal((await ask()).ratings.length, 1);
});

test('ratings of mail facts stay in their account and go away with it', async t => {
  const app = await install(t, twoAccounts);
  const { ask, rate } = feedbackOf(app);
  await rate({ source: 'mail', text: 'Acme пишет чаще всех.', topic: 'senders', rating: -1, account: 'main' });
  await rate({ source: 'mail', text: 'По вечерам писем меньше.', topic: 'time', rating: 1, account: 'work' });
  const texts = async query => (await ask(query)).ratings.map(item => item.text);
  assert.deepEqual(await texts('?account=main'), ['Acme пишет чаще всех.']);
  assert.deepEqual(await texts('?account=work'), ['По вечерам писем меньше.']);
  assert.deepEqual(await texts(), []);
  assert.equal(await exists(path.join(app.data, 'feedback.json')), false);

  // The facts of today are ready, so no model is asked; a fact of the first account rejected there is left out.
  const today = new Date();
  const factsDay = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  const stats = JSON.stringify({ factsDay, factsLang: 'ru', facts: ['Acme пишет чаще всех.', 'Рекорд — 40 писем за день.'], factsTopics: ['senders', 'records'] });
  for (const id of ['main', 'work']) await fs.writeFile(path.join(app.data, 'accounts', id, 'mail-stats.json'), stats);
  const facts = async id => { const { facts, topics, account } = await (await fetch(`${app.base}/api/owl-mail-facts`, { headers: { 'X-Mail-Account': id } })).json(); return { facts, topics, account }; };
  assert.deepEqual(await facts('main'), { facts: ['Рекорд — 40 писем за день.'], topics: ['records'], account: 'main' });
  assert.deepEqual(await facts('work'), { facts: ['Acme пишет чаще всех.', 'Рекорд — 40 писем за день.'], topics: ['senders', 'records'], account: 'work' });

  const disconnected = await fetch(`${app.base}/api/disconnect`, { method: 'POST', headers: { 'X-Mail-Account': 'work' } });
  assert.equal(disconnected.status, 200, await disconnected.text());
  assert.equal(await exists(path.join(app.data, 'accounts', 'work')), false);
  assert.equal((await rate({ source: 'mail', text: 'Поздняя оценка.', rating: 1, account: 'work' })).status, 404);
  assert.equal(await exists(path.join(app.data, 'accounts', 'work')), false);
  assert.equal((await ask()).total, 1);
});

test('a rejected fact of the day is left out of the prepared ones, and comes back with the rating taken back', async t => {
  const app = await install(t, twoAccounts);
  const { rate } = feedbackOf(app);
  const texts = ['Открылся музей фотографии', 'Вышел первый номер журнала', 'Представлен новый компьютер', 'Опубликован большой словарь'];
  const saved = { date: '2024-05-01', version: 10, lang: 'ru', country: 'ru', localHolidays: [], holidays: [], facts: texts.map(text => ({ year: 1950, text, topic: 'art', country: '' })), complete: true };
  await fs.mkdir(path.join(app.data, 'day-facts'));
  await fs.writeFile(path.join(app.data, 'day-facts', '2024-05-01.json'), JSON.stringify(saved));
  const day = async () => { const { facts, hidden } = await (await fetch(`${app.base}/api/day-facts?date=2024-05-01`)).json(); return { texts: facts.map(fact => fact.text), hidden }; };
  assert.deepEqual(await day(), { texts, hidden: 0 });
  await rate({ source: 'day', text: texts[1], topic: 'art', rating: -1 });
  assert.deepEqual(await day(), { texts: texts.filter((_, index) => index !== 1), hidden: 1 });
  await rate({ source: 'day', text: texts[1], rating: 0 });
  assert.deepEqual(await day(), { texts, hidden: 0 });
});

test('the model checklist: only the chosen model is downloaded, a reload finds the download, other sites are refused', async t => {
  const pulls = [];
  let models = [];
  let finish;
  const ollama = http.createServer(async (req, res) => {
    if (req.url === '/api/tags') return res.end(JSON.stringify({ models }));
    let body = '';
    for await (const chunk of req) body += chunk;
    pulls.push([req.url, JSON.parse(body).model]);
    res.write('{"status":"pulling a","digest":"sha256:a","total":1000,"completed":250}\n');
    finish = () => { models = [{ name: 'qwen3.5:4b' }]; res.end('{"status":"success"}\n'); };
  });
  const port = await freePort();
  const app = await install(t, {}, { OLLAMA_PORT: String(port) });
  t.after(() => { ollama.closeAllConnections(); ollama.close(); });
  const ask = async (path, options) => { const response = await fetch(app.base + path, options); return { code: response.status, ...await response.json() }; };
  const post = (path, more) => ask(path, { method: 'POST', ...more });

  const off = await ask('/api/ollama');
  assert.deepEqual([off.code, off.available, off.modelReady, off.modelName, off.pull], [200, false, false, 'qwen3.5:4b', null]);
  assert.equal((await post('/api/ollama/pull')).code, 503);

  await new Promise(resolve => ollama.listen(port, '127.0.0.1', resolve));
  const foreign = { headers: { Origin: 'https://evil.example' } };
  assert.deepEqual([(await ask('/api/ollama', foreign)).code, (await post('/api/ollama/pull', foreign)).code, (await post('/api/ollama/start', foreign)).code], [403, 403, 403]);
  assert.equal(pulls.length, 0);

  // A name in the request changes nothing.
  assert.equal((await post('/api/ollama/pull', { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ model: 'other:70b' }) })).code, 202);
  for (let i = 0; i < 100 && !(await ask('/api/ollama')).pull?.total; i++) await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal((await post('/api/ollama/pull')).code, 202);
  const reloaded = await ask('/api/status');
  assert.deepEqual(reloaded.pull, { active: true, phase: 'download', completed: 250, total: 1000, error: '' });
  assert.deepEqual(pulls, [['/api/pull', 'qwen3.5:4b']]);
  finish();
  for (let i = 0; i < 100 && !(await ask('/api/status')).modelReady; i++) await new Promise(resolve => setTimeout(resolve, 10));
  const done = await post('/api/ollama/pull');
  assert.deepEqual([done.modelReady, done.pull, pulls.length], [true, null, 1]);
});

test('another site can neither disconnect an account nor read the mail', async t => {
  const app = await install(t, twoAccounts);
  await fs.mkdir(path.join(app.data, 'accounts', 'work'), { recursive: true });
  // fetch() does not let a test set Host.
  const ask = (method, url, headers) => new Promise((resolve, reject) => {
    http.request(app.base + url, { method, headers }, response => { response.resume(); response.on('end', () => resolve(response.statusCode)); }).on('error', reject).end();
  });
  const foreign = [{ Origin: 'https://evil.example' }, { Origin: 'null' }, { Host: `evil.example:${new URL(app.base).port}` }];
  // Every route of the server is behind the same check, a new one too.
  const code = await fs.readFile(path.join(source, 'server.js'), 'utf8');
  const routes = [...code.matchAll(/req\.method === '([A-Z]+)' && url\.pathname === '([^']+)'/g)].map(match => match.slice(1));
  assert.ok(routes.length > 40 && routes.some(([, url]) => url === '/api/disconnect'), String(routes.length));
  for (const [method, url] of routes) for (const headers of foreign) assert.equal(await ask(method, url, headers), 403, `${method} ${url} ${JSON.stringify(headers)}`);
  assert.equal(await exists(path.join(app.data, 'accounts', 'work')), true);
  const { port } = new URL(app.base);
  for (const name of ['localhost', '127.0.0.1']) assert.equal(await ask('GET', '/api/messages', { Host: `${name}:${port}`, Origin: `http://${name}:${port}` }), 200, name);
});

test('an existing install keeps its tabs', async t => {
  const kept = { hiddenCategories: [], suggestCategories: false };
  const cases = {
    'settings without the new field': { 'refresh-settings.json': JSON.stringify({ intervalMinutes: 60 }) },
    'an account and no settings': { 'accounts.json': JSON.stringify({ accounts: [{ id: 'main', email: 'anna@example.com' }] }) },
    'files of the single-account version': { 'important-mail.json': JSON.stringify({ messages: [] }) },
    'damaged settings': { 'refresh-settings.json': '{ "hiddenCategories": [' }
  };
  for (const [name, files] of Object.entries(cases)) {
    const app = await install(t, files);
    assert.deepEqual(await app.settings(), kept, name);
    assert.deepEqual(await app.hiddenTabs(), [], name);
  }
  const removed = await install(t, { 'refresh-settings.json': JSON.stringify({ hiddenCategories: ['other'] }) });
  assert.deepEqual(await removed.settings(), { hiddenCategories: ['other'], suggestCategories: false });
  assert.deepEqual(await removed.hiddenTabs(), ['other']);
});
