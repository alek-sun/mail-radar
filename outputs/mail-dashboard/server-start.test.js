// The real server on a copy of its files in a temporary folder: which built-in category tabs an install starts with,
// and the one-time codes and attachment flags in the list of letters.
// No account here has a token, so nothing goes to the network.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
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

// `files`: what already lies in .data.
async function install(t, files = {}) {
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
      child = spawn(process.execPath, [path.join(root, 'server.js')], { env: { PATH: process.env.PATH, HOME: root, PORT: String(port) }, stdio: ['ignore', 'pipe', 'pipe'] });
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
