// Screenshots for the README on made-up mail: every request with mail data is answered with demo letters, so no real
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
  letter({ senderName: 'Марина Котова', subject: 'Созвон по слайдам', date: at(0, 9, 12), headline: 'Созвон по доработке слайдов доклада', summary: 'Марина предлагает созвониться завтра в 12:00 или 16:30, чтобы вместе проверить третий раздел слайдов, который она считает слишком длинным.', category: 'appointments', events: [{ date: day(1), time: '12:00', title: 'Созвон с Мариной по слайдам', kind: 'meeting', location: '' }], canReply: true, isRead: false, isNew: true }),
  letter({ senderName: 'Möbelhaus Eiche', subject: 'Ihre Bestellung', date: at(0, 8, 40), headline: 'Замена мебели или ожидание поставки', summary: 'Дубовый стол будет доступен с 3 февраля. Можно выбрать замену на орех, доступный сразу, или ждать оригинал. Нужен ответ.', category: 'finance', canReply: true, isRead: false, isNew: true }),
  letter({ senderName: 'Клиника «Здоровье»', subject: 'Напоминание о записи', date: at(0, 7, 55), headline: 'Приём у терапевта в четверг', summary: 'Запись к терапевту в четверг в 10:30, кабинет 214. Взять паспорт и полис, прийти за 10 минут.', category: 'appointments', events: [{ date: day(4), time: '10:30', title: 'Приём у терапевта', kind: 'appointment', location: 'Кабинет 214' }] }),
  letter({ senderName: 'Google', subject: 'Security alert', date: at(1, 22, 5), headline: 'Новый вход в аккаунт с Mac', summary: 'Вход в аккаунт Google с нового устройства Mac в Берлине. Если это не ты, нужно сменить пароль.', category: 'security' }),
  letter({ senderName: 'Энергосбыт', subject: 'Счёт за декабрь', date: at(1, 14, 20), headline: 'Счёт за электричество: 48,20 €', summary: 'Счёт за декабрь — 48,20 €, оплатить до 28-го числа. Автоплатёж не подключён.', category: 'finance', events: [{ date: day(7), title: 'Оплатить электричество', kind: 'deadline', location: '' }] }),
  letter({ senderName: 'Алексей Смирнов', subject: 'Ключи от квартиры', date: at(1, 11, 2), headline: 'Забор ключей от квартиры', summary: 'Алексей оставит ключи у консьержа в пятницу после 18:00 и просит подтвердить, что это удобно.', category: 'appointments', events: [{ date: day(5), time: '18:00', title: 'Забрать ключи у консьержа', kind: 'reminder', location: '' }], canReply: true }),
  letter({ senderName: 'Deutsche Bahn', subject: 'Ihre Reise', date: at(2, 16, 45), headline: 'Билет Берлин — Мюнхен', summary: 'Поезд ICE 1007 отправляется 29-го в 07:34 с Hauptbahnhof, вагон 8, место 45.', category: 'appointments', events: [{ date: day(9), time: '07:34', title: 'Поезд в Мюнхен', kind: 'travel', location: 'Berlin Hbf' }] }),
  letter({ senderName: 'Университет', subject: 'Экзамен', date: at(3, 10, 0), headline: 'Перенос экзамена по статистике', summary: 'Экзамен по статистике перенесён на 14 января, 9:00, аудитория 3.12. Регистрация до 5 января.', category: 'appointments', events: [{ date: day(25), time: '09:00', title: 'Экзамен по статистике', kind: 'deadline', location: 'Ауд. 3.12' }] }),
  letter({ senderName: 'Посылка24', subject: 'Доставка', date: at(3, 9, 15), headline: 'Посылка придёт в среду', summary: 'Заказ №4821 доставят в среду с 10 до 14. Если никого нет, оставят у соседей.', category: 'other' })
];
const hiddenMessages = Array.from({ length: 6 }, (_, i) => letter({ senderName: 'Магазин', subject: 'Чек', date: at(5 + i, 12), headline: `Чек за покупку №${310 + i}`, summary: 'Оплата прошла, чек во вложении.', category: 'finance' }));
const customCategories = [
  { id: 'c1', name: 'Дом и счета', keyword: 'дом и счета', description: 'Коммунальные платежи, аренда, управляющая компания.', icon: 'home', status: 'ready', error: '', total: 9, decided: 9, ids: [messages[1].id, messages[4].id, messages[5].id] },
  { id: 'c2', name: 'Поездки', keyword: 'поездки', description: 'Билеты, отели, бронирования.', icon: 'suitcase', status: 'ready', error: '', total: 9, decided: 9, ids: [messages[6].id] }
];
const mail = { messages, hiddenMessages, marketingMessages: [], trashedMessages: [], newMessageIds: messages.filter(m => m.isNew).map(m => m.id), customCategories, lastRefreshAt: now - 7 * 60_000, truncated: false };
const status = { configured: true, connected: true, canModifyGmail: true, canUseCalendar: true, needsReauth: false, emailAddress: 'anna@example.com', available: true, modelReady: true, modelName: 'qwen3.5:4b', lastRefreshAt: mail.lastRefreshAt, accounts: [{ id: 'main', email: 'anna@example.com', needsReauth: false, newCount: 2 }, { id: 'work', email: 'work@anna.example', needsReauth: false, newCount: 0 }], accountId: 'main' };
const draft = { draft: 'Здравствуйте!\n\nЛучше подожду дубовый стол, замена на орех не нужна.', translation: 'Guten Tag,\n\nich warte lieber auf den Eichentisch, ein Nussbaum-Ersatz ist nicht nötig.', language: 'немецкий', to: 'Möbelhaus Eiche <info@moebel.example>', subject: 'Re: Ihre Bestellung', suggestions: ['Можно ли доставить стол сразу 3 февраля?', 'Нужна ли предоплата за ожидание?'], suggestionsTranslation: ['Kann der Tisch direkt am 3. Februar geliefert werden?', 'Ist für die Wartezeit eine Anzahlung nötig?'] };

