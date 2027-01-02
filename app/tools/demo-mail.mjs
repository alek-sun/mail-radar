// Made-up mail and request mocks for Playwright: every request with mail data is answered with demo letters, so no real
// letter, address or calendar entry gets into a page or a picture. Used by readme-shots.mjs and by the factory QA agent.
//   import { openDemo, letter, demoMail } from '<repo>/app/tools/demo-mail.mjs';
//   const page = await openDemo(browser, { width: 1440, mail: { ...demoMail, trashedMessages: [letter({ … })] } });

import { hideEvent, showEvent } from '../calendar-events.js';
import { feedbackStore, isRejected, rateText } from '../feedback.js';
import { cleanAddress, hideCategoryTabs, mutedFilter } from '../mail-helpers.js';

const now = Date.now();
export const at = (daysAgo, hour, minute = 0) => { const date = new Date(now - daysAgo * 864e5); date.setHours(hour, minute, 0, 0); return date.toISOString(); };
export const day = offset => { const date = new Date(now + offset * 864e5); return date.toLocaleDateString('sv-SE'); };
// The clinic's letter names the weekday of its event, four days from today.
const visitDay = new Date(now + 4 * 864e5).toLocaleDateString('en-US', { weekday: 'long' });
let n = 0;
// Ids start with "demo": assertDemo() relies on it. signInCode: '482913' shows «Скопировать код» (the server finds the code).
// ibans: ['DE89…'] shows «Скопировать IBAN» in the details (the server finds the numbers).
// attach: true shows the paperclip; the demo details have one attachment, so an opened letter gets it too.
export const letter = (fields) => ({ id: `demo${String(++n).padStart(6, '0')}`, threadId: `demo${n}`, categoryVersion: 2, events: [], viewUrl: 'https://mail.google.com/', isRead: true, isNew: false, canReply: false, senderEmail: `${String(fields.senderName || 'sender').toLowerCase().replace(/[^a-z0-9]+/g, '.')}@example.com`, ...fields });

