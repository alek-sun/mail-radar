// Getting the model ready against a made-up Ollama: nothing is started or downloaded for real.
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import http from 'node:http';
import test from 'node:test';
import { createOllamaSetup, findOllama, pullErrorText } from './ollama-setup.js';

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(check) {
  for (let i = 0; i < 200; i++) { const value = await check(); if (value) return value; await wait(10); }
  throw new Error('did not happen');
}

// `pull(send, res, body)` answers /api/pull; send() writes one JSON line.
async function fakeOllama(t, pull) {
  const requests = [];
  const server = http.createServer(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    requests.push(JSON.parse(body));
    await pull(step => res.write(`${JSON.stringify(step)}\n`), res, requests.length);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => { server.closeAllConnections(); server.close(); });
  return { url: `http://127.0.0.1:${server.address().port}`, requests };
}
const setupOn = (url, state, more = {}) => createOllamaSetup({ url, status: async () => ({ ...state }), modelName: () => 'qwen3.5:4b', platform: 'linux', find: () => ({ binary: '/usr/bin/ollama' }), ...more });

test('a download reports the progress of all layers together and ends with the model ready', async t => {
  const state = { available: true, modelReady: false };
  let next;
  const ollama = await fakeOllama(t, async (send, res) => {
    send({ status: 'pulling manifest' });
    send({ status: 'pulling a', digest: 'sha256:a', total: 900, completed: 100 });
    send({ status: 'pulling b', digest: 'sha256:b', total: 100 });
    // A line cut in the middle by the network.
    const line = JSON.stringify({ status: 'pulling a', digest: 'sha256:a', total: 900, completed: 400 });
    res.write(line.slice(0, 30));
    await wait(20);
    res.write(`${line.slice(30)}\n`);
    await new Promise(resolve => { next = resolve; });
    send({ status: 'verifying sha256 digest' });
    await new Promise(resolve => { next = resolve; });
    state.modelReady = true;
    send({ status: 'success' });
    res.end();
  });
  let ready = 0;
  const setup = setupOn(ollama.url, state, { onReady: () => { ready++; } });
  assert.equal((await setup.snapshot()).pull, null);
  setup.startPull();
  setup.startPull(); // a second click joins the running download
  const { pull } = await until(async () => { const now = await setup.snapshot(); return now.pull.completed === 400 && now; });
  assert.deepEqual(pull, { active: true, phase: 'download', completed: 400, total: 1000, error: '' });
  // A busy Ollama that misses a status answer is still running.
  state.available = false;
  assert.equal((await setup.snapshot()).available, true);
  state.available = true;
  next();
  await until(async () => (await setup.snapshot()).pull.phase === 'check');
  next();
  await until(() => ready);
  assert.deepEqual(ollama.requests, [{ model: 'qwen3.5:4b', stream: true }]);
  const done = await setup.snapshot();
  assert.equal(done.modelReady, true);
  assert.equal(done.pull, null);
});

test('a failed download says why, and a retry starts it again', async t => {
  const ollama = await fakeOllama(t, async (send, res, turn) => {
    send({ status: 'pulling manifest' });
    if (turn === 1) { send({ error: 'write /models/blobs/sha256-a-partial: no space left on device' }); return res.end(); }
    if (turn === 2) { send({ status: 'pulling a', digest: 'sha256:a', total: 900, completed: 100 }); await wait(20); return res.destroy(); }
    if (turn === 3) return res.end(); // ended without «success»
    send({ status: 'success' });
    res.end();
  });
  let ready = 0;
  const setup = setupOn(ollama.url, { available: true, modelReady: false }, { onReady: () => { ready++; } });
  const failure = async () => { setup.startPull(); return until(async () => (await setup.snapshot()).pull?.error); };
  assert.match(await failure(), /не хватает места/);
  assert.equal((await setup.snapshot()).pull.active, false);
  assert.match(await failure(), /Загрузка прервалась/);
  assert.match(await failure(), /Загрузка прервалась/);
  setup.startPull();
  assert.equal((await setup.snapshot()).pull.error, ''); // the old reason goes with the retry
  await until(() => ready);
});

test('a line cut short is a lost download, not a parser message', async t => {
  const ollama = await fakeOllama(t, (send, res) => { send({ status: 'pulling manifest' }); res.end('{"status":"pulling a","dig'); });
  const setup = setupOn(ollama.url, { available: true, modelReady: false });
  setup.startPull();
  assert.match(await until(async () => (await setup.snapshot()).pull?.error), /Загрузка прервалась/);
});

test('a download that ends while the state is being asked is not shown as missing', async t => {
  let finish;
  const ollama = await fakeOllama(t, async (send, res) => {
    send({ status: 'pulling manifest' });
    await new Promise(resolve => { finish = resolve; });
    send({ status: 'success' });
    res.end();
  });
  let ready = 0;
  let asked = 0;
  // The first answer was prepared before the end of the download and comes after it.
  const status = async () => {
    if (asked++) return { available: true, modelReady: true };
    finish();
    await until(() => ready);
    return { available: true, modelReady: false };
  };
  const setup = setupOn(ollama.url, {}, { status, onReady: () => { ready++; } });
  setup.startPull();
  await until(() => finish);
  const now = await setup.snapshot();
  assert.deepEqual([now.modelReady, now.pull, asked], [true, null, 2]);
  // A state the caller already has is not asked for again.
  assert.equal((await setup.snapshot({ available: true, modelReady: true })).modelReady, true);
  assert.equal(asked, 2);
});

