// Random sync test for Mail Radar: a faithful mock server (inbox, archive, trash, marketing; one mail operation at a
// time, 409 for the others, random delays, list snapshots that can come back stale) and random user actions — trash,
// archive, return from «Архив» and «Удалённые», «Отменить», one sender's letters and «Архивировать эти», tab switches, ends of a
// check. At the end the page must match the server:
// the same letters in «Все» and «Архив», right counters, no dimmed leftovers, no error in the message bar.
// Only GET goes to the real server (read-only); every change is mocked. Needs Playwright in /tmp/pw (see CLAUDE.md).
// Run: cd /tmp/pw && SEED=1 STEPS=60 node "<repo>/outputs/mail-dashboard/tools/sync-fuzz.mjs"
// BATCH=36 first archives 36 letters of one sender with «Архивировать эти» and brings them back with «Отменить» (add STEPS=0 for
// only that).

import { createRequire } from 'node:module';
import path from 'node:path';
// Playwright lives in /tmp/pw, not in the project: resolve it from the current directory.
const { chromium } = createRequire(path.join(process.cwd(), 'noop.js'))('playwright');
const seed = Number(process.env.SEED || 1), steps = Number(process.env.STEPS || 60), batch = Number(process.env.BATCH || 0);
let r = seed; const rnd = () => (r = (r * 1103515245 + 12345) % 2147483648) / 2147483648;
const pick = a => a[Math.floor(rnd() * a.length)];
const sleep = ms => new Promise(res => setTimeout(res, ms));
const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1440, height: 1000 } });
const errors = []; p.on('pageerror', e => errors.push('pageerror: ' + e.message));
await p.addInitScript(() => { localStorage.setItem('mailRadar.styleVariant', 'mono'); HTMLMediaElement.prototype.play = () => Promise.resolve(); });
await p.route('**/api/**', x => x.request().method() === 'GET' ? x.continue() : x.fulfill({ json: { ok: true } }));
await p.route('**/api/owl-mail-facts*', x => x.fulfill({ json: { facts: [] } }));
const real = await (await fetch('http://127.0.0.1:8765/api/messages')).json();
// Four made-up senders, so that each has several letters; the batch is made of copies of the first letter.
const copies = Array.from({ length: batch }, (_, i) => ({ ...real.messages[0], id: `${real.messages[0].id}-batch${i}`, events: [], senderName: 'Sender batch' }));
await p.route(/-batch\d+\/(details|original)/, x => x.fulfill({ status: 404, json: { error: '' } }));
const S = { inbox: [...real.messages.map((m, i) => ({ ...m, isRead: i % 3 !== 0, senderName: `Sender ${i % 4}` })), ...copies], hidden: [], marketing: real.marketingMessages.slice(0, 5), trash: new Map() };
const view = () => ({ messages: [...S.inbox].sort((a, b) => b.date.localeCompare(a.date)), hiddenMessages: [...S.hidden].sort((a, b) => b.date.localeCompare(a.date)), marketingMessages: S.marketing,
  trashedMessages: [...S.trash.values()].map(t => ({ ...t.m, trashedAt: t.at, trashedFrom: t.from === 'inbox' ? 'messages' : t.from })).sort((a, b) => b.trashedAt.localeCompare(a.trashedAt)) });