export const messages = [
  letter({ senderName: 'Mary Collins', subject: 'Call about the slides', date: at(0, 9, 12), headline: 'Call to polish the talk slides', summary: 'Mary suggests a call tomorrow at 12:00 or 16:30 to go through the third section of the slides together, which she finds too long.', category: 'appointments', events: [{ date: day(1), time: '12:00', title: 'Call with Mary about the slides', kind: 'meeting', location: '' }], canReply: true, isRead: false, isNew: true }),
  letter({ senderName: 'Möbelhaus Eiche', subject: 'Ihre Bestellung', date: at(0, 8, 40), headline: 'Swap the table or wait for delivery', summary: 'The oak table is available from 3 February. You can switch to walnut, available now, or wait for the original. A reply is needed.', category: 'finance', canReply: true, isRead: false, isNew: true }),
  letter({ senderName: 'Riverside Clinic', subject: 'Appointment reminder', date: at(0, 7, 55), headline: 'GP appointment on ' + visitDay, summary: 'Appointment with the GP on ' + visitDay + ' at 10:30, room 214. Bring your ID and insurance card and come 10 minutes early.', category: 'appointments', events: [{ date: day(4), time: '10:30', title: 'GP appointment', kind: 'appointment', location: 'Room 214' }] }),
  letter({ senderName: 'Google', subject: 'Security alert', date: at(1, 22, 5), headline: 'New sign-in from a Mac', summary: 'Your Google account was signed in on a new Mac in Berlin. If it was not you, change your password.', category: 'security' }),
  letter({ senderName: 'City Energy', subject: 'December bill', date: at(1, 14, 20), headline: 'Electricity bill: €48.20', summary: 'The December bill is €48.20, due by the 28th. Autopay is not set up.', category: 'finance', ibans: ['DE89370400440532013000'], events: [{ date: day(7), title: 'Pay the electricity bill', kind: 'deadline', location: '' }] }),
  letter({ senderName: 'Alex Smith', subject: 'Flat keys', date: at(1, 11, 2), headline: 'Picking up the flat keys', summary: 'Alex will leave the keys with the concierge on Friday after 18:00 and asks you to confirm that works.', category: 'appointments', events: [{ date: day(5), time: '18:00', title: 'Pick up the keys from the concierge', kind: 'reminder', location: '' }], canReply: true }),
  letter({ senderName: 'Deutsche Bahn', subject: 'Ihre Reise', date: at(2, 16, 45), headline: 'Train ticket Berlin — Munich', summary: 'ICE 1007 leaves on the 29th at 07:34 from Hauptbahnhof, coach 8, seat 45.', category: 'appointments', attach: true,events: [{ date: day(9), time: '07:34', title: 'Train to Munich', kind: 'travel', location: 'Berlin Hbf' }] }),
  letter({ senderName: 'University', subject: 'Exam', date: at(3, 10, 0), headline: 'Statistics exam moved', summary: 'The statistics exam moved to 14 January, 9:00, room 3.12. Register by 5 January.', category: 'appointments', events: [{ date: day(25), time: '09:00', title: 'Statistics exam', kind: 'deadline', location: 'Room 3.12' }] }),
  letter({ senderName: 'Parcel24', subject: 'Delivery', date: at(3, 9, 15), headline: 'Parcel arrives on Wednesday', summary: 'Order #4821 will be delivered on Wednesday between 10 and 14. If nobody is home, it goes to a neighbour.', category: 'other' })
];
export const hiddenMessages = Array.from({ length: 6 }, (_, i) => letter({ senderName: 'Shop', subject: 'Receipt', date: at(5 + i, 12), headline: `Receipt for order #${310 + i}`, summary: 'Payment went through, the receipt is attached.', category: 'finance', attach: true }));
export const customCategories = [
  { id: 'c1', name: 'Home & bills', keyword: 'home and bills', description: 'Utility bills, rent, the building management.', icon: 'home', status: 'ready', error: '', total: 9, decided: 9, ids: [messages[1].id, messages[4].id, messages[5].id] },
  { id: 'c2', name: 'Trips', keyword: 'trips', description: 'Tickets, hotels, bookings.', icon: 'suitcase', status: 'ready', error: '', total: 9, decided: 9, ids: [messages[6].id] }
];
export const demoMail = { messages, hiddenMessages, marketingMessages: [], trashedMessages: [], newMessageIds: messages.filter(m => m.isNew).map(m => m.id), customCategories, lastRefreshAt: now - 7 * 60_000, truncated: false };
export const demoStatus = { configured: true, redirectUri: 'http://localhost:8765/oauth2callback', method: 'google', connected: true, canModifyGmail: true, canUseCalendar: true, needsReauth: false, emailAddress: 'anna@example.com', available: true, modelReady: true, modelName: 'qwen3.5:4b', lastRefreshAt: demoMail.lastRefreshAt, accounts: [{ id: 'main', email: 'anna@example.com', method: 'google', needsReauth: false, newCount: 2 }, { id: 'work', email: 'work@anna.example', method: 'password', needsReauth: false, newCount: 0 }], accountId: 'main' };
// The first start: how to connect Gmail. With configured: true a Google key is saved already. Use it with empty lists in `mail`.
export const chooserStatus = { ...demoStatus, configured: false, method: '', connected: false, canModifyGmail: false, canUseCalendar: false, emailAddress: '', accounts: [], accountId: '' };
export const noMail = { messages: [], hiddenMessages: [], marketingMessages: [], trashedMessages: [], newMessageIds: [], customCategories: [], lastRefreshAt: 0, truncated: false };
// The open account is connected with an app password: no calendar marks. needsReauth: true — Google refuses the password.
export const passwordStatus = { ...demoStatus, method: 'password', canUseCalendar: false, accounts: [{ ...demoStatus.accounts[0], method: 'password' }] };
export const draft = { draft: 'Здравствуйте!\n\nЛучше подожду дубовый стол, замена на орех не нужна.', translation: 'Guten Tag,\n\nich warte lieber auf den Eichentisch, ein Nussbaum-Ersatz ist nicht nötig.', language: 'немецкий', to: 'Möbelhaus Eiche <info@moebel.example>', subject: 'Re: Ihre Bestellung', suggestions: ['Можно ли доставить стол сразу 3 февраля?', 'Нужна ли предоплата за ожидание?'], suggestionsTranslation: ['Kann der Tisch direkt am 3. Februar geliefert werden?', 'Ist für die Wartezeit eine Anzahlung nötig?'] };
export const details = { summary: 'The clinic reminds you of your GP appointment on ' + visitDay + ' at 10:30 in room 214. If plans change, you can move it by phone or by replying to this email.', points: ['The visit takes about 20 minutes.', 'The doctor will go through your test results on the spot.'], actions: ['Bring your ID and insurance card', 'Come 10 minutes before the appointment'], places: ['Room 214'], attachments: [{ id: 'a1', name: 'Patient leaflet.pdf', type: 'application/pdf', size: 184_000 }] };
export const original = { text: 'Dear Anna,\n\nPlease confirm your appointment: \u0001Confirm appointment\u0002https://clinic.example/confirm?id=1\u0003 or \u0001cancel\u0002https://clinic.example/cancel\u0003. Website: www.clinic.example.\n\nThis is a reminder of your GP appointment on ' + visitDay + ' at 10:30, room 214.\nPlease bring your ID and insurance card and arrive 10 minutes early.\n\nIf your plans change, call us or reply to this email.\n\nRiverside Clinic', truncated: false };
// «Почта на этой неделе»: the days of the current week up to today.
const monday = -((new Date(now).getDay() + 6) % 7);
const mailMinutes = [42, 31, 55, 18, 27, 0, 9];
export const mailTime = { today: day(0), total: mailMinutes.slice(0, 1 - monday).reduce((sum, value) => sum + value, 0), days: mailMinutes.map((minutes, index) => ({ date: day(monday + index), minutes: index <= -monday ? minutes : null })) };
// In a Russian page everything the model writes is Russian, as from the server; other languages show the English set.
export const owlFacts = ['Most mail arrives on Mondays between 9 and 11.', '34 emails this week, 9 of them important.', 'City Energy writes most often: 6 emails this month.'];
const owlFactsRu = ['Больше всего писем приходит по понедельникам, с 9 до 11.', 'За эту неделю пришло 34 письма, важных из них 9.', 'Чаще всех пишет City Energy: 6 писем за месяц.'];
// The rest of what the model writes for the owl: facts about owls and a line.
const owlStories = [
  ['hunting', 'A barn owl can catch a vole in complete darkness, by sound alone.', 'Сипуха ловит полёвку в полной темноте, только на слух.'],
  ['home', 'Burrowing owls move into holes that prairie dogs have left.', 'Кроличий сыч селится в норах, которые бросили луговые собачки.'],
  ['voice', 'Young tawny owls beg for food with a hoarse, wheezy call.', 'Птенцы серой неясыти просят еду хриплым, сиплым криком.'],
  ['family', 'Snowy owls lay more eggs in the years with many lemmings.', 'Белая сова откладывает больше яиц в годы, когда много леммингов.']
];
const owlSays = ['The envelopes are sorted, the tea is cold, the mouse is pleased. A normal day.', 'Конверты разложены, чай остыл, мышь довольна. Обычный день.'];
// «Этот день»: three of the six are shown, the rest take the places of the disliked ones. «Перегенерировать» gives the other set.
const dayFact = ([year, topic, text, country = '']) => ({ year, topic, text, country });
export const dayFactSets = [[
  [1905, 'music', 'The first public concert in the new town hall', 'gb'], [1923, 'photo', 'An exhibition of early colour photographs opens'],
  [1958, 'tech', 'Engineers present a desktop calculating machine'], [1889, 'language', 'A pocket dictionary of dialects is printed'],
  [1971, 'film', 'A short animated film wins its first prize'], [1934, 'art', 'A small museum of modern sculpture is founded']
], [
  [1967, 'books', 'A library lends its millionth volume', 'gb'], [1912, 'science', 'Astronomers publish a new map of the Moon'], [1983, 'tech', 'A magazine prints its first game listing']
]].map(set => set.map(dayFact));
const dayFactSetsRu = [[
  [1905, 'music', 'В новой ратуше прошёл первый публичный концерт', 'ru'], [1923, 'photo', 'Открылась выставка ранних цветных фотографий'],
  [1958, 'tech', 'Инженеры показали настольную счётную машину'], [1889, 'language', 'Напечатан карманный словарь диалектов'],
  [1971, 'film', 'Короткий мультфильм получил свою первую награду'], [1934, 'art', 'Основан небольшой музей современной скульптуры']
], [
  [1967, 'books', 'Библиотека выдала миллионную книгу', 'ru'], [1912, 'science', 'Астрономы издали новую карту Луны'], [1983, 'tech', 'Журнал напечатал первый листинг игры']
]].map(set => set.map(dayFact));