test('an unreachable Ollama and an error answer are failures too', async t => {
  const refused = await fakeOllama(t, (send, res) => { res.statusCode = 500; res.end(JSON.stringify({ error: 'pull model manifest: Get "https://registry.ollama.ai/v2/": dial tcp: lookup registry.ollama.ai: no such host' })); });
  for (const [url, reason] of [[refused.url, /Нет связи с каталогом/], ['http://127.0.0.1:1', /перестала отвечать/]]) {
    const setup = setupOn(url, { available: true, modelReady: false });
    setup.startPull();
    assert.match(await until(async () => (await setup.snapshot()).pull?.error), reason);
  }
});

test('the errors of Ollama in clear words', () => {
  assert.match(pullErrorText('pull model manifest: 412: The model you are attempting to pull requires a newer version of Ollama.', 'm'), /новая версия Ollama/);
  assert.match(pullErrorText('pull model manifest: file does not exist', 'llama9'), /Модели llama9 нет/);
  assert.match(pullErrorText('max retries exceeded: EOF', 'm'), /Проверьте интернет/);
  assert.equal(pullErrorText('something else', 'm'), 'Не удалось скачать модель: something else');
});

test('Ollama is started on macOS only, by a fixed command and without the Google keys', async () => {
  const run = async (find, { appears = true, exit } = {}) => {
    const state = { available: false, modelReady: false };
    const calls = [];
    const launch = (...args) => {
      calls.push(args);
      const child = Object.assign(new EventEmitter(), { unref() {} });
      setTimeout(() => { if (exit) child.emit('exit', exit); else if (appears) state.available = true; }, 5);
      return child;
    };
    const setup = setupOn('', state, { platform: 'darwin', env: { HOME: '/Users/anna', GOOGLE_CLIENT_SECRET: 'secret' }, find: () => find, launch, startWaitMs: 60, startStepMs: 5 });
    setup.start();
    setup.start();
    if (find) assert.equal((await setup.snapshot()).starting, true);
    await until(async () => !(await setup.snapshot()).starting);
    await wait(80);
    return { calls, now: await setup.snapshot() };
  };
  const app = await run({ app: '/Applications/Ollama.app' });
  assert.equal(app.calls.length, 1);
  assert.deepEqual(app.calls[0].slice(0, 2), ['/usr/bin/open', ['-a', '/Applications/Ollama.app']]);
  assert.deepEqual(app.calls[0][2].env, { HOME: '/Users/anna' });
  assert.equal(app.now.available, true);
  assert.equal(app.now.startError, '');
  const brew = await run({ binary: '/opt/homebrew/bin/ollama' });
  assert.deepEqual(brew.calls[0].slice(0, 2), ['/opt/homebrew/bin/ollama', ['serve']]);
  for (const failed of [await run({ app: '/Applications/Ollama.app' }, { exit: 1 }), await run({ app: '/Applications/Ollama.app' }, { appears: false })]) {
    assert.match(failed.now.startError, /Не удалось запустить Ollama/);
    assert.equal(failed.now.starting, false);
  }
  const missing = await run(null);
  assert.deepEqual([missing.calls.length, missing.now.installed, missing.now.canStart], [0, false, true]);
  let launched = 0;
  const linux = setupOn('', { available: false, modelReady: false }, { launch: () => { launched++; } });
  linux.start();
  const { canStart, installed, starting } = await linux.snapshot();
  assert.deepEqual({ canStart, installed, starting, launched }, { canStart: false, installed: true, starting: false, launched: 0 });
});

test('where Ollama is looked for on each system', () => {
  const on = (platform, env, ...files) => findOllama({ platform, env, exists: file => files.includes(file) });
  assert.deepEqual(on('darwin', { HOME: '/Users/anna' }, '/Users/anna/Applications/Ollama.app'), { app: '/Users/anna/Applications/Ollama.app' });
  assert.deepEqual(on('darwin', { PATH: '/usr/bin' }, '/opt/homebrew/bin/ollama'), { binary: '/opt/homebrew/bin/ollama' });
  assert.deepEqual(on('linux', { PATH: '/home/anna/bin:/usr/bin' }, '/home/anna/bin/ollama'), { binary: '/home/anna/bin/ollama' });
  const windows = 'C:\\Users\\anna\\AppData\\Local';
  assert.deepEqual(on('win32', { LOCALAPPDATA: windows, Path: 'C:\\Windows' }, `${windows}\\Programs\\Ollama\\ollama.exe`), { binary: `${windows}\\Programs\\Ollama\\ollama.exe` });
  assert.equal(on('linux', {}), null);
});
