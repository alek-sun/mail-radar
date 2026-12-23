// Screenshots for the README on made-up mail, with the interface in English: every request with mail data is answered with demo letters, so no real
// letter, address or calendar entry gets into a picture. Needs a running server (for the page and its static files).
//   cd /tmp/pw && node "<repo>/outputs/mail-dashboard/tools/readme-shots.mjs" [--base http://127.0.0.1:8765] [--out <repo>/docs/screenshots]
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(path.join(process.cwd(), 'noop.js'));
const { chromium } = require('playwright');
const arg = (name, fallback) => { const index = process.argv.indexOf(`--${name}`); return index > 0 ? process.argv[index + 1] : fallback; };
const here = path.dirname(fileURLToPath(import.meta.url));
const base = arg('base', 'http://127.0.0.1:8765');
const out = arg('out', path.resolve(here, '../../../docs/screenshots'));
fs.mkdirSync(out, { recursive: true });

const now = Date.now();
const at = (daysAgo, hour, minute = 0) => { const date = new Date(now - daysAgo * 864e5); date.setHours(hour, minute, 0, 0); return date.toISOString(); };
const day = offset => { const date = new Date(now + offset * 864e5); return date.toLocaleDateString('sv-SE'); };
let n = 0;
const letter = (fields) => ({ id: `demo${String(++n).padStart(6, '0')}`, threadId: `demo${n}`, categoryVersion: 2, events: [], viewUrl: 'https://mail.google.com/', isRead: true, isNew: false, canReply: false, ...fields });
const messages = [
  letter({ senderName: 'Mary Collins', subject: 'Call about the slides', date: at(0, 9, 12), headline: 'Call to polish the talk slides', summary: 'Mary suggests a call tomorrow at 12:00 or 16:30 to go through the third section of the slides together, which she finds too long.', category: 'appointments', events: [{ date: day(1), time: '12:00', title: 'Call with Mary about the slides', kind: 'meeting', location: '' }], canReply: true, isRead: false, isNew: true }),
  letter({ senderName: 'Möbelhaus Eiche', subject: 'Ihre Bestellung', date: at(0, 8, 40), headline: 'Swap the table or wait for delivery', summary: 'The oak table is available from 3 February. You can switch to walnut, available now, or wait for the original. A reply is needed.', category: 'finance', canReply: true, isRead: false, isNew: true }),
  letter({ senderName: 'Riverside Clinic', subject: 'Appointment reminder', date: at(0, 7, 55), headline: 'GP appointment on Thursday', summary: 'Appointment with the GP on Thursday at 10:30, room 214. Bring your ID and insurance card and come 10 minutes early.', category: 'appointments', events: [{ date: day(4), time: '10:30', title: 'GP appointment', kind: 'appointment', location: 'Room 214' }] }),
  letter({ senderName: 'Google', subject: 'Security alert', date: at(1, 22, 5), headline: 'New sign-in from a Mac', summary: 'Your Google account was signed in on a new Mac in Berlin. If it was not you, change your password.', category: 'security' }),
  letter({ senderName: 'City Energy', subject: 'December bill', date: at(1, 14, 20), headline: 'Electricity bill: €48.20', summary: 'The December bill is €48.20, due by the 28th. Autopay is not set up.', category: 'finance', events: [{ date: day(7), title: 'Pay the electricity bill', kind: 'deadline', location: '' }] }),
  letter({ senderName: 'Alex Smith', subject: 'Flat keys', date: at(1, 11, 2), headline: 'Picking up the flat keys', summary: 'Alex will leave the keys with the concierge on Friday after 18:00 and asks you to confirm that works.', category: 'appointments', events: [{ date: day(5), time: '18:00', title: 'Pick up the keys from the concierge', kind: 'reminder', location: '' }], canReply: true }),
  letter({ senderName: 'Deutsche Bahn', subject: 'Ihre Reise', date: at(2, 16, 45), headline: 'Train ticket Berlin — Munich', summary: 'ICE 1007 leaves on the 29th at 07:34 from Hauptbahnhof, coach 8, seat 45.', category: 'appointments', events: [{ date: day(9), time: '07:34', title: 'Train to Munich', kind: 'travel', location: 'Berlin Hbf' }] }),
  letter({ senderName: 'University', subject: 'Exam', date: at(3, 10, 0), headline: 'Statistics exam moved', summary: 'The statistics exam moved to 14 January, 9:00, room 3.12. Register by 5 January.', category: 'appointments', events: [{ date: day(25), time: '09:00', title: 'Statistics exam', kind: 'deadline', location: 'Room 3.12' }] }),
  letter({ senderName: 'Parcel24', subject: 'Delivery', date: at(3, 9, 15), headline: 'Parcel arrives on Wednesday', summary: 'Order #4821 will be delivered on Wednesday between 10 and 14. If nobody is home, it goes to a neighbour.', category: 'other' })
];
const hiddenMessages = Array.from({ length: 6 }, (_, i) => letter({ senderName: 'Shop', subject: 'Receipt', date: at(5 + i, 12), headline: `Receipt for order #${310 + i}`, summary: 'Payment went through, the receipt is attached.', category: 'finance' }));
const customCategories = [
  { id: 'c1', name: 'Home & bills', keyword: 'home and bills', description: 'Utility bills, rent, the building management.', icon: 'home', status: 'ready', error: '', total: 9, decided: 9, ids: [messages[1].id, messages[4].id, messages[5].id] },
  { id: 'c2', name: 'Trips', keyword: 'trips', description: 'Tickets, hotels, bookings.', icon: 'suitcase', status: 'ready', error: '', total: 9, decided: 9, ids: [messages[6].id] }
];
const mail = { messages, hiddenMessages, marketingMessages: [], trashedMessages: [], newMessageIds: messages.filter(m => m.isNew).map(m => m.id), customCategories, lastRefreshAt: now - 7 * 60_000, truncated: false };
const status = { configured: true, connected: true, canModifyGmail: true, canUseCalendar: true, needsReauth: false, emailAddress: 'anna@example.com', available: true, modelReady: true, modelName: 'qwen3.5:4b', lastRefreshAt: mail.lastRefreshAt, accounts: [{ id: 'main', email: 'anna@example.com', needsReauth: false, newCount: 2 }, { id: 'work', email: 'work@anna.example', needsReauth: false, newCount: 0 }], accountId: 'main' };
const draft = { draft: 'Здравствуйте!\n\nЛучше подожду дубовый стол, замена на орех не нужна.', translation: 'Guten Tag,\n\nich warte lieber auf den Eichentisch, ein Nussbaum-Ersatz ist nicht nötig.', language: 'немецкий', to: 'Möbelhaus Eiche <info@moebel.example>', subject: 'Re: Ihre Bestellung', suggestions: ['Можно ли доставить стол сразу 3 февраля?', 'Нужна ли предоплата за ожидание?'], suggestionsTranslation: ['Kann der Tisch direkt am 3. Februar geliefert werden?', 'Ist für die Wartezeit eine Anzahlung nötig?'] };

