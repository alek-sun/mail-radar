// Getting the local model ready from the page: is Ollama installed, starting it (macOS) and downloading the model.
// The state lives here, on the server, so a reloaded page or another tab shows the same download.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

// Where Ollama lies on this computer: { app } or { binary }; null when it is not found. The server may be started by
// «Mail Radar.app» with a short PATH, so the usual folders are looked through too.
export function findOllama({ platform = process.platform, env = process.env, exists = fs.existsSync } = {}) {
  const { join, delimiter } = platform === 'win32' ? path.win32 : path.posix;
  if (platform === 'darwin') {
    const app = ['/Applications/Ollama.app', env.HOME && join(env.HOME, 'Applications', 'Ollama.app')].find(place => place && exists(place));
    if (app) return { app };
  }
  const usual = platform === 'win32' ? [env.LOCALAPPDATA && join(env.LOCALAPPDATA, 'Programs', 'Ollama')]
    : platform === 'darwin' ? ['/opt/homebrew/bin', '/usr/local/bin'] : ['/usr/local/bin', '/usr/bin', '/snap/bin'];
  const name = platform === 'win32' ? 'ollama.exe' : 'ollama';
  const binary = [...usual, ...(env.PATH || env.Path || '').split(delimiter)].filter(Boolean).map(dir => join(dir, name)).find(place => exists(place));
  return binary ? { binary } : null;
}

// Ollama's own error in words a person can act on.
export function pullErrorText(message, model) {
  if (/no space left|not enough (?:disk )?space|disk (?:is )?full/i.test(message)) return 'На диске не хватает места для модели. Освободите место и повторите.';
  if (/newer version of ollama/i.test(message)) return 'Для этой модели нужна новая версия Ollama. Обновите приложение Ollama и повторите.';
  if (/no such host|dial tcp|lookup |unreachable|connection re(?:fused|set)|timeout|timed out|tls|\bEOF\b|max retries/i.test(message)) return 'Нет связи с каталогом Ollama. Проверьте интернет и повторите.';
  if (/file does not exist|not found|manifest unknown/i.test(message)) return `Модели ${model} нет в каталоге Ollama. Выберите другую модель в шапке.`;
  return `Не удалось скачать модель: ${message}`;
}
const lostText = 'Загрузка прервалась: Ollama перестала отвечать. Проверьте, что она запущена, и повторите.';
const startFailedText = 'Не удалось запустить Ollama. Откройте её вручную и подождите: страница заметит это сама.';

// status(): { available, modelReady } from Ollama; modelName(): the model chosen in the settings, the only one downloaded.
export function createOllamaSetup({ url, status, modelName, onReady = () => {}, platform = process.platform, env = process.env, find = () => findOllama({ platform, env }), launch = spawn, startWaitMs = 30_000, startStepMs = 500 }) {
  let starting = false;
  let startError = '';
  let pull = null; // { model, active, phase, completed, total, error, abort }

  // `known`: an answer of status() the caller already has.
  async function snapshot(known) {
    const model = modelName();
    const job = pull?.model === model ? pull : null;
    const running = job?.active;
    let now = known || await status();
    // The download has ended while Ollama was answering: that answer may still be without the model.
    if (running && !job.active && !job.error && !now.modelReady) now = await status();
    // While it streams a download Ollama is running, even if it is too busy to answer in time.
    const available = now.available || Boolean(job?.active);
    if (available) startError = '';
    return {
      available, modelReady: now.modelReady, modelName: model,
      installed: available || Boolean(find()), canStart: platform === 'darwin', platform,
      starting: starting && !available, startError,
      pull: job && !now.modelReady ? { active: job.active, phase: job.phase, completed: job.completed, total: job.total, error: job.error } : null
    };
  }

  // Fixed commands only: the app itself, or `ollama serve` for an install without the app (Homebrew).
  function start() {
    const place = platform === 'darwin' && !starting && find();
    if (!place) return;
    starting = true;
    startError = '';
    void (async () => {
      let failed = false;
      try {
        // Ollama does not need the keys from .env.
        const clean = Object.fromEntries(Object.entries(env).filter(([key]) => !key.startsWith('GOOGLE_')));
        const child = launch(...(place.app ? ['/usr/bin/open', ['-a', place.app]] : [place.binary, ['serve']]), { stdio: 'ignore', detached: true, env: clean });
        child.once('error', () => { failed = true; });
        child.once('exit', code => { if (code) failed = true; });
        child.unref();
        for (const until = Date.now() + startWaitMs; !failed && Date.now() < until;) {
          await new Promise(resolve => setTimeout(resolve, startStepMs));
          if ((await status()).available) return;
        }
      } catch (error) { console.error(`Ollama не запущена: ${error.message}`); }
      startError = startFailedText;
    })().finally(() => { starting = false; });
  }

  async function download(job) {
    let response;
    try {
      response = await fetch(`${url}/api/pull`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: job.abort.signal,
        body: JSON.stringify({ model: job.model, stream: true })
      });
    } catch { throw new Error(lostText); }
    if (!response.ok) {
      const { error } = await response.json().catch(() => ({}));
      throw new Error(pullErrorText(String(error || response.status), job.model));
    }
    // One JSON object a line; a layer of the model reports its own size and what has come of it.
    const layers = new Map();
    let done = false;
    const read = line => {
      if (!line.trim()) return;
      let step;
      try { step = JSON.parse(line); } catch { throw new Error(lostText); } // a line cut short
      if (step.error) throw new Error(pullErrorText(String(step.error), job.model));
      if (step.status === 'success') done = true;
      if (step.digest && step.total) {
        layers.set(step.digest, { total: step.total, completed: step.completed || 0 });
        job.phase = 'download';
        const sum = key => [...layers.values()].reduce((total, layer) => total + layer[key], 0);
        job.total = sum('total');
        job.completed = sum('completed');
      } else if (layers.size) job.phase = 'check';
    };
    const decoder = new TextDecoder();
    let rest = '';
    const chunks = response.body[Symbol.asyncIterator]();
    while (true) {
      let next;
      try { next = await chunks.next(); } catch { throw new Error(lostText); }
      if (next.done) break;
      const lines = (rest + decoder.decode(next.value, { stream: true })).split('\n');
      rest = lines.pop();
      lines.forEach(read);
    }
    read(rest);
    if (!done) throw new Error(lostText);
  }

  function startPull() {
    const model = modelName();
    if (pull?.active && pull.model === model) return;
    pull?.abort.abort();
    const job = { model, active: true, phase: 'prepare', completed: 0, total: 0, error: '', abort: new AbortController() };
    pull = job;
    void download(job).then(() => { job.active = false; onReady(); }).catch(error => {
      job.active = false;
      job.error = error.message;
      // An error in the middle of the stream leaves the request open.
      job.abort.abort();
    });
  }

  return { snapshot, start, startPull };
}