// `settings` of a new install: no built-in tabs, and the row that offers three of them. Without it all the tabs are there.
export const newInstall = { hiddenCategories: ['security', 'appointments', 'finance', 'other'], suggestCategories: true };

// Answers every /api request of the page with demo data; nothing real is read or changed (settings: GET only).
// `settings` replaces some of the settings (newInstall); tabs added and removed in the demo stay so for the page's lifetime.
// `calendar` answers /api/calendar/match; to see an overlap, add busy: [{ id, title, start, end }] and covered: { from, to }.
// Gmail not connected: status chooserStatus with mail: noMail; an app password account: status passwordStatus.
// `connectError`: the refusal of «Проверить и подключить»; without it the page reloads as after a success.
// The model checklist: status { ...demoStatus, modelReady: false, installed: true, canStart: true, platform: 'darwin',
// pull: { active: true, phase: 'download', completed: 1.2e9, total: 3.4e9, error: '' } }; available: false — Ollama is off.
// `failing` is a Set of 'status' and 'messages': these requests answer 500 until deleted from it.
// `lang` is the page's language: the facts and the owl's lines come in Russian for 'ru' and in English otherwise.
export async function mockApi(page, { mail = demoMail, status = demoStatus, busy = false, calendar = status.method === 'password' ? { status: 'unavailable' } : { status: 'ok', matches: {} }, connectError = '', failing = new Set(), settings = {}, lang = 'en' } = {}) {
  const russian = lang === 'ru';
  const failure = { status: 500, json: { error: 'Demo failure' } };
  // The catch-all first: Playwright asks the last registered route first.
  await page.route('**/api/**', route => route.fulfill({ json: { ok: true } }));
  const demoSettings = { categoryOrder: [], hiddenCategories: [], suggestCategories: false, modelName: 'qwen3.5:4b', ...settings };
  let realSettings = {};
  await page.route('**/api/settings', async route => {
    if (route.request().method() === 'GET') realSettings = await (await route.fetch()).json();
    else {
      const { hiddenCategories, suggestCategories } = route.request().postDataJSON();
      if (hiddenCategories === undefined && suggestCategories === undefined) return route.fulfill({ json: { ok: true } });
      if (hiddenCategories) demoSettings.hiddenCategories = hiddenCategories;
      // The row goes away for good, as on the server: closed, or all three added.
      if (suggestCategories === false || !newInstall.hiddenCategories.slice(0, 3).some(category => demoSettings.hiddenCategories.includes(category))) demoSettings.suggestCategories = false;
    }
    return route.fulfill({ json: { ...realSettings, ...demoSettings } });
  });
  // The page comes with the tabs hidden as in these settings, not as in the server's own.
  await page.route(url => url.pathname === '/', async route => {
    const html = await (await route.fetch()).text();
    return route.fulfill({ contentType: 'text/html; charset=utf-8', body: hideCategoryTabs(html, demoSettings.hiddenCategories) });
  });
  await page.route('**/api/status', route => route.fulfill(failing.has('status') ? failure : { json: status }));
  await page.route('**/api/connect/app-password', route => route.fulfill(connectError ? { status: 400, json: { error: connectError } } : { json: { connected: true, accountId: 'main' } }));
  // The model checklist asks this one again and again; its buttons get the same state back.
  await page.route(/\/api\/ollama(\/(start|pull))?$/, route => route.fulfill({ json: Object.fromEntries(['available', 'modelReady', 'modelName', 'installed', 'canStart', 'platform', 'starting', 'startError', 'pull'].map(key => [key, status[key]])) }));
  // Muting works for the page's lifetime: the lists come without the muted senders, as from the server.
  let mutedSenders = mail.mutedSenders || [];
  // So do the events hidden from the calendar.
  let hiddenEvents = mail.hiddenEvents || {};
  await page.route('**/api/messages', route => {
    if (failing.has('messages')) return route.fulfill(failure);
    const isMuted = mutedFilter(mutedSenders);
    const lists = Object.fromEntries(['messages', 'hiddenMessages', 'marketingMessages', 'trashedMessages'].map(key => [key, (mail[key] || []).filter(item => !isMuted(item))]));
    return route.fulfill({ json: { ...mail, ...lists, mutedSenders, hiddenEvents } });
  });
  await page.route('**/api/hidden-events', route => {
    const { id, event, hidden } = route.request().postDataJSON();
    hiddenEvents = (hidden ? hideEvent : showEvent)(hiddenEvents, id, event);
    return route.fulfill({ json: { hiddenEvents } });
  });
  await page.route('**/api/muted-senders', route => {
    const item = [...mail.messages, ...(mail.hiddenMessages || []), ...(mail.marketingMessages || [])].find(entry => entry.id === route.request().postDataJSON().id);
    const email = cleanAddress(item.senderEmail);
    mutedSenders = [{ email, name: item.senderName }, ...mutedSenders.filter(sender => sender.email !== email)];
    return route.fulfill({ json: { email, mutedSenders } });
  });
  await page.route('**/api/muted-senders/remove', route => {
    const { email } = route.request().postDataJSON();
    mutedSenders = mutedSenders.filter(sender => sender.email !== email);
    return route.fulfill({ json: { email, mutedSenders } });
  });
  await page.route('**/api/mail-time', route => route.fulfill({ json: mailTime }));
  // The model menu lists the installed Ollama models; there is no Ollama in the demo.
  await page.route('**/api/models', route => route.fulfill({ json: { current: 'qwen3.5:4b', models: [
    { name: 'qwen3.5:4b', parameterSize: '4.7B', size: 3.4e9 }, { name: 'gemma3:12b', parameterSize: '12.2B', size: 8.1e9 }] } }));
  await page.route('**/api/calendar/match', route => route.fulfill({ json: calendar }));
  await page.route('**/api/owl-mail-facts*', route => route.fulfill({ json: { facts: (russian ? owlFactsRu : owlFacts).filter(text => !isRejected(feedback, 'mail', text)), topics: [], day: day(0), account: 'main' } }));
  await page.route('**/api/owl-facts', route => {
    const { seen = [] } = route.request().postDataJSON();
    const fresh = owlStories.map(([topic, english, text]) => ({ topic, text: russian ? text : english })).filter(({ text }) => !seen.includes(text) && !isRejected(feedback, 'owl', text));
    return route.fulfill({ json: { facts: fresh.map(fact => fact.text), topics: fresh.map(fact => fact.topic), debug: { species: 'Owl' } } });
  });
  await page.route('**/api/owl-line', route => {
    const text = owlSays[russian ? 1 : 0];
    return route.fulfill({ json: { text: route.request().postDataJSON().recent?.includes(text) || isRejected(feedback, 'line', text) ? '' : text } });
  });
  // Likes and dislikes work for the page's lifetime, a reload included.
  let feedback = feedbackStore(null);
  await page.route('**/api/feedback*', route => {
    const method = route.request().method();
    if (method === 'DELETE') feedback = feedbackStore(null);
    if (method === 'POST') feedback = rateText(feedback, route.request().postDataJSON());
    return route.fulfill({ json: { ratings: feedback.ratings, total: feedback.ratings.length } });
  });
  let dayFactSet = 0;
  await page.route('**/api/day-facts*', route => {
    if (new URL(route.request().url()).searchParams.get('regenerate')) dayFactSet = 1 - dayFactSet;
    const all = (russian ? dayFactSetsRu : dayFactSets)[dayFactSet];
    const facts = all.filter(fact => !isRejected(feedback, 'day', fact.text));
    return route.fulfill({ json: { lang, country: russian ? 'ru' : 'gb', localHolidays: [], holidays: [russian ? 'Всемирный день музеев' : 'World Museum Day'], facts, hidden: all.length - facts.length, complete: true } });
  });
  await page.route('**/api/progress', route => route.fulfill({ json: busy
    ? { active: true, phase: 'analyzing', status: 'Анализирую полные тексты писем…', percent: 45, total: 100, loaded: 45, analyzed: 45, newMailTotal: 3 }
    : { active: false, phase: 'complete', percent: 100, lastUpdated: mail.lastRefreshAt, prefetch: { running: false } } }));
  await page.route(/\/api\/messages\/[^/]+\/reply-draft/, route => route.fulfill({ json: draft }));
  await page.route(/\/api\/messages\/[^/]+\/details/, route => {
    const id = decodeURIComponent(route.request().url().match(/messages\/([^/]+)\/details/)[1]);
    const item = ['messages', 'hiddenMessages', 'marketingMessages', 'trashedMessages'].flatMap(key => mail[key] || []).find(entry => entry.id === id);
    return route.fulfill({ json: { ...details, ibans: item?.ibans || [] } });
  });
  await page.route(/\/api\/messages\/[^/]+\/original/, route => route.fulfill({ json: original }));
}

// Stops if any card on the page is not a demo letter: then the mocks did not apply.
export async function assertDemo(page) {
  const real = await page.$$eval('.card[data-message-id]', cards => cards.filter(card => !card.dataset.messageId.startsWith('demo')).length);
  if (real) throw new Error(`${real} cards are not demo letters: the request mocks did not apply`);
}

// A new page on demo mail: viewport, theme, style («mono»/«classic»), interface language, phone emulation.
export async function openDemo(browser, { base = 'http://127.0.0.1:8765', width = 1440, height = 1000, scheme = 'light', style = 'mono', lang = 'en', touch = false, scale = 2, ...mock } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, colorScheme: scheme, deviceScaleFactor: scale, hasTouch: touch, isMobile: touch });
  const page = await context.newPage();
  page.on('pageerror', error => console.log('page error:', error.message));
  await page.addInitScript(([styleVariant, language]) => { localStorage.setItem('mailRadar.styleVariant', styleVariant); localStorage.setItem('mailRadar.lang', language); HTMLMediaElement.prototype.play = () => Promise.resolve(); }, [style, lang]);
  await mockApi(page, { ...mock, lang });
  await page.goto(base);
  await page.waitForTimeout(2_500);
  await assertDemo(page);
  return page;
}