const details = { summary: 'The clinic reminds you of your GP appointment on Thursday at 10:30 in room 214. If plans change, you can move it by phone or by replying to this email.', points: ['The visit takes about 20 minutes.', 'The doctor will go through your test results on the spot.'], actions: ['Bring your ID and insurance card', 'Come 10 minutes before the appointment'], places: ['Room 214'], attachments: [{ id: 'a1', name: 'Patient leaflet.pdf', type: 'application/pdf', size: 184_000 }] };
const original = { text: 'Dear Anna,\n\nPlease confirm your appointment: \u0001Confirm appointment\u0002https://clinic.example/confirm?id=1\u0003 or \u0001cancel\u0002https://clinic.example/cancel\u0003. Website: www.clinic.example.\n\nThis is a reminder of your GP appointment on Thursday at 10:30, room 214.\nPlease bring your ID and insurance card and arrive 10 minutes early.\n\nIf your plans change, call us or reply to this email.\n\nRiverside Clinic', truncated: false };
const owlFacts = ['Most mail arrives on Mondays between 9 and 11.', '34 emails this week, 9 of them important.', 'City Energy writes most often: 6 emails this month.'];
const card = index => `.card[data-message-id="${messages[index].id}"]`;

// Each shot: page size, theme, what to do on the page, and what to cut out (a selector, padded), or the whole viewport.
const shots = [
  { name: 'overview-light.png', width: 1440, height: 1000, scheme: 'light' },
  { name: 'overview-dark.png', width: 1440, height: 1000, scheme: 'dark', busy: true },
  { name: 'classic.png', width: 1440, height: 1000, scheme: 'light', style: 'classic' },
  { name: 'phone.png', width: 390, height: 844, scheme: 'light', touch: true },
  { name: 'quick-reply.png', width: 1440, height: 1000, scheme: 'light', clip: '.reply-popover', pad: 1,
    act: async page => { await page.locator(`${card(1)} .mail-reply-local`).click(); await page.waitForTimeout(1_200); } },
  { name: 'details.png', width: 1440, height: 1800, scheme: 'light', clip: card(2), pad: 6,
    act: async page => {
      await page.locator(card(2)).click({ position: { x: 300, y: 40 } });
      await page.waitForSelector(`${card(2)} .details-original-toggle`);
      await page.locator(`${card(2)} .details-original-toggle`).click();
      await page.waitForTimeout(800);
    } },
  { name: 'calendar.png', width: 1440, height: 1500, scheme: 'light', clip: ['text=Upcoming events', '.calendar-form'], pad: 16,
    act: async page => { await page.getByText('Add to calendar').first().click(); await page.waitForTimeout(700); } },
  { name: 'owl.png', width: 1440, height: 1000, scheme: 'light', clip: ['#progress', '.owl-bubble'], pad: 8, css: 'main > header, body > header, .page > header { visibility: hidden; }',
    act: async page => {
      // A click on the owl: she does a trick and tells a fact; clicked until the fact is one about the mail.
      for (let i = 0; i < 12; i++) {
        await page.locator('.owl-scene').click({ position: { x: 125, y: 70 }, force: true });
        await page.waitForTimeout(700);
        const text = await page.locator('.owl-bubble').last().textContent().catch(() => '');
        if (owlFacts.includes(text)) break;
        await page.waitForTimeout(800);
      }
      await page.waitForTimeout(1_100);
    } },
  { name: 'settings.png', width: 1440, height: 1100, scheme: 'light', clip: '#more-menu > :not(summary)', pad: 1,
    act: async page => {
      await page.locator('#more-menu > summary').click();
      await page.locator('#more-menu details > summary', { hasText: 'Owl' }).first().click();
      await page.waitForTimeout(900);
    } }
];
const only = arg('only', '');
const browser = await chromium.launch();
for (const shot of shots.filter(item => !only || item.name.startsWith(only))) {
  const context = await browser.newContext({ viewport: { width: shot.width, height: shot.height }, colorScheme: shot.scheme, deviceScaleFactor: 2, hasTouch: Boolean(shot.touch), isMobile: Boolean(shot.touch) });
  const page = await context.newPage();
  page.on('pageerror', error => console.log('page error:', error.message));
  await page.addInitScript(style => { localStorage.setItem('mailRadar.styleVariant', style); localStorage.setItem('mailRadar.lang', 'en'); HTMLMediaElement.prototype.play = () => Promise.resolve(); }, shot.style || 'mono');
  // The catch-all first: Playwright asks the last registered route first. Nothing real is read or changed.
  await page.route('**/api/**', route => route.fulfill({ json: { ok: true } }));
  await page.route('**/api/settings', async route => { if (route.request().method() !== 'GET') return route.fulfill({ json: { ok: true } }); const real = await (await route.fetch()).json(); route.fulfill({ json: { ...real, categoryOrder: [], hiddenCategories: [], modelName: 'qwen3.5:4b' } }); });
  await page.route('**/api/status', route => route.fulfill({ json: status }));
  await page.route('**/api/messages', route => route.fulfill({ json: mail }));
  await page.route('**/api/calendar/match', route => route.fulfill({ json: { status: 'ok', matches: {} } }));
  await page.route('**/api/owl-mail-facts*', route => route.fulfill({ json: { facts: owlFacts, day: day(0) } }));
  await page.route('**/api/progress', route => route.fulfill({ json: shot.busy
    ? { active: true, phase: 'analyzing', status: 'Анализирую полные тексты писем…', percent: 45, total: 100, loaded: 45, analyzed: 45, newMailTotal: 3 }
    : { active: false, phase: 'complete', percent: 100, lastUpdated: mail.lastRefreshAt, prefetch: { running: false } } }));
  await page.route(/\/api\/messages\/[^/]+\/reply-draft/, route => route.fulfill({ json: draft }));
  await page.route(/\/api\/messages\/[^/]+\/details/, route => route.fulfill({ json: details }));
  await page.route(/\/api\/messages\/[^/]+\/original/, route => route.fulfill({ json: original }));
  await page.goto(base);
  await page.waitForTimeout(2_500);
  // Only made-up mail may get into a picture: if any card is not a demo letter, the mocks did not work — stop.
  const real = await page.$$eval('.card[data-message-id]', cards => cards.filter(card => !card.dataset.messageId.startsWith('demo')).length);
  if (real) throw new Error(`${real} cards are not demo letters: the request mocks did not apply, nothing was saved`);
  if (shot.css) await page.addStyleTag({ content: shot.css });
  await shot.act?.(page);
  if (!shot.act) await page.mouse.move(1, 1);
  let clip;
  if (shot.clip) {
    // Several selectors: the box that holds them all (the owl's strip with her bubble above it).
    const boxes = await Promise.all([shot.clip].flat().map(selector => page.locator(selector).last().boundingBox()));
    const pad = shot.pad || 0;
    const left = Math.max(0, Math.min(...boxes.map(box => box.x)) - pad);
    const top = Math.max(0, Math.min(...boxes.map(box => box.y)) - pad);
    const right = Math.max(...boxes.map(box => box.x + box.width)) + pad;
    const bottom = Math.max(...boxes.map(box => box.y + box.height)) + pad;
    clip = { x: left, y: top, width: right - left, height: bottom - top };
  }
  await page.screenshot({ path: path.join(out, shot.name), clip });
  console.log('saved', shot.name);
  await context.close();
}
await browser.close();
