// Fake Telegram for the bot's tests, loaded with --import: `UPDATES` holds the updates, each with an optional `at` (ms after
// the start); calls are appended to CALLS. TG_FAIL names a method that fails once, PINNED is the pinned message.
import fs from 'node:fs';

const start = Date.now();
let updates = JSON.parse(process.env.UPDATES || '[]');
let failing = process.env.TG_FAIL;
const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

globalThis.fetch = async (url, { body }) => {
  const method = url.split('/').pop();
  const payload = JSON.parse(body);
  let result = {};
  if (method === 'getUpdates') {
    if (payload.offset) updates = updates.filter((u) => u.update_id >= payload.offset);
    const end = Date.now() + (payload.timeout || 0) * 1000;
    const ready = () => updates.filter((u) => (u.at || 0) <= Date.now() - start).slice(0, payload.limit || 100);
    while (!ready().length && Date.now() < end) await sleep(20);
    result = ready();
  } else if (!/My/.test(method)) {
    fs.appendFileSync(process.env.CALLS, `${JSON.stringify({ tg: method, at: Date.now() - start, ...payload })}\n`);
    if (failing === method) { failing = ''; return { json: async () => ({ ok: false, description: 'boom' }) }; }
    result = method === 'getChat' ? { pinned_message: JSON.parse(process.env.PINNED || 'null') } : { message_id: 900 };
  }
  return { json: async () => ({ ok: true, result }) };
};
