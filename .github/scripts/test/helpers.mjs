// Runs the bot's scripts against a fake GitHub and a fake Telegram and returns what they did.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const scripts = path.dirname(here);
export const root = path.join(here, '../../..');

const body = (title) => `## Problem\nP\n\n---\nDecision: label\n\n<!-- factory-ru ${JSON.stringify({ title, summary: 'Суть.' })} -->\n\n<!-- factory-tg {"root":3} -->\n`;
export const PLAN = '## Implementation plan\nx';

// Undecided proposal #55, plan of #60 to approve, PR #57 (of #1) that passed QA, PR #58 (of #2) that changed old tests.
export function world(change = () => {}) {
  const db = {
    issues: [
      { number: 31, labels: ['factory-state'], body: '<!-- factory-state {} -->' },
      { number: 55, labels: ['feature-proposal'], title: 'Blue', body: body('Синяя кнопка') },
      { number: 60, labels: ['feature-proposal', 'accepted'], title: 'Plan', body: body('Большая задача'), comments: [PLAN] },
      { number: 1, labels: ['feature-proposal', 'accepted'], title: 'One', body: body('Первая') },
      { number: 2, labels: ['feature-proposal', 'accepted'], title: 'Two', body: body('Вторая') },
    ],
    prs: [
      { number: 57, headRefName: 'factory/issue-1', comments: ['## Browser QA: issues', '## Browser QA: pass (after rework round 1)'] },
      { number: 58, headRefName: 'factory/issue-2', comments: ['## Browser QA: pass\n\n⚠️ **Existing tests changed:** a.test.js'] },
    ],
    runs: [],
    files: { 'PRIVACY.md': 'new\n', 'TERMS.md': 'same\n' },
    gist: { 'PRIVACY.md': 'old\n', 'TERMS.md': 'same\n' },
  };
  db.issue = (n) => db.issues.find((i) => i.number === n);
  db.state = (state) => { db.issue(31).body = `<!-- factory-state ${JSON.stringify(state)} -->`; };
  change(db);
  return db;
}

// `script` is a file, or code that gets the module of `module` as `m`.
export async function run(script, { db = world(), updates = [], env = {}, module, prepare = () => {}, args: more = [], cwd, inHome } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bot-test-'));
  const files = { GH_DB: path.join(dir, 'db.json'), CALLS: path.join(dir, 'calls') };
  fs.writeFileSync(files.GH_DB, JSON.stringify(db));
  fs.writeFileSync(files.CALLS, '');
  // Files the script expects in its home folder.
  prepare(dir);
  const code = module && `import(${JSON.stringify(pathToFileURL(path.join(scripts, module)).href)}).then(async (m) => { ${script} })`;
  const args = ['--import', pathToFileURL(path.join(here, 'fake-telegram.mjs')).href, ...(module ? ['-e', code] : [script]), ...more];
  try {
    const { failed, out } = await new Promise((resolve) => {
      execFile(process.execPath, args, { cwd: inHome ? dir : cwd, env: { PATH: `${path.join(here, 'bin')}${path.delimiter}${process.env.PATH}`, HOME: dir, TMPDIR: dir, GITHUB_REPOSITORY: 'x/y',
        TELEGRAM_CHAT_ID: '1', TELEGRAM_BOT_TOKEN: 't', UPDATES: JSON.stringify(updates), ...files, ...env } }, (error, stdout, stderr) => resolve({ failed: error, out: stdout + stderr }));
    });
    if (failed) throw new Error(out);
    const calls = fs.readFileSync(files.CALLS, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
    const after = JSON.parse(fs.readFileSync(files.GH_DB, 'utf8'));
    return {
      out,
      tg: calls.filter((c) => c.tg),
      // Only what changes something.
      gh: calls.filter((c) => c.gh && !/^(\w+ (view|list)|api|label create)\b/.test(c.gh)).map((c) => c.gh),
      issue: (n) => after.issues.find((i) => i.number === n),
      pr: (n) => after.prs.find((p) => p.number === n),
      db: after,
      state: JSON.parse(after.issues[0].body.match(/<!-- factory-state (.*?) -->/s)[1]),
      gist: after.gist,
    };
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

let updateId = 0;
export const message = (text, { reply, from = 1, ...rest } = {}) => ({ update_id: ++updateId, message: { message_id: 7, from: { id: from }, chat: { id: from },
  ...(text ? { text } : {}), ...(reply ? { reply_to_message: { from: { is_bot: true }, text: reply } } : {}), ...rest } });
// `keyboard`: rows of callback data.
export const press = (data, { text = 'card', keyboard, source, from = 1 } = {}) => ({ update_id: ++updateId, callback_query: { id: 'q', from: { id: from }, data, message: {
  message_id: 5, chat: { id: from }, text, ...(source ? { reply_to_message: source } : {}),
  ...(keyboard ? { reply_markup: { inline_keyboard: keyboard.map((row) => row.map((d) => ({ text: d, callback_data: d }))) } } : {}) } } });

const listOf = (updates) => (Array.isArray(updates) ? updates : [updates]);
export const bot = (updates, options = {}) => run(path.join(scripts, 'factory-telegram.mjs'), { ...options, updates: listOf(updates) });
// The callback data of a message's buttons, by rows.
export const buttons = (call) => call.reply_markup?.inline_keyboard?.map((row) => row.map((b) => b.callback_data)) || [];