let busy = false, inFlight = 0, lastActivity = Date.now(); const serverLog = [];
let progressActive = false, lastUpdated = 5;
await p.route('**/api/progress', x => x.fulfill({ json: { active: progressActive, phase: progressActive ? 'fetch' : 'complete', percent: progressActive ? 50 : 100, lastUpdated } }));
await p.route('**/api/messages', async x => {
  if (x.request().method() !== 'GET') return x.continue();
  lastActivity = Date.now(); const snap = view(); inFlight++; await sleep(200 + rnd() * 1300); inFlight--;
  await x.fulfill({ json: { ...snap, newMessageIds: [], customCategories: real.customCategories, lastRefreshAt: real.lastRefreshAt } });
});
const take = (list, id) => { const i = list.findIndex(m => m.id === id); return i < 0 ? null : list.splice(i, 1)[0]; };
await p.route(/\/api\/messages\/[^/]+\/(hide|trash|untrash|restore)$/, async x => {
  lastActivity = Date.now();
  const [, rawId, op] = x.request().url().match(/messages\/([^/]+)\/(\w+)$/); const id = decodeURIComponent(rawId);
  if (busy) return x.fulfill({ status: 409, json: { error: 'Дождитесь завершения текущей операции и повторите попытку.' } });
  busy = true; inFlight++; await sleep(150 + rnd() * 900); busy = false; inFlight--;
  let status = 200, error = '';
  if (op === 'hide') { const m = take(S.inbox, id) || take(S.marketing, id); if (m) S.hidden.push(m); else { status = 404; error = 'Письмо не найдено.'; } }
  if (op === 'trash') { const inbox = take(S.inbox, id), mk = !inbox && take(S.marketing, id), hid = !inbox && !mk && take(S.hidden, id); const m = inbox || mk || hid; if (m) S.trash.set(id, { m, from: inbox ? 'inbox' : mk ? 'marketing' : 'hidden', at: new Date().toISOString() }); }
  if (op === 'untrash') { const t = S.trash.get(id); if (!t) { status = 404; error = 'Письмо уже нельзя вернуть из корзины здесь: откройте корзину Gmail.'; } else { S.trash.delete(id); (t.from === 'hidden' ? S.hidden : t.from === 'marketing' ? S.marketing : S.inbox).push(t.m); } }
  if (op === 'restore') { const m = take(S.hidden, id); if (m) S.inbox.push(m); else if (!S.inbox.some(x => x.id === id)) { status = 404; error = 'Письмо больше не находится в архиве.'; } }
  serverLog.push(`${op}:${id.slice(-4)}${status !== 200 ? '!' + status : ''}`);
  await x.fulfill({ status, json: status === 200 ? { ok: true, ...view() } : { error } });
});
// Marking read: like the real server, only for letters it still lists (a letter in the trash answers 404).
await p.route(/\/api\/messages\/[^/]+\/read-status$/, async x => {
  const id = decodeURIComponent(x.request().url().match(/messages\/([^/]+)\//)[1]);
  if (busy) return x.fulfill({ status: 409, json: { error: 'Дождитесь завершения текущей операции и повторите попытку.' } });
  lastActivity = Date.now();
  const m = [...S.inbox, ...S.hidden, ...S.marketing].find(item => item.id === id);
  if (!m) { serverLog.push(`read:${id.slice(-4)}!404`); return x.fulfill({ status: 404, json: { error: 'Письмо не найдено в Mail Radar.' } }); }
  m.isRead = JSON.parse(x.request().postData() || '{}').isRead;
  await x.fulfill({ json: { ok: true, isRead: m.isRead } });
});
await p.goto('http://127.0.0.1:8765/'); await sleep(2500);
const actions = []; const problems = [];
const settle = async () => { await sleep(600); for (let i = 0; i < 240 && (inFlight || busy || Date.now() - lastActivity < 4000); i++) await sleep(500); await sleep(1500); };
if (batch) {
  await p.evaluate(() => [...document.querySelectorAll('button.mail-sender')].find(button => button.textContent === 'Sender batch').click()); await sleep(300);
  const shown = await p.$$eval('#cards .card', list => list.length);
  if (shown !== batch) problems.push(`batch: ${shown} letters shown, not ${batch}`);
  await p.click('#archive-sender'); await settle();
  if (S.hidden.filter(m => m.senderName === 'Sender batch').length !== batch) problems.push('batch: not every letter reached the archive');
  // The notice is up for 6 s, less than the wait above: the toast node keeps its button, which is all this needs.
  await p.evaluate(() => document.querySelector('#toast .toast-action')?.click()); await settle();
  if (S.inbox.filter(m => m.senderName === 'Sender batch').length !== batch) problems.push('batch: «Отменить» did not bring every letter back');
  actions.push(`batch:${batch}`);
}
for (let i = 0; i < steps; i++) {
  if (rnd() < 0.15) {
    const act = rnd();
    // Inside the filter: archive all of them, or leave it with Escape or ×. Outside: open a random sender.
    const done = await p.evaluate(([value, place]) => {
      const seen = element => Boolean(element?.getClientRects().length) && !element.disabled;
      const archive = document.querySelector('#archive-sender'), clear = document.querySelector('#sender-clear');
      if (seen(archive) && value < 0.6) { archive.click(); return 'archive-these'; }
      if (seen(clear)) { if (value < 0.8) { clear.click(); return 'sender-x'; } document.activeElement?.blur(); return 'sender-esc'; }
      const names = [...document.querySelectorAll('#cards .card:not(.is-out) button.mail-sender')];
      if (!names.length) return '';
      names[Math.floor(place * names.length)].click(); return 'sender';
    }, [act, rnd()]);
    if (done === 'sender-esc') await p.keyboard.press('Escape');
    if (done) actions.push(done);
    await sleep(60 + rnd() * 700);
    continue;
  }
  const roll = rnd();
  const tab = await p.evaluate(() => document.querySelector('.category-tab[aria-selected="true"]')?.dataset.category);
  if (roll < 0.35 || roll < 0.6) {
    const kind = roll < 0.35 ? 'Meta+Backspace' : 'Meta+BracketRight';
    const ok = await p.evaluate(k => { const cs = [...document.querySelectorAll('#cards .card[data-message-id]:not(.is-out)')]; if (!cs.length) return false; const f = document.activeElement?.closest?.('.card:not(.is-out)'); if (!f || Math.random() < 0.3) cs[Math.floor(Math.random() * Math.min(cs.length, 6))].focus({ preventScroll: true }); return true; }, kind);
    if (ok) { await p.keyboard.press(kind); actions.push(`${tab}:${kind === 'Meta+Backspace' ? 'trash' : tab === 'archive' ? 'restore' : tab === 'trash' ? 'untrash' : 'archive'}`); }
  } else if (roll < 0.72) {
    const btn = await p.$('#toast.is-visible .toast-action');
    if (btn) { await btn.click().catch(() => {}); actions.push('undo'); }
  } else if (roll < 0.88) {
    const t = pick(['all', 'archive', 'all', 'trash']); await p.click(`[data-category="${t}"]`).catch(() => {}); actions.push('tab:' + t);
  } else {
    progressActive = true; await sleep(1700); progressActive = false; lastUpdated++; actions.push('check');
  }
  await sleep(rnd() < 0.6 ? 60 + rnd() * 250 : 400 + rnd() * 900);
}
// Let everything settle: all requests answered, retries done, batches folded.
await settle();
if (await p.$('#sender-filter:not(.hidden)')) await p.click('#sender-clear');
const ui = async tab => { await p.click(`[data-category="${tab}"]`); await sleep(700); return p.evaluate(() => ({ ids: [...document.querySelectorAll('#cards .card[data-message-id]')].map(c => c.dataset.messageId), out: document.querySelectorAll('#cards .card.is-out').length, count: document.querySelector('.category-tab[aria-selected="true"] .category-count')?.dataset.value })); };
const all = await ui('all'), arch = await ui('archive'), bin = await ui('trash');
const v = view();
const cmp = (name, got, want) => { const g = new Set(got), w = new Set(want); const missing = want.filter(x => !g.has(x)), extra = got.filter(x => !w.has(x)); if (missing.length || extra.length) problems.push(`${name}: missing ${missing.map(x => x.slice(-4))} extra ${extra.map(x => x.slice(-4))}`); if (g.size !== got.length) problems.push(`${name}: duplicate cards`); };
cmp('Все', all.ids, v.messages.map(m => m.id)); cmp('Архив', arch.ids, v.hiddenMessages.map(m => m.id)); cmp('Удалённые', bin.ids, v.trashedMessages.map(m => m.id));
if (Number(bin.count || 0) !== v.trashedMessages.length) problems.push(`count Удалённые ${bin.count} != ${v.trashedMessages.length}`);
if (Number(all.count) !== v.messages.length) problems.push(`count Все ${all.count} != ${v.messages.length}`);
if (Number(arch.count || 0) !== v.hiddenMessages.length) problems.push(`count Архив ${arch.count} != ${v.hiddenMessages.length}`);
if (all.out || arch.out || bin.out) problems.push(`stuck dimmed cards ${all.out}/${arch.out}/${bin.out}`);
const msg = await p.$eval('#message', e => e.textContent); if (msg) problems.push('message bar: ' + msg);
const notFound = serverLog.filter(entry => entry.includes('!404')); if (notFound.length) problems.push('server answered 404: ' + notFound.join(' '));
console.log(`seed ${seed}: ${problems.length || errors.length ? 'FAIL' : 'ok'} (${actions.length} actions, server ${serverLog.length} ops)`);
if (problems.length || errors.length) { console.log(' actions:', actions.join(' ')); console.log(' server:', serverLog.join(' ')); console.log(' ' + [...problems, ...errors].join('\n ')); }
await b.close();