const details = { summary: 'Клиника напоминает о записи к терапевту в четверг в 10:30 в кабинете 214. Если планы изменились, запись можно перенести по телефону или ответом на письмо.', points: ['Приём займёт около 20 минут.', 'Результаты анализов врач посмотрит на месте.'], actions: ['Взять паспорт и полис', 'Прийти за 10 минут до приёма'], places: ['Кабинет 214'], attachments: [{ id: 'a1', name: 'Памятка пациента.pdf', type: 'application/pdf', size: 184_000 }] };
const original = { text: 'Здравствуйте, Анна!\n\nНапоминаем, что вы записаны к терапевту в четверг в 10:30, кабинет 214.\nПожалуйста, возьмите с собой паспорт и полис и приходите за 10 минут до приёма.\n\nЕсли планы изменились, позвоните нам или ответьте на это письмо.\n\nКлиника «Здоровье»', truncated: false };
const owlFacts = ['Больше всего писем приходит по понедельникам с 9 до 11.', 'За неделю пришло 34 письма, из них 9 важных.', 'Чаще всех пишет Энергосбыт: 6 писем за месяц.'];
const card = index => `.card[data-message-id="${messages[index].id}"]`;

// Each shot: page size, theme, what to do on the page, and what to cut out (a selector, padded), or the whole viewport.
const shots = [
  { name: 'overview-light.png', width: 1440, height: 1000, scheme: 'light' },
  { name: 'overview-dark.png', width: 1440, height: 1000, scheme: 'dark', busy: true },
  { name: 'classic.png', width: 1440, height: 1000, scheme: 'light', style: 'classic' },
  { name: 'phone.png', width: 390, height: 844, scheme: 'light', touch: true },
  { name: 'quick-reply.png', width: 1440, height: 1000, scheme: 'light', clip: '.reply-popover', pad: 1,
    act: async page => { await page.locator(`${card(1)} .mail-reply-local`).click(); await page.waitForTimeout(1_200); } },
  { name: 'details.png', width: 1440, height: 1300, scheme: 'light', clip: card(2), pad: 6,
    act: async page => {
      await page.locator(card(2)).click({ position: { x: 300, y: 40 } });
      await page.waitForSelector(`${card(2)} .details-original-toggle`);
      await page.locator(`${card(2)} .details-original-toggle`).click();
      await page.waitForTimeout(800);
    } },
  { name: 'calendar.png', width: 1440, height: 1500, scheme: 'light', clip: ['text=Ближайшие события', '.calendar-form'], pad: 16,
    act: async page => { await page.getByText('Добавить в календарь').first().click(); await page.waitForTimeout(700); } },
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
      await page.locator('#more-menu details > summary', { hasText: 'Сова' }).first().click();
      await page.waitForTimeout(900);
    } }
];
const only = arg('only', '');
const browser = await chromium.launch();
for (const shot of shots.filter(item => !only || item.name.startsWith(only))) {
  const context = await browser.newContext({ viewport: { width: shot.width, height: shot.height }, colorScheme: shot.scheme, deviceScaleFactor: 2, hasTouch: Boolean(shot.touch), isMobile: Boolean(shot.touch) });
  const page = await context.newPage();
  page.on('pageerror', error => console.log('page error:', error.message));
  await page.addInitScript(style => { localStorage.setItem('mailRadar.styleVariant', style); HTMLMediaElement.prototype.play = () => Promise.resolve(); }, shot.style || 'mono');
  // The catch-all first: Playwright asks the last registered route first. Nothing real is read or changed.
  await page.route('**/api/**', route => route.fulfill({ json: { ok: true } }));
  await page.route('**/api/settings', async route => { const real = await (await route.fetch()).json(); route.fulfill({ json: { ...real, categoryOrder: [], hiddenCategories: [], modelName: 'qwen3.5:4b' } }); });
  await page.route('**/api/status', route => route.fulfill({ json: status }));
  await page.route('**/api/messages', route => route.fulfill({ json: mail }));
  await page.route('**/api/calendar/match', route => route.fulfill({ json: { status: 'ok', matches: {} } }));
  await page.route('**/api/owl-mail-facts*', route => route.fulfill({ json: { facts: owlFacts, day: day(0) } }));
  await page.route('**/api/progress', route => route.fulfill({ json: shot.busy
    ? { active: true, phase: 'analyzing', status: 'Разбираю письма…', percent: 45, total: 100, loaded: 45, analyzed: 45, newMailTotal: 3 }
    : { active: false, phase: 'complete', percent: 100, lastUpdated: mail.lastRefreshAt, prefetch: { running: false } } }));
  await page.route(/\/api\/messages\/[^/]+\/reply-draft/, route => route.fulfill({ json: draft }));
  await page.route(/\/api\/messages\/[^/]+\/details/, route => route.fulfill({ json: details }));
  await page.route(/\/api\/messages\/[^/]+\/original/, route => route.fulfill({ json: original }));
  await page.goto(base);
  await page.waitForTimeout(2_500);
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
