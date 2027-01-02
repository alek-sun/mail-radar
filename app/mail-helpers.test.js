import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createTranslator } from './i18n.js';
import { endingSoon, eventCountdown, extractEventTime, formatNextRefresh, googleCalendarUrl, groupByDay, linkifyParts, matchCalendarEvent, matchesSearch, updatePinnedNew, nearestUpcomingEvent, plainFact } from './mail-helpers.js';
import { busyEvents, busyTimeText, calendarOverlaps, mailFacts, parseListUnsubscribe, searchElsewhere } from './mail-helpers.js';
import { readReplyDraft, removeReplyDraft, savedReplyDrafts, saveReplyDraft, settleReplyDrafts } from './mail-helpers.js';
import { awaitsReply, filterMail, replyNotNeeded, senderOf } from './mail-helpers.js';
import { addressQuery, foundOnlyInAddress, foundOnlyInSubject, searchRanges } from './mail-helpers.js';
import { isForeignHost, isForeignOrigin } from './mail-helpers.js';
import { cleanAddress, mutedFilter } from './mail-helpers.js';
import { createActiveTime, formatMinutes, mailTimeLimits } from './mail-helpers.js';
import { modelChecklist, startState } from './mail-helpers.js';
import { dayAndMonth } from './mail-helpers.js';
import { mailNotice, signInCode } from './mail-helpers.js';
import { isUndoKey } from './mail-helpers.js';
import { gmailKey, googleSetupStep, parseGoogleClient } from './mail-helpers.js';

const now = new Date(2026, 11, 19, 15, 30);

test('Cmd+Z on different keyboard layouts', () => {
  const press = (key, code, more) => isUndoKey({ key, code, metaKey: true, ctrlKey: false, altKey: false, shiftKey: false, ...more });
  const yes = [['z', 'KeyZ'], ['Z', 'KeyZ'], ['я', 'KeyZ'], ['z', 'KeyW'], ['z', 'KeyY']]; // English, Caps Lock, Russian, French, German
  const no = [['w', 'KeyZ'], ['y', 'KeyZ'], ['à', 'KeyZ'], [';', 'KeyZ'], ['н', 'KeyY'], ['ц', 'KeyW'], [undefined, undefined]]; // the first one is French Cmd+W
  for (const [key, code] of yes) assert.ok(press(key, code), `${key} ${code}`);
  for (const [key, code] of no) assert.ok(!press(key, code), `${key} ${code}`);
  for (const more of [{ shiftKey: true }, { ctrlKey: true }, { altKey: true }, { metaKey: false }]) assert.ok(!press('z', 'KeyZ', more), JSON.stringify(more));
});

test('what stands in place of an empty list', () => {
  const accounts = [{ id: 'main' }];
  const fresh = { configured: false, connected: false, accounts: [] };
  assert.equal(startState({ status: null }), ''); // the first answer is on its way
  assert.equal(startState({ status: fresh }), 'setup');
  assert.equal(startState({ status: { ...fresh, configured: true } }), 'connect');
  // A disconnected account may have saved letters: the list stays until they are known, and with them.
  const disconnected = { configured: true, connected: false, accounts };
  assert.equal(startState({ status: disconnected }), '');
  assert.equal(startState({ status: disconnected, messagesLoaded: true, letters: 3 }), '');
  assert.equal(startState({ status: disconnected, messagesLoaded: true }), 'connect');
  // Connected: the ordinary list, empty or not, also when Google asks to sign in again.
  assert.equal(startState({ status: { configured: true, connected: true, needsReauth: true, accounts }, messagesLoaded: true }), '');
  assert.equal(startState({ status: null, failure: 'Ошибка 500' }), 'failed');
  assert.equal(startState({ status: disconnected, failure: 'Ошибка 500' }), 'failed');
});

test('the steps that get the local model ready', () => {
  const steps = status => { const { installed, running, model, percent } = modelChecklist(status); return [installed, running, model, percent]; };
  const off = { available: false, modelReady: false, installed: true };
  const missing = { available: true, modelReady: false, installed: true };
  assert.equal(modelChecklist(null), null);
  assert.equal(modelChecklist({ ok: true }), null);
  assert.equal(modelChecklist({ available: true, modelReady: true }), null);
  assert.deepEqual(steps({ ...off, installed: false }), ['todo', 'wait', 'wait', 0]);
  assert.deepEqual(steps(off), ['done', 'todo', 'wait', 0]);
  assert.deepEqual(steps({ ...off, starting: true }), ['done', 'busy', 'wait', 0]);
  assert.deepEqual(steps({ ...missing, pull: null }), ['done', 'done', 'todo', 0]);
  assert.deepEqual(steps({ ...missing, pull: { active: true, completed: 355, total: 1000 } }), ['done', 'done', 'busy', 35]);
  assert.equal(modelChecklist({ ...missing, pull: { active: true, completed: 1000, total: 1000 } }).percent, 99);
  assert.deepEqual(steps({ ...missing, pull: { active: false, completed: 355, total: 1000, error: 'нет сети' } }), ['done', 'done', 'todo', 0]);
});

test('countdown labels and the 48-hour highlight', () => {
  assert.deepEqual(eventCountdown('2026-12-19', now), { days: 0, label: 'сегодня', soon: true });
  assert.deepEqual(eventCountdown('2026-12-20', now), { days: 1, label: 'завтра', soon: true });
  assert.deepEqual(eventCountdown('2026-12-22', now), { days: 3, label: 'через 3 дня', soon: false });
  assert.equal(eventCountdown('2026-12-24', now).label, 'через 5 дней');
  assert.equal(eventCountdown('2027-01-09', now).label, 'через 21 день');
  assert.equal(eventCountdown('2026-12-18', now), null);
  assert.equal(eventCountdown('не дата', now), null);
});

test('nearest upcoming event skips past events', () => {
  const events = [
    { date: '2026-12-18', title: 'Прошло' },
    { date: '2026-12-25', title: 'Позже' },
    { date: '2026-12-21', title: 'Ближе' }
  ];
  assert.equal(nearestUpcomingEvent(events, now).title, 'Ближе');
  assert.equal(nearestUpcomingEvent([{ date: '2026-12-01', title: 'Прошло' }], now), null);
});

test('event time comes only from HH:MM', () => {
  assert.deepEqual(extractEventTime('Приём у врача в 9:30'), { hours: 9, minutes: 30 });
  assert.deepEqual(extractEventTime('Встреча 18:05, офис'), { hours: 18, minutes: 5 });
  assert.equal(extractEventTime('Оплата до 12.01'), null);
  assert.equal(extractEventTime('Код 123:45'), null);
  assert.equal(extractEventTime('Дедлайн по проекту'), null);
});

test('Google Calendar link: all-day and timed events', () => {
  const allDay = new URL(googleCalendarUrl({ date: '2026-12-31', title: 'Оплатить аренду', location: '' }, { details: 'Саммари\nhttps://mail.google.com/x' }));
  assert.equal(allDay.origin + allDay.pathname, 'https://calendar.google.com/calendar/render');
  assert.equal(allDay.searchParams.get('action'), 'TEMPLATE');
  assert.equal(allDay.searchParams.get('text'), 'Оплатить аренду');
  assert.equal(allDay.searchParams.get('dates'), '20261231/20270101');
  assert.equal(allDay.searchParams.get('details'), 'Саммари\nhttps://mail.google.com/x');
  assert.equal(allDay.searchParams.has('location'), false);

  const timed = new URL(googleCalendarUrl({ date: '2027-01-11', title: 'Занятие А2 в 23:30', location: 'Невский пр., 1 & 2' }));
  assert.equal(timed.searchParams.get('dates'), '20270111T233000/20270112T003000');
  assert.equal(timed.searchParams.get('location'), 'Невский пр., 1 & 2');
  assert.equal(googleCalendarUrl({ date: 'плохая', title: 'x' }), '');

  // The time the letter names outside the title.
  const fromLetter = new URL(googleCalendarUrl({ date: '2027-01-01', title: 'Приём у врача' }, { time: '10:30' }));
  assert.equal(fromLetter.searchParams.get('dates'), '20270101T103000/20270101T113000');
  const noTime = new URL(googleCalendarUrl({ date: '2027-01-01', title: 'Приём у врача' }, { time: '' }));
  assert.equal(noTime.searchParams.get('dates'), '20270101/20270102');
});

test('grouping by day keeps order', () => {
  const items = [
    { id: 'a', date: new Date(2026, 11, 19, 10).toISOString() },
    { id: 'b', date: new Date(2026, 11, 19, 1).toISOString() },
    { id: 'c', date: new Date(2026, 11, 18, 23).toISOString() },
    { id: 'd', date: new Date(2026, 11, 15, 9).toISOString() }
  ];
  assert.deepEqual(groupByDay(items, now).map(group => [group.label, group.items.map(item => item.id).join('')]), [
    ['Сегодня', 'ab'], ['Вчера', 'c'], ['Ранее', 'd']
  ]);
});

test('offers that end today or tomorrow come first, by last day, then newest first', () => {
  const offers = [ // newest first, like the list
    { id: 'a', until: '2026-12-20' }, { id: 'b', until: '2026-12-21' }, { id: 'c', until: '2026-12-19' }, { id: 'd', until: '' },
    { id: 'e', until: '2026-12-18' }, { id: 'f', until: '2026-12-20' }, { id: 'g' }, { id: 'h', until: '2026-12-19' }
  ];
  const ids = (list, day) => endingSoon(list, day).map(item => item.id).join('');
  assert.equal(ids(offers, now), 'chaf');
  assert.equal(offers.map(item => item.id).join(''), 'abcdefgh'); // the list itself is not reordered
  // The day is the local one, up to its last minute.
  assert.equal(ids(offers, new Date(2026, 11, 19, 23, 59)), 'chaf');
  assert.equal(ids(offers, new Date(2026, 11, 20, 0, 1)), 'afb');
  assert.equal(ids(offers, new Date(2026, 11, 25)), '');
});

test('search matches every word in sender, subject, headline and summary', () => {
  const item = { senderName: 'Сбербанк', subject: 'Выписка', headline: 'Ежемесячная выписка по карте', summary: 'Ёлка и счёт за декабрь' };
  assert.equal(matchesSearch(item, ''), true);
  assert.equal(matchesSearch(item, 'сбер'), true);
  assert.equal(matchesSearch(item, 'ВЫПИСКА карте'), true);
  assert.equal(matchesSearch(item, 'елка счет'), true);
  assert.equal(matchesSearch(item, 'выписка отпуск'), false);
});

test('search finds the sender address by words of three characters or more', () => {
  const item = { senderName: 'Анна', senderEmail: 'Anna.Smit@Shop-Example.nl', subject: 'Счёт', headline: 'Оплатите заказ', summary: '' };
  for (const query of ['anna.smit@shop-example.nl', 'SHOP-example', 'smi', '.nl', 'shop-example заказ']) assert.equal(matchesSearch(item, query), true, query);
  for (const query of ['nl', 'заказ nl', 'sh', 'shop-example отпуск', 'other-example']) assert.equal(matchesSearch(item, query), false, query);
  // A short word still counts where it always did.
  assert.equal(matchesSearch({ ...item, subject: 'Новости NL' }, 'nl shop'), true);
  assert.equal(matchesSearch({ ...item, senderEmail: undefined }, 'shop'), false);
  assert.equal(addressQuery(' NL  Shop @x.'), 'shop @x.');
  assert.equal(addressQuery('nl'), '');
});

test('the address is shown only when the card itself does not explain the match', () => {
  const shown = ['Анна', 'Оплатите заказ в Shop'];
  const address = 'anna@shop-example.nl';
  assert.equal(foundOnlyInAddress(address, shown, 'example'), true);
  assert.equal(foundOnlyInAddress(address, shown, 'shop'), false);
  assert.equal(foundOnlyInAddress(address, shown, 'заказ nl'), false);
  assert.equal(foundOnlyInAddress(address, [...shown, address], 'example'), false);
  assert.equal(foundOnlyInAddress('', shown, 'example'), false);
});

test('matches by address count in the other tabs', () => {
  const letter = (id, senderEmail) => ({ id, senderName: 'Анна', senderEmail, subject: 'Счёт' });
  const tabs = [{ key: 'archive', items: [letter('a', 'anna@shop.example'), letter('b', 'anna@mail.example')] }, { key: 'trash', items: [letter('c', 'anna@mail.example')] }];
  assert.deepEqual(searchElsewhere('shop.example', [], tabs), [{ key: 'archive', count: 1 }]);
  assert.deepEqual(searchElsewhere('ex', [], tabs), []);
});

test('the words of a search are found in a text as it is written', () => {
  const marked = (text, query) => searchRanges(text, query).map(([start, end]) => text.slice(start, end));
  assert.deepEqual(marked('Выписка по карте', ''), []);
  assert.deepEqual(searchRanges(undefined, 'карта'), []);
  assert.deepEqual(marked('Выписка по карте', 'отпуск'), []);
  // Every place, whatever the letter case, «ё» like «е» both ways, in the order of the text.
  assert.deepEqual(marked('Счёт: оплатите СЧЕТ', 'счет'), ['Счёт', 'СЧЕТ']);
  assert.deepEqual(marked('Елка и счёт', 'СЧЁТ  ёлка'), ['Елка', 'счёт']);
  // Spaces and line ends in the text do not move the places.
  assert.deepEqual(marked('  Билет\n\n на  поезд', 'поезд'), ['поезд']);
  // Overlapping words are one mark.
  assert.deepEqual(marked('Предоплата', 'предо доплата оплата'), ['Предоплата']);
  // Signs of a regular expression and of HTML are plain text.
  assert.deepEqual(marked('Скидка (50%) <b>', '(50%) <b>'), ['(50%)', '<b>']);
  // «İ» is two characters in lower case, an emoji is two in both.
  assert.deepEqual(marked('İİ 🎫 Invoice', 'invoice'), ['Invoice']);
  assert.deepEqual(marked('İstanbul invoice', 'İstanbul'), ['İstanbul']);
});

test('the subject is shown only when it alone explains a found word', () => {
  const shown = ['Railway', 'Билет на поезд', 'Отправление в 10:00'];
  assert.equal(foundOnlyInSubject('Your ticket: Ёлка', shown, 'TICKET'), true);
  assert.equal(foundOnlyInSubject('Your ticket: Ёлка', shown, 'елка'), true);
  assert.equal(foundOnlyInSubject('Your ticket', shown, 'билет ticket'), true);
  assert.equal(foundOnlyInSubject('Билет ticket', shown, 'билет'), false);
  assert.equal(foundOnlyInSubject('Your ticket', shown, 'отпуск'), false);
  assert.equal(foundOnlyInSubject('Your ticket', shown, ' '), false);
  assert.equal(foundOnlyInSubject(undefined, shown, 'ticket'), false);
});

test('search elsewhere: tabs with matches the open one does not show', () => {
  const mail = (id, subject, extra = {}) => ({ id, subject, ...extra });
  const finance = [mail('f1', 'Билет: счёт', { canReply: true })];
  const all = [...finance, mail('e1', 'Билет на поезд'), mail('o1', 'Отпуск')];
  const marketing = [mail('m1', 'Билеты со скидкой')];
  const archive = [mail('a1', 'Билет в музей', { canReply: true }), mail('a2', 'Старый билет'), mail('a3', 'Чек')];
  const tabs = [{ key: 'all', items: all }, { key: 'marketing', items: marketing }, { key: 'archive', items: archive }, { key: 'trash', items: [mail('t1', 'Чек')] }];
  const elsewhere = [{ key: 'marketing', count: 1 }, { key: 'archive', count: 2 }];

  assert.deepEqual(searchElsewhere('  ', [], tabs), []);
  assert.deepEqual(searchElsewhere('нет такого', [], tabs), []);
  // «Все» holds the open category too: offered with its full count, but only when it has more than the category.
  assert.deepEqual(searchElsewhere('билет', finance, tabs), [{ key: 'all', count: 2 }, ...elsewhere]);
  assert.deepEqual(searchElsewhere('билет счет', finance, tabs), []);
  assert.deepEqual(searchElsewhere('билет', all, tabs.slice(1)), elsewhere);
  assert.deepEqual(searchElsewhere('билет', marketing, [tabs[0], tabs[2]]), [{ key: 'all', count: 2 }, { key: 'archive', count: 2 }]);
  // «Ждут ответа» stays on after the switch, so only such letters count.
  assert.deepEqual(searchElsewhere('билет', finance, tabs, { replyOnly: true }), [{ key: 'archive', count: 1 }]);
  // An answered letter keeps `canReply` but no longer awaits a reply.
  const answered = [{ key: 'archive', items: archive.map(item => ({ ...item, replied: true })) }];
  assert.deepEqual(searchElsewhere('билет', finance, answered, { replyOnly: true }), []);
  // The same for one marked «Ответ не нужен»; the plain search still finds it.
  const dismissed = [{ key: 'archive', items: archive.map(item => ({ ...item, replyDismissed: true })) }];
  assert.deepEqual(searchElsewhere('билет', finance, dismissed, { replyOnly: true }), []);
  assert.deepEqual(searchElsewhere('билет', finance, dismissed), [{ key: 'archive', count: 2 }]);
  // «Неотправленный ответ» stays on too: only the letters with a saved reply count.
  assert.deepEqual(searchElsewhere('билет', finance, tabs, { unsent: new Set(['f1', 'a1', 'a3']) }), [{ key: 'archive', count: 1 }]);
  assert.deepEqual(searchElsewhere('билет', finance, tabs, { unsent: new Set(['f1']) }), []);
});

test('«Ответ не нужен» takes a letter out of «Ждут ответа», and an answer goes before the mark', () => {
  const states = [
    [{ canReply: true }, true, false],
    [{ canReply: true, replyDismissed: false }, true, false],
    [{ canReply: true, replyDismissed: true }, false, true],
    [{ canReply: true, replied: true }, false, false],
    [{ canReply: true, replied: true, replyDismissed: true }, false, false],
    [{ canReply: false, replyDismissed: true }, false, false],
    [{ replyDismissed: true }, false, false]
  ];
  for (const [item, awaits, notNeeded] of states) assert.deepEqual([awaitsReply(item), replyNotNeeded(item)], [awaits, notNeeded], JSON.stringify(item));
  // The letter with an unsent reply keeps it, and stays under «Неотправленный ответ».
  const marked = [{ id: 'a', canReply: true, replyDismissed: true }];
  assert.equal(filterMail(marked, { unsent: new Set(['a']) }).length, 1);
  assert.equal(filterMail(marked, { replyOnly: true }).length, 0);
});

test('«Неотправленный ответ»: letters with a saved reply, alone and with the search and one sender', () => {
  const list = [
    { id: 'a', senderName: 'Магазин', subject: 'Чек за книги', canReply: true },
    { id: 'b', senderName: 'Магазин', subject: 'Доставка', canReply: true },
    { id: 'c', senderName: 'Банк', subject: 'Чек', canReply: true, replied: true },
    { id: 'd', senderName: 'Банк', subject: 'Чек за книги', canReply: true },
    { id: 'e', senderName: 'Банк', subject: 'Выписка' }
  ];
  const ids = options => filterMail(list, options).map(item => item.id).join('');
  // «e» cannot be answered: its card has no label, so the filter leaves it out. «x» is not in this tab.
  const unsent = new Set(['a', 'b', 'c', 'e', 'x']);
  assert.equal(ids({ unsent }), 'abc');
  assert.equal(ids({ unsent, query: 'чек' }), 'ac');
  assert.equal(ids({ unsent, sender: 'Магазин' }), 'ab');
  assert.equal(ids({ unsent, sender: 'Магазин', query: 'книги' }), 'a');
  // An answered letter can have a new unsent reply; only «Ждут ответа» leaves it out.
  assert.equal(ids({ unsent, replyOnly: true }), 'ab');
  // Off is no set at all; an empty one means that nothing is saved.
  assert.equal(ids({ unsent: null }), 'abcde');
  assert.equal(ids({ unsent: new Set() }), '');
});

test('one sender\'s letters, alone and with the search and «Ждут ответа»', () => {
  const list = [
    { id: 'a', senderName: 'Магазин', subject: 'Чек за книги', canReply: true },
    { id: 'b', senderName: ' Магазин ', subject: 'Доставка' },
    { id: 'c', senderName: 'Банк', subject: 'Платёж в Магазин', canReply: true },
    { id: 'd', senderName: 'Магазин у дома', subject: 'Чек' },
    { id: 'e', senderName: '', subject: 'Чек' },
    { id: 'f', subject: 'Без имени' },
    { id: 'g', senderName: 'Магазин', subject: 'Чек за лампу', canReply: true, replied: true }
  ];
  const ids = options => filterMail(list, options).map(item => item.id).join('');
  assert.equal(ids(), 'abcdefg');
  // The whole name, not a mention of it in the subject and not a longer name; spaces around it do not matter.
  assert.equal(ids({ sender: 'Магазин' }), 'abg');
  assert.equal(ids({ sender: 'Магазин', query: 'чек' }), 'ag');
  assert.equal(ids({ sender: 'Магазин', replyOnly: true }), 'a');
  assert.equal(ids({ sender: 'Магазин', query: 'доставка', replyOnly: true }), '');
  assert.equal(ids({ sender: 'Нет такого' }), '');
  // Letters without a name have nothing to filter by: the card gets no button.
  assert.equal(senderOf(list[4]), '');
  assert.equal(senderOf(list[5]), '');
});

test('next refresh time is relative to today', () => {
  assert.equal(formatNextRefresh(new Date(2026, 11, 19, 16, 35).getTime(), now), 'в 16:35');
  assert.equal(formatNextRefresh(new Date(2026, 11, 20, 9, 0).getTime(), now), 'завтра в 09:00');
  assert.equal(formatNextRefresh(now.getTime() - 1, now), '');
  assert.equal(formatNextRefresh(0, now), '');
});

test('updatePinnedNew keeps read mail pinned until reset and adds only arrivals', () => {
  const items = [{ id: 'a', isRead: false }, { id: 'b', isRead: true }, { id: 'c', isRead: false }];
  const first = updatePinnedNew(null, items);
  assert.deepEqual([...first], ['a', 'c']);
  const afterRead = updatePinnedNew(first, [{ id: 'a', isRead: true }, { id: 'b', isRead: true }, { id: 'c', isRead: false }, { id: 'd', isRead: false }, { id: 'e', isRead: false }], { knownIds: new Set(['a', 'b', 'c', 'e']) });
  assert.deepEqual([...afterRead].sort(), ['a', 'c', 'd']);
  const archived = updatePinnedNew(afterRead, [{ id: 'c', isRead: false }, { id: 'd', isRead: false }], { knownIds: new Set(['c', 'd']) });
  assert.deepEqual([...archived].sort(), ['c', 'd']);
  const reset = updatePinnedNew(afterRead, [{ id: 'a', isRead: true }, { id: 'c', isRead: false }], { reset: true });
  assert.deepEqual([...reset], ['c']);
});

test('linkifyParts finds links and e-mails and keeps punctuation outside', () => {
  assert.deepEqual(linkifyParts('Смотрите https://example.com/path, и пишите на help@shop.nl.'), [
    { text: 'Смотрите ' },
    { href: 'https://example.com/path', label: 'example.com/path', title: 'https://example.com/path' },
    { text: ', и пишите на ' },
    { href: 'mailto:help@shop.nl', label: 'help@shop.nl', title: 'help@shop.nl' },
    { text: '.' }
  ]);
  const [link] = linkifyParts('www.funda.nl/koop/amsterdam/huis-12345678-some-long-street-name-1/?utm=x');
  assert.equal(link.href, 'https://www.funda.nl/koop/amsterdam/huis-12345678-some-long-street-name-1/?utm=x');
  assert.ok(link.label.endsWith('…') && link.label.length === 41);
  assert.deepEqual(linkifyParts('без ссылок'), [{ text: 'без ссылок' }]);
});

test('matchCalendarEvent needs the same day, a shared specific word and the same time', () => {
  const calendar = [
    { id: 'a', summary: 'Ноготочки Endorphine', start: { dateTime: '2026-12-21T17:00:00+01:00' }, end: { dateTime: '2026-12-21T18:00:00+01:00' } },
    { id: 'b', summary: 'Запись к врачу', start: { date: '2026-12-22' }, end: { date: '2026-12-23' } },
    { id: 'c', summary: 'Консультация в клинике', start: { dateTime: '2026-12-22T15:30:00+01:00' }, end: { dateTime: '2026-12-22T16:30:00+01:00' } }
  ];
  assert.equal(matchCalendarEvent({ date: '2026-12-21', title: 'Запись на ноготочки' }, calendar)?.id, 'a');
  assert.equal(matchCalendarEvent({ date: '2026-12-22', title: 'Запись на ноготочки' }, calendar), null);
  assert.equal(matchCalendarEvent({ date: '2026-12-22', title: 'Консультация' }, calendar)?.id, 'c');
  assert.equal(matchCalendarEvent({ date: '2026-12-22', title: 'Консультация 10:00' }, calendar), null);
  // A bare generic word is not enough: a false «in calendar» mark is worse than an extra «add» button.
  assert.equal(matchCalendarEvent({ date: '2026-12-22', title: 'Запись' }, calendar), null);
});

test('matchCalendarEvent with `exact` takes only the same title', () => {
  const day = { start: { date: '2026-12-30' }, end: { date: '2026-12-31' } };
  const calendar = [{ id: 'own', summary: 'Dinner Amsterdam', ...day }, { id: 'same', summary: 'pay  Amsterdam hotel!', ...day }];
  const event = { date: '2026-12-30', title: 'Pay Amsterdam hotel' };
  assert.equal(matchCalendarEvent(event, calendar)?.id, 'own');
  assert.equal(matchCalendarEvent(event, calendar, { exact: true })?.id, 'same');
  assert.equal(matchCalendarEvent(event, calendar.slice(0, 1), { exact: true }), null);
});

test('busyEvents keeps only entries that take time', () => {
  const at = { start: { dateTime: '2026-12-21T10:00:00+01:00' }, end: { dateTime: '2026-12-21T11:00:00+01:00' } };
  const kept = busyEvents([
    { id: 'plain', summary: 'Dentist', ...at },
    { id: 'untitled', status: 'tentative', ...at },
    { id: 'accepted', summary: 'Team', attendees: [{ responseStatus: 'declined' }, { self: true, responseStatus: 'accepted' }], ...at },
    { id: 'all-day', summary: 'Holiday', start: { date: '2026-12-21' }, end: { date: '2026-12-22' } },
    { id: 'cancelled', status: 'cancelled', ...at },
    { id: 'free', transparency: 'transparent', ...at },
    { id: 'declined', attendees: [{ self: true, responseStatus: 'declined' }], ...at }
  ]);
  assert.deepEqual(kept.map(item => item.id), ['plain', 'untitled', 'accepted']);
  assert.deepEqual(kept[0], { id: 'plain', title: 'Dentist', start: at.start.dateTime, end: at.end.dateTime });
  assert.equal(kept[1].title, '');
  assert.deepEqual(busyEvents(undefined), []);
});

test('calendarOverlaps compares a one-hour event with busy entries', () => {
  const local = (day, hour, minute = 0) => new Date(2026, 11, day, hour, minute).toISOString();
  const entry = (id, start, end) => ({ id, title: id, start, end });
  const covered = { from: local(20, 0), to: local(24, 0) };
  const ids = (date, time, busy, range = covered) => calendarOverlaps({ date, time }, busy, range).map(item => item.id);
  const dentist = entry('dentist', local(21, 10), local(21, 11));
  assert.deepEqual(ids('2026-12-21', '10:30', [dentist]), ['dentist']);
  assert.deepEqual(ids('2026-12-21', '09:30', [dentist]), ['dentist']);
  // Touching ends are free.
  assert.deepEqual(ids('2026-12-21', '11:00', [dentist]), []);
  assert.deepEqual(ids('2026-12-21', '09:00', [dentist]), []);
  // One inside the other, both ways, and several at once in order of start.
  const long = entry('long', local(21, 8), local(21, 18));
  const short = entry('short', local(21, 10, 20), local(21, 10, 30));
  assert.deepEqual(ids('2026-12-21', '10:00', [short, dentist, long]), ['long', 'dentist', 'short']);
  // Across midnight.
  assert.deepEqual(ids('2026-12-21', '23:30', [entry('night', local(22, 0), local(22, 1))]), ['night']);
  assert.deepEqual(ids('2026-12-22', '00:15', [entry('late', local(21, 23), local(22, 1))]), ['late']);
  // No time, no date, and days the calendar was not read for.
  assert.deepEqual(ids('2026-12-21', '', [dentist]), []);
  assert.deepEqual(ids('', '10:30', [dentist]), []);
  assert.deepEqual(ids('2026-12-25', '10:30', [entry('outside', local(25, 10), local(25, 11))]), []);
  assert.deepEqual(ids('2026-12-21', '10:30', [dentist], null), []);
});

test('calendarOverlaps compares instants: other offsets and the clock change', () => {
  const zone = process.env.TZ;
  process.env.TZ = 'Europe/Amsterdam';
  try {
    const covered = { from: '2026-10-01T00:00:00Z', to: '2026-12-31T00:00:00Z' };
    const newYork = { id: 'ny', title: 'Call', start: '2026-12-21T04:00:00-05:00', end: '2026-12-21T05:00:00-05:00' };
    assert.equal(calendarOverlaps({ date: '2026-12-21', time: '10:30' }, [newYork], covered).length, 1);
    assert.equal(calendarOverlaps({ date: '2026-12-21', time: '11:00' }, [newYork], covered).length, 0);
    // Clocks go back on 25 October: 10:00 is UTC+2 the day before and UTC+1 on the day.
    const before = { id: 'before', title: '', start: '2026-10-24T08:00:00Z', end: '2026-10-24T09:00:00Z' };
    const after = { id: 'after', title: '', start: '2026-10-25T09:00:00Z', end: '2026-10-25T10:00:00Z' };
    assert.deepEqual(calendarOverlaps({ date: '2026-10-24', time: '10:00' }, [before, after], covered), [before]);
    assert.deepEqual(calendarOverlaps({ date: '2026-10-25', time: '10:00' }, [before, after], covered), [after]);
    assert.deepEqual(calendarOverlaps({ date: '2026-10-25', time: '09:00' }, [before, after], covered), []);
  } finally {
    if (zone === undefined) delete process.env.TZ; else process.env.TZ = zone;
  }
});

test('busyTimeText names the days only when the entry runs into another one', () => {
  const local = (day, hour) => new Date(2026, 11, day, hour).toISOString();
  assert.equal(busyTimeText({ start: local(21, 10), end: local(21, 11) }), '10:00–11:00');
  assert.equal(busyTimeText({ start: local(21, 22), end: local(22, 0) }), '22:00–00:00');
  assert.match(busyTimeText({ start: local(21, 23), end: local(22, 1) }), /21 .*23:00 – 22 .*01:00/);
});

test('parseListUnsubscribe prefers one-click, then mailto, then a link', () => {
  assert.deepEqual(parseListUnsubscribe('<mailto:u@shop.example?subject=stop>, <https://shop.example/u/1>', 'List-Unsubscribe=One-Click'), { method: 'one-click', url: 'https://shop.example/u/1' });
  assert.deepEqual(parseListUnsubscribe('<mailto:u@shop.example?subject=stop>, <https://shop.example/u/1>'), { method: 'mailto', to: 'u@shop.example', subject: 'stop', body: 'unsubscribe' });
  assert.deepEqual(parseListUnsubscribe('<https://shop.example/u/1>'), { method: 'link', url: 'https://shop.example/u/1' });
  assert.equal(parseListUnsubscribe('<http://insecure.example/u>'), null);
  assert.equal(parseListUnsubscribe(''), null);
});

test('isForeignHost lets in only the two local names on the own port', () => {
  for (const host of ['localhost:8765', '127.0.0.1:8765']) assert.equal(isForeignHost(host, 8765), false, host);
  for (const host of [undefined, '', 'evil.example:8765', 'localhost', 'localhost:9999', 'localhost:8765.evil.example', '127.0.0.1.evil.example:8765']) assert.equal(isForeignHost(host, 8765), true, String(host));
});

test('isForeignOrigin lets in only the local page on its own port', () => {
  for (const origin of [undefined, '', 'http://localhost:8765', 'http://127.0.0.1:8765']) assert.equal(isForeignOrigin(origin, 8765), false, String(origin));
  for (const origin of ['http://localhost:9000', 'http://127.0.0.1:9000']) assert.equal(isForeignOrigin(origin, 9000), false, origin);
  for (const origin of ['https://example.com', 'http://localhost:9999', 'https://localhost:8765', 'http://localhost:8765.example.com', 'http://localhost', 'null']) assert.equal(isForeignOrigin(origin, 8765), true, origin);
});

test('mailFacts counts senders, unread mail, events and archive', () => {
  const now = new Date('2026-12-20T12:00:00');
  const messages = [
    { senderName: 'GitHub', isRead: false, date: '2026-12-17T06:12:00', category: 'other', events: [{ title: 'Встреча', date: '2026-12-21' }] },
    { senderName: 'GitHub', isRead: true, date: '2026-12-17T10:00:00', category: 'other' },
    { senderName: 'Банк', isRead: true, date: '2026-12-18T23:30:00', category: 'finance' }
  ];
  const archived = [{ senderName: 'GitHub', date: '2026-12-10T09:00:00' }, { senderName: 'A', date: '2026-12-11T09:00:00' }, { senderName: 'B', date: '2026-12-12T09:00:00' }];
  const facts = mailFacts({ messages, archived, categoryLabels: { other: 'Остальное', finance: 'Финансы' } }, now);
  assert.ok(facts.includes('Чаще всех тебе пишет GitHub — 3 письма. Ишь, какой настойчивый!'));
  assert.ok(facts.includes('Непрочитанных 1. Не горит, я покараулю.'));
  assert.ok(facts.some(fact => fact.startsWith('1 событие на неделе, ближайшее — «Встреча» завтра')));
  assert.ok(facts.some(fact => fact.startsWith('В 06:12 письмо прислал GitHub')));
  assert.ok(facts.some(fact => fact.startsWith('В 23:30 ночи пришло письмо')));
  const night = mailFacts({ messages: [...messages, { senderName: 'Wizz Air', isRead: true, date: '2026-12-19T00:02:00' }] }, now);
  assert.ok(night.some(fact => fact.startsWith('В 00:02 ночи пришло письмо от Wizz Air')));
  assert.ok(night.some(fact => fact.startsWith('В 06:12 письмо прислал')));
  assert.ok(facts.includes('В архиве уже 3 письма. Полка трещит, но держится.'));
});

test('mailFacts adds the record day, weekend mail, today, streak and the best discount', () => {
  const now = new Date('2026-12-20T12:00:00');
  const messages = [
    { senderName: 'A', isRead: false, date: '2026-12-15T09:00:00' },
    { senderName: 'B', isRead: true, date: '2026-12-18T09:00:00' },
    { senderName: 'C', isRead: true, date: '2026-12-18T10:00:00' },
    { senderName: 'D', isRead: true, date: '2026-12-18T11:00:00' },
    { senderName: 'E', isRead: true, date: '2026-12-19T11:00:00' },
    { senderName: 'F', isRead: true, date: '2026-12-20T08:30:00' }
  ];
  const facts = mailFacts({ messages, marketing: [{ headline: 'Скидка 25% на всё', details: 'до −60 %' }] }, now);
  assert.ok(facts.some(fact => fact.startsWith('18 декабря пришло 3 письма за день')));
  assert.ok(facts.includes('В выходные пришло 2 письма. И отдохнуть-то людям некогда…'));
  assert.ok(facts.includes('Сегодня пришло 1 письмо. Разберёмся, не впервой.'));
  assert.ok(facts.some(fact => fact.startsWith('Письма идут 3 дня подряд')));
  assert.ok(facts.some(fact => fact.startsWith('Одно письмо ждёт уже 5 дней')));
  assert.ok(!facts.some(fact => fact.includes('%') && fact.includes('Скидка')));
  assert.ok(facts.some(fact => fact.startsWith('Рекламщики прислали 1 предложение')));
  assert.ok(facts.includes('Писем от 6 разных отправителей. Целая толпа.'));
});

test('mailStats counts the mail for the owl', async () => {
  const { mailStats } = await import('./mail-helpers.js');
  const now = new Date('2026-12-20T12:00:00');
  const stats = mailStats({ messages: [{ senderName: 'A', isRead: false, date: '2026-12-20T02:00:00', category: 'finance' }, { senderName: 'A', isRead: true, date: '2026-12-19T06:00:00', category: 'finance' }], archived: [{ senderName: 'B', date: '2026-12-18T10:00:00' }], marketing: [{ senderName: 'Shop' }], categoryLabels: { finance: 'Финансы' } }, now);
  assert.equal(stats.важных_писем, 2);
  assert.equal(stats.непрочитанных, 1);
  assert.equal(stats.пришло_сегодня, 1);
  assert.deepEqual(stats.частые_отправители[0], { имя: 'A', писем: 2 });
  assert.equal(stats.ночных_с_0_до_4, 1);
  assert.equal(stats.ранних_с_4_до_8, 1);
  assert.equal(stats.в_выходные, 2);
  assert.deepEqual(stats.по_категориям, { Финансы: 2 });
  assert.deepEqual(stats.рекламу_шлют, ['Shop']);
});

test('the language of a foreign letter is recognised, Russian and unclear ones are left to the model', async () => {
  const { latinLetterLanguage } = await import('./mail-helpers.js');
  assert.equal(latinLetterLanguage('Hi Anna,\n\nCould you please confirm that the meeting is still on for Monday?'), 'английский');
  assert.equal(latinLetterLanguage('Beste Anna, wij hebben uw bestelling ontvangen en het pakket wordt morgen bezorgd.'), 'нидерландский');
  assert.equal(latinLetterLanguage('Guten Tag, Ihre Bestellung ist leider nicht verfügbar. Bitte antworten Sie auf die E-Mail.'), 'немецкий');
  assert.equal(latinLetterLanguage('Bonjour, nous avons bien reçu votre demande et vous remercions pour les documents.'), 'французский');
  assert.equal(latinLetterLanguage('Добрый день! Встреча в Zoom, ссылка: https://zoom.us/the/and/you'), '');
  assert.equal(latinLetterLanguage('OK'), '');
  assert.equal(latinLetterLanguage(''), '');
});

test('the language of a reply: a clear mismatch with the letter only', async () => {
  const { inLanguage, replyTextLanguage, toLanguage } = await import('./mail-helpers.js');
  assert.equal(replyTextLanguage('Да, приду в понедельник', 'английский'), 'русский');
  assert.equal(replyTextLanguage('Yes, Monday works for me.', 'английский'), 'английский');
  assert.equal(replyTextLanguage('Yes, I will be there and the documents are ready for you.', 'нидерландский'), 'английский');
  assert.equal(replyTextLanguage('Ik kom graag langs.', 'нидерландский'), 'нидерландский');
  assert.equal(replyTextLanguage('Tack, det passar bra.', 'шведский'), 'шведский');
  assert.equal(replyTextLanguage('OK, thanks!', 'русский'), 'другой');
  assert.equal(replyTextLanguage('Так, дякую, усі їдемо', 'украинский'), 'украинский');
  assert.equal(replyTextLanguage('Да, мы согласны', 'украинский'), 'русский');
  assert.equal(replyTextLanguage('', 'английский'), 'английский');
  assert.equal(inLanguage('английский'), 'на английском');
  assert.equal(inLanguage('другой'), 'на другом языке');
  assert.equal(inLanguage('иврит'), 'на языке «иврит»');
  assert.equal(toLanguage('немецкий'), 'на немецкий');
});

test('a letter counts as answered by a newer sent message to its sender', async () => {
  const { answeredInThread } = await import('./mail-helpers.js');
  const message = (id, minute, labelIds, headers) => ({ id, labelIds, internalDate: String(1_800_000_000_000 + minute * 60_000), payload: { headers: Object.entries(headers).map(([name, value]) => ({ name, value })) } });
  const letter = message('in1', 10, ['INBOX'], { From: 'Mary Collins <Mary@example.com>', To: 'me@example.com' });
  const reply = (minute, extra = {}, labels = ['SENT']) => message(`out${minute}`, minute, labels, { From: 'me@example.com', To: 'mary@example.com', 'In-Reply-To': '<in1>', ...extra });
  assert.equal(answeredInThread([letter, reply(20)], 'in1'), true);
  assert.equal(answeredInThread([reply(5), letter], 'in1'), false);
  assert.equal(answeredInThread([letter], 'in1'), false);
  // The sender wrote again: the new letter waits for its own answer.
  const again = message('in2', 30, ['INBOX'], { From: 'mary@example.com', To: 'me@example.com' });
  assert.equal(answeredInThread([letter, reply(20), again], 'in1'), true);
  assert.equal(answeredInThread([letter, reply(20), again], 'in2'), false);
  // Drafts, automatic answers and a forward to somebody else are not answers.
  assert.equal(answeredInThread([letter, reply(20, {}, ['DRAFT'])], 'in1'), false);
  assert.equal(answeredInThread([letter, reply(20, { 'Auto-Submitted': 'auto-replied' })], 'in1'), false);
  assert.equal(answeredInThread([letter, reply(20, { Precedence: 'bulk' })], 'in1'), false);
  assert.equal(answeredInThread([letter, reply(20, { 'Auto-Submitted': 'no' })], 'in1'), true);
  assert.equal(answeredInThread([letter, reply(20, { To: 'Alex <alex@example.com>' })], 'in1'), false);
  assert.equal(answeredInThread([letter, reply(20, { To: 'Alex <alex@example.com>', Cc: 'Mary <mary@example.com>' })], 'in1'), true);
  // The answer goes to Reply-To when the letter has one.
  const list = message('in3', 10, ['INBOX'], { From: 'forms@example.com', 'Reply-To': 'anna@example.com' });
  assert.equal(answeredInThread([list, reply(20, { To: 'anna@example.com' })], 'in3'), true);
  // A test letter to oneself is «sent» itself: only a real answer to it counts, not the next test letter.
  const own = (id, minute, headers = {}) => message(id, minute, ['SENT', 'INBOX'], { From: 'me@example.com', To: 'me@example.com', ...headers });
  assert.equal(answeredInThread([own('t1', 10)], 't1'), false);
  assert.equal(answeredInThread([own('t1', 10), own('t2', 20)], 't1'), false);
  assert.equal(answeredInThread([own('t1', 10), own('t2', 20, { 'In-Reply-To': '<t1>' })], 't1'), true);
  assert.equal(answeredInThread([letter, reply(20)], 'missing'), false);
  assert.equal(answeredInThread(undefined, 'in1'), false);
});

test('plainFact drops stiff conclusions', () => {
  assert.equal(plainFact('Волны по полосе совершены 814 раз, что свидетельствует об активном сканировании ленты.'), 'Волны по полосе совершены 814 раз.');
  assert.equal(plainFact('Доля горячих клавиш составляет всего 6%, что говорит о редком использовании шорткатов.'), 'Доля горячих клавиш — всего 6%.');
  assert.equal(plainFact('За неделю важных писем стало на 110% больше, чем в предыдущую, что заметно увеличило нагрузку на твою почту.'), 'За неделю важных писем стало на 110% больше, чем в предыдущую.');
  assert.equal(plainFact('Самый почтовый день за месяц — 20 декабря, когда пришло 14 важных писем.'), 'Самый почтовый день за месяц — 20 декабря, когда пришло 14 важных писем.');
  assert.equal(plainFact('Ты заходишь чаще по вечерам'), 'Ты заходишь чаще по вечерам.');
  assert.equal(plainFact('Среднее время до первого действия составляет 88 секунд, показывая твою медлительность при старте.'), 'Среднее время до первого действия — 88 секунд.');
});

// localStorage as the browser has it, in memory.
const memoryStore = () => {
  const items = new Map();
  return { get length() { return items.size; }, key: index => [...items.keys()][index] ?? null, getItem: key => items.get(key) ?? null, setItem: (key, value) => { items.set(key, String(value)); }, removeItem: key => { items.delete(key); } };
};
const dayLong = 86_400_000;
const reply = { text: 'Guten Tag', shown: 'немецкий', language: 'немецкий', to: 'info@moebel.example', subject: 'Re: Tisch', place: 'list', replied: false };

test('an unsent reply is saved per account and letter, with all it needs to be sent', () => {
  const store = memoryStore();
  assert.equal(saveReplyDraft(store, 'main', 'a1', { ...reply, versions: {}, undo: {}, suggestions: ['x'] }, 1_000), true);
  assert.deepEqual(readReplyDraft(store, 'main', 'a1', 2_000), { ...reply, savedAt: 1_000 });
  assert.deepEqual(Object.keys(JSON.parse(store.getItem(store.key(0)))).sort(), ['language', 'place', 'replied', 'savedAt', 'shown', 'subject', 'text', 'to']);
  assert.equal(readReplyDraft(store, 'work', 'a1', 2_000), null);
  assert.equal(readReplyDraft(store, 'main', 'a2', 2_000), null);
  saveReplyDraft(store, 'work', 'a1', { ...reply, text: 'Hallo' }, 1_000);
  store.setItem('mailRadar.lang', 'en');
  assert.deepEqual(savedReplyDrafts(store, 2_000).map(({ account, id, saved }) => [account, id, saved.text]), [['main', 'a1', 'Guten Tag'], ['work', 'a1', 'Hallo']]);
  removeReplyDraft(store, 'main', 'a1');
  assert.equal(readReplyDraft(store, 'main', 'a1', 2_000), null);
  assert.equal(readReplyDraft(store, 'work', 'a1', 2_000).text, 'Hallo');
});

test('an unsent reply is dropped after 14 days', () => {
  const store = memoryStore();
  saveReplyDraft(store, 'main', 'a1', reply, 0);
  saveReplyDraft(store, 'main', 'a2', reply, 5 * dayLong);
  assert.equal(readReplyDraft(store, 'main', 'a1', 14 * dayLong - 1).text, 'Guten Tag');
  assert.deepEqual(savedReplyDrafts(store, 14 * dayLong).map(({ id }) => id), ['a2']);
  assert.equal(store.length, 1);
});

test('broken entries and an unavailable localStorage give no reply and no error', () => {
  const store = memoryStore();
  for (const [id, value] of [['a', '{"text":'], ['b', 'null'], ['c', '{"text":5,"savedAt":1}'], ['d', '{"text":"Hi"}'], ['e', '{"text":"  ","savedAt":1}']]) store.setItem(`mailRadar.replyDraft.main.${id}`, value);
  assert.deepEqual(savedReplyDrafts(store, 2), []);
  assert.equal(store.length, 0);
  store.setItem('mailRadar.replyDraft.main.f', '{"text":"Hi","savedAt":1}');
  assert.deepEqual(readReplyDraft(store, 'main', 'f', 2), { text: 'Hi', shown: 'русский', language: 'русский', to: '', subject: '', place: 'list', replied: false, savedAt: 1 });
  const blocked = { get length() { throw new Error('blocked'); }, getItem() { throw new Error('blocked'); }, setItem() { throw new Error('full'); }, removeItem() { throw new Error('blocked'); } };
  for (const broken of [null, blocked]) {
    assert.equal(saveReplyDraft(broken, 'main', 'a', reply), false);
    assert.equal(readReplyDraft(broken, 'main', 'a'), null);
    assert.deepEqual(savedReplyDrafts(broken), []);
    removeReplyDraft(broken, 'main', 'a');
    settleReplyDrafts(broken, 'main', new Map(), () => null);
  }
});

test('an archived, trashed or answered letter loses its unsent reply; undo brings it back', () => {
  const store = memoryStore();
  const removed = new Map();
  const letters = { a: { place: 'list', replied: false }, b: { place: 'list', replied: false }, c: { place: 'list', replied: false } };
  const settle = () => settleReplyDrafts(store, 'main', removed, id => letters[id] || null, 2_000);
  const left = () => savedReplyDrafts(store, 2_000).map(({ account, id }) => `${account}:${id}`).sort();
  for (const id of ['a', 'b', 'c', 'unlisted']) saveReplyDraft(store, 'main', id, reply, 1_000);
  saveReplyDraft(store, 'work', 'a', reply, 1_000);
  settle();
  assert.equal(left().length, 5);
  letters.a.place = 'archive';
  letters.b.place = 'trash';
  letters.c.replied = true;
  settle();
  assert.deepEqual(left(), ['main:unlisted', 'work:a']);
  letters.a.place = 'list';
  letters.b.place = 'list';
  settle();
  assert.deepEqual(left(), ['main:a', 'main:b', 'main:unlisted', 'work:a']);
  assert.equal(readReplyDraft(store, 'main', 'a', 2_000).savedAt, 1_000);
  // Written on a letter that is already in the archive and answered: it stays there until the letter is trashed.
  letters.c.place = 'archive';
  saveReplyDraft(store, 'main', 'c', { ...reply, place: 'archive', replied: true }, 1_500);
  settle();
  assert.ok(left().includes('main:c'));
  letters.c.place = 'trash';
  settle();
  assert.ok(!left().includes('main:c'));
});

test('muted senders: the exact address, whatever the letter case', () => {
  assert.equal(cleanAddress(' News@Shop.Example '), 'news@shop.example');
  const isMuted = mutedFilter([{ email: 'News@Shop.example', name: 'Shop' }]);
  assert.equal(isMuted({ id: 'a', senderEmail: 'news@shop.EXAMPLE', category: 'other' }), true);
  assert.equal(isMuted({ id: 'b', senderEmail: 'sales@shop.example', category: 'other' }), false);
  assert.equal(isMuted({ id: 'c', senderEmail: 'news@shop.example.org', category: 'other' }), false);
  // The name alone says nothing: only the address is compared.
  assert.equal(isMuted({ id: 'd', senderName: 'Shop', senderEmail: 'other@mail.example', category: 'other' }), false);
  assert.equal(mutedFilter([])({ id: 'a', senderEmail: 'news@shop.example' }), false);
});

test('muted senders: security letters stay, offers in «Маркетинг» do not', () => {
  const senders = [{ email: 'no-reply@bank.example' }];
  const cache = { old: { senderEmail: 'no-reply@bank.example', category: 'security' }, ad: { category: 'security' } };
  const isMuted = mutedFilter(senders, cache);
  assert.equal(isMuted({ id: 'a', senderEmail: 'no-reply@bank.example', category: 'security' }), false);
  assert.equal(isMuted({ id: 'b', senderEmail: 'no-reply@bank.example', category: 'finance' }), true);
  // The category on the letter wins over the one in the cache; without its own the cached one counts.
  assert.equal(isMuted({ id: 'old', category: 'finance' }), true);
  assert.equal(isMuted({ id: 'old' }), false);
  assert.equal(isMuted({ id: 'ad', senderEmail: 'no-reply@bank.example', marketing: true }), true);
});

test('muted senders: letters saved without an address', () => {
  const senders = [{ email: 'news@shop.example' }];
  const isMuted = mutedFilter(senders, { known: { senderEmail: 'News@shop.example', category: 'other' }, blank: { senderEmail: '' } });
  assert.equal(isMuted({ id: 'known', category: 'other' }), true);
  assert.equal(isMuted({ id: 'blank', category: 'other' }), false);
  assert.equal(isMuted({ id: 'unknown', category: 'other' }), false);
  // An empty entry in the list does not mute every letter without an address.
  assert.equal(mutedFilter([{ email: '' }, {}])({ id: 'x', senderEmail: '' }), false);
});

test('undo does not replace a reply written after the move', () => {
  const store = memoryStore();
  const removed = new Map([['a', { ...reply, text: 'Old', savedAt: 1_000 }]]);
  saveReplyDraft(store, 'main', 'a', { ...reply, text: 'New', place: 'archive' }, 1_500);
  settleReplyDrafts(store, 'main', removed, () => ({ place: 'list', replied: false }), 2_000);
  assert.equal(readReplyDraft(store, 'main', 'a', 2_000).text, 'New');
  assert.equal(removed.size, 0);
});

const minute = 60_000;
const spent = active => active.batch().reduce((sum, item) => sum + item.to - item.from, 0);
test('active time: inputs up to 2 minutes apart are one window, longer gaps are cut', () => {
  const active = createActiveTime();
  active.touch(0);
  active.touch(2 * minute);
  active.flush(3 * minute);
  assert.deepEqual(active.batch(), [{ from: 0, to: 3 * minute }]);
  // The next input comes 5 minutes after the last one: the window ended at 4 minutes.
  active.touch(7 * minute);
  active.flush(7 * minute + 1_000);
  assert.deepEqual(active.batch(), [{ from: 0, to: 4 * minute }, { from: 7 * minute, to: 7 * minute + 1_000 }]);
});

test('active time: an untouched page and sleep add no more than 2 minutes', () => {
  const idle = createActiveTime();
  idle.touch(0);
  for (let time = minute; time <= 60 * minute; time += minute) idle.flush(time);
  assert.equal(spent(idle), 2 * minute);
  // Asleep: no timer runs for hours, then the first report or the first input comes.
  const slept = createActiveTime();
  slept.touch(0);
  slept.flush(8 * 60 * minute);
  assert.equal(spent(slept), 2 * minute);
  const woken = createActiveTime();
  woken.touch(0);
  woken.touch(8 * 60 * minute);
  woken.flush(8 * 60 * minute);
  assert.deepEqual(woken.batch(), [{ from: 0, to: 2 * minute }]);
});

test('active time: hiding or closing the page cuts the window', () => {
  const active = createActiveTime();
  active.touch(0);
  active.close(30_000);
  active.flush(5 * minute);
  assert.deepEqual(active.batch(), [{ from: 0, to: 30_000 }]);
  active.close(6 * minute);
  assert.equal(spent(active), 30_000);
});

test('active time: a clock set back gives no reversed intervals', () => {
  const active = createActiveTime();
  active.touch(10 * minute);
  active.flush(11 * minute);
  active.flush(5 * minute);
  active.touch(5 * minute);
  active.flush(6 * minute);
  assert.deepEqual(active.batch(), [{ from: 10 * minute, to: 11 * minute }, { from: 5 * minute, to: 6 * minute }]);
});

test('active time: long windows are split, a backlog goes in batches and old intervals are dropped', () => {
  const long = createActiveTime();
  for (let time = 0; time <= 25 * minute; time += minute) long.touch(time);
  long.flush(25 * minute);
  assert.deepEqual(long.batch().map(item => (item.to - item.from) / minute), [10, 10, 5]);
  // Reported every minute without an answer: the parts are joined, still up to 10 minutes each.
  const joined = createActiveTime();
  for (let time = 0; time <= 25 * minute; time += minute) { joined.touch(time); joined.flush(time); }
  assert.deepEqual(joined.batch().map(item => (item.to - item.from) / minute), [10, 10, 5]);

  const backlog = createActiveTime();
  for (let index = 0; index < 130; index++) { backlog.touch(index * 5 * minute); backlog.close(index * 5 * minute + minute); }
  const sizes = [];
  for (let batch = backlog.batch(); batch.length; batch = backlog.batch()) { sizes.push(batch.length); backlog.confirm(batch); }
  assert.deepEqual(sizes, [60, 60, 10]);

  const old = createActiveTime();
  old.touch(0);
  old.close(minute);
  old.flush(mailTimeLimits.ageMs);
  assert.equal(old.batch().length, 1);
  old.flush(mailTimeLimits.ageMs + 1);
  assert.equal(old.batch().length, 0);
});

test('active time: a part made longer while it was being sent is sent again', () => {
  const active = createActiveTime();
  active.touch(0);
  active.flush(minute);
  const sending = active.batch();
  active.touch(minute);
  active.flush(2 * minute);
  active.confirm(sending);
  assert.deepEqual(active.batch(), [{ from: 0, to: 2 * minute }]);
  active.confirm(active.batch());
  active.flush(2 * minute + 1_000);
  assert.deepEqual(active.batch(), [{ from: 2 * minute, to: 2 * minute + 1_000 }]);
});

test('minutes as hours and minutes', () => {
  assert.deepEqual([0, 1, 59, 60, 160].map(formatMinutes), ['0 мин', '1 мин', '59 мин', '1 ч', '2 ч 40 мин']);
});

const codeLetter = (subject, snippet = '', hoursAgo = 1) => signInCode({ subject, snippet, date: new Date(now - hoursAgo * 3_600_000).toISOString() }, now.getTime());

test('a one-time code next to clear words is found', () => {
  for (const [code, subject, snippet] of [
    ['482913', 'Your verification code is 482913'],
    ['482913', 'Your sign-in code', 'Use 482913 as your sign-in code. It expires in 10 minutes.'],
    ['482913', '482913 is your Acme code', 'Hi Anna, your code: 482913. Never share it.'],
    ['482913', 'G-482913 is your Google verification code'],
    ['482913', 'Sign in to Acme', 'Enter this code to sign in to your account: 482 913 This code is valid for 10 minutes'],
    ['482913', 'Acme', 'Your one-time passcode is 482-913.'],
    ['482913', 'Confirm your email', 'Enter the code below to confirm your address. 482913 If you did not ask for it, ignore this email.'],
    ['482913', 'Your verification code', 'Your verification code Hi Anna, use it to finish signing in 482913 Thanks'],
    ['R7K2P', 'Your access code', 'Here is your security code: R7K2P'],
    ['1234', 'Код подтверждения: 1234'],
    ['4821', 'Вход в Acme', 'Ваш код для входа — 4821. Никому его не сообщайте.'],
    ['482913', 'Acme', '482913 — ваш код подтверждения'],
    ['482913', 'Одноразовый пароль', 'Одноразовый пароль: 482913'],
    ['482913', 'Ihr Bestätigungscode', 'Ihr Bestätigungscode lautet 482913'],
    ['482913', 'Acme', '482913 ist dein Sicherheitscode'],
    ['482913', 'Je verificatiecode', 'Je verificatiecode is: 482913'],
    ['482913', 'Acme', 'Votre code de vérification est : 482913'],
    ['482913', 'Acme', 'Tu código de verificación es 482913'],
    ['482913', 'Your verification code for the card ending in 1234 is 482913'],
    ['482913', 'Booking.com: your verification code', 'Your verification code is 482913'],
    ['482913', 'Acme', 'Don&#8217;t share this code: 482913']
  ]) assert.equal(codeLetter(subject, snippet), code, `${subject} | ${snippet || ''}`);
});

test('other numbers are not taken for a one-time code', () => {
  for (const [subject, snippet] of [
    ['Security alert', 'New sign-in from a Mac in Berlin on 27 December 2026.'],
    ['Order 482913 confirmed', 'Your order 482913 is on its way.'],
    ['Your code for order 482913'], ['Verification code sent', 'We sent a code to your phone. Order: 482913'],
    ['Ваш код отправлен', 'Код отправлен в приложение. Номер заказа: 482913'],
    ['Your verification code', '© 2026 Acme'], ['Security code: 2026'],
    ['Your code', 'The code is €4821'], ['Your code', 'Your code: 4821 EUR'], ['Код: 1500 ₽'], ['Код: 1500 руб.'], ['Your code: 1,234.50'],
    ['Your promo code: 48213'], ['Use code 48213 for 20% off'], ['Ваш промокод: 48213'], ['Ваш код скидки: 48213'], ['Dein Rabattcode: 48213'], ['Zip code: 94105'], ['Error code: 5031'], ['Код ошибки: 5031'],
    ['Your flight', 'Confirmation code: R7K2PQ'],
    ['Your code', 'Your code was sent by text message. Questions? Call +31 20 123 4567'],
    ['Your verification code', 'Verification code for your account 482913'],
    ['Your security code', 'The security code of the card ending in 1234 was entered.'],
    ['Your verification code', 'Your verification code: https://acme.example/482913'],
    ['Decode 482913'], ['', ''], ['482913']
  ]) assert.equal(codeLetter(subject, snippet), '', `${subject} | ${snippet || ''}`);
  assert.equal(signInCode(), '');
});

test('two different candidates or an old letter give no code', () => {
  assert.equal(codeLetter('Your code: 482913', 'Your code: 591827'), '');
  assert.equal(codeLetter('Acme', 'Your code: 1111 or 2222'), '');
  assert.equal(codeLetter('Acme', 'Your codes are below. Code: 482913, 591827'), '');
  assert.equal(codeLetter('Acme', 'Your code: 482913 591827'), '');
  assert.equal(codeLetter('Your code: 482913', '', 23.9), '482913');
  assert.equal(codeLetter('Your code: 482913', '', 24), '');
  assert.equal(signInCode({ subject: 'Your code: 482913' }), '');
});

const noticeLetter = (change = {}) => ({ senderName: 'Anna', subject: 'Lunch', headline: 'Lunch on Friday', summary: 'Anna asks about lunch. She suggests Friday.', snippet: 'Hi, lunch on Friday?', date: new Date(now - 3_600_000).toISOString(), ...change });
const codeLetterParts = { senderName: 'Acme', subject: 'Sign in to Acme', headline: 'Sign-in code', summary: 'Acme sent a code to sign in. It works for 10 minutes.', snippet: 'Your sign-in code is 482913.' };
const notice = (...letters) => mailNotice(letters, undefined, now.getTime());

test('a notification without a code names the sender and the first sentence', async () => {
  assert.deepEqual(await notice(noticeLetter()), { title: 'Anna', text: 'Anna asks about lunch.' });
  assert.deepEqual(await notice(noticeLetter(), noticeLetter({ senderName: 'Ben' })), { title: 'Anna и ещё 1', text: 'Anna asks about lunch.' });
  assert.deepEqual(await notice(noticeLetter({ senderName: '', summary: '' })), { title: 'Mail Radar', text: 'Lunch on Friday' });
  assert.deepEqual(await notice(noticeLetter({ summary: '', headline: '' })), { title: 'Anna', text: 'Lunch' });
  // Too old for a code, or two candidates.
  assert.equal((await notice(noticeLetter({ ...codeLetterParts, date: new Date(now - 25 * 3_600_000).toISOString() }))).text, 'Acme sent a code to sign in.');
  assert.equal((await notice(noticeLetter({ ...codeLetterParts, snippet: 'Your code: 482913 or 591827' }))).text, 'Acme sent a code to sign in.');
});

test('a notification starts with the one-time code of the first letter that has one', async () => {
  assert.deepEqual(await notice(noticeLetter(codeLetterParts)), { title: 'Acme', text: 'Код 482913 · Acme sent a code to sign in.' });
  assert.equal((await notice(noticeLetter({ ...codeLetterParts, subject: 'Your code: 482913', snippet: undefined }))).text, 'Код 482913 · Acme sent a code to sign in.');
  assert.equal((await notice(noticeLetter({ ...codeLetterParts, summary: '', headline: '', subject: '' }))).text, 'Код 482913');
  const other = noticeLetter({ ...codeLetterParts, senderName: 'Other', snippet: 'Your sign-in code is 591827.' });
  assert.deepEqual(await notice(noticeLetter(), noticeLetter(codeLetterParts), other), { title: 'Acme и ещё 2', text: 'Код 482913 · Acme sent a code to sign in.' });
});

test('the code label of a notification is translated, the words of the letter are not', async () => {
  for (const [code, label] of Object.entries({ en: 'Code', de: 'Code', es: 'Código', fr: 'Code', nl: 'Code' })) {
    const { tr } = createTranslator(code, JSON.parse(readFileSync(new URL(`./i18n/${code}.json`, import.meta.url), 'utf8')));
    // «Календарь» is an interface text too.
    const { text } = await mailNotice([noticeLetter({ ...codeLetterParts, summary: 'Календарь' })], async value => tr(value), now.getTime());
    assert.equal(text, `${label} 482913 · Календарь`, code);
  }
});

test('a date without its day number keeps the punctuation of the language', () => {
  const date = new Date(2026, 11, 18);
  const rest = (locale, options) => Object.values(dayAndMonth(date, { locale, ...options }));
  assert.deepEqual(rest('ru-RU'), ['', 'декабря']);
  assert.deepEqual(rest('en-GB'), ['', 'December']);
  assert.deepEqual(rest('de-DE'), ['.', 'Dezember']);
  assert.deepEqual(rest('es-ES'), ['', 'de diciembre']);
  assert.deepEqual(rest('fr-FR'), ['', 'décembre']);
  assert.deepEqual(rest('nl-NL'), ['', 'december']);
  assert.deepEqual(rest('de-DE', { withYear: true }), ['.', 'Dezember 2026']);
  // A narrow window: the short month, the day still apart.
  assert.deepEqual(rest('ru-RU', { short: true }), ['', 'дек.']);
  assert.deepEqual(rest('en-GB', { short: true }), ['', 'Dec']);
  assert.deepEqual(rest('de-DE', { short: true }), ['.', 'Dez.']);
});

test('a text of the model in another language than the interface', async () => {
  const { isOtherLanguage } = await import('./mail-helpers.js');
  for (const text of ['An exhibition of early colour photographs opens', 'World Museum Day', 'City Energy writes most often: 6 emails this month.', 'Сова is a nocturnal bird of prey']) assert.equal(isOtherLanguage(text, 'русский'), true, text);
  for (const text of ['', '1905', 'Вышла Microsoft Windows 95', 'Чаще всех пишет City Energy: 6 писем за месяц.', 'День короля (Koningsdag)', 'Журнал The New Yorker напечатал первый номер']) assert.equal(isOtherLanguage(text, 'русский'), false, text);
  assert.equal(isOtherLanguage('Открылся музей фотографии', 'английский'), true);
  assert.equal(isOtherLanguage('The owl is one of the birds that you can hear at night', 'немецкий'), true);
  assert.equal(isOtherLanguage('Die Eule ist nicht nur in der Nacht wach', 'немецкий'), false);
  // Too short to be sure: left as it is.
  assert.equal(isOtherLanguage('Tag der Museen', 'английский'), false);
});

test('one Gmail address in one form', () => {
  assert.equal(gmailKey(' Anna.Lang@Gmail.com '), gmailKey('annalang@googlemail.com'));
  assert.notEqual(gmailKey('anna.lang@example.com'), gmailKey('annalang@example.com'));
  assert.equal(gmailKey(''), '@');
});

test('the client file of Google Cloud: what is taken from it and what is wrong with it', () => {
  const redirect = 'http://localhost:8765/oauth2callback';
  const web = { client_id: '1-x.apps.googleusercontent.com', project_id: 'mail', client_secret: 'secret', redirect_uris: ['http://localhost:1/x', redirect] };
  assert.deepEqual(parseGoogleClient(JSON.stringify({ web }), redirect), { clientId: web.client_id, clientSecret: 'secret' });
  assert.deepEqual(parseGoogleClient(JSON.stringify({ web }), 'http://localhost:8770/oauth2callback'), { problem: 'redirect' });
  assert.deepEqual(parseGoogleClient(JSON.stringify({ web: { ...web, redirect_uris: undefined } }), redirect), { problem: 'redirect' });
  assert.deepEqual(parseGoogleClient(JSON.stringify({ installed: web }), redirect), { problem: 'desktop' });
  for (const text of ['', 'not json', 'null', '[]', '{"type":"service_account"}', JSON.stringify({ web: { ...web, client_secret: undefined } }), JSON.stringify({ web: { ...web, client_id: 'x' } })]) assert.deepEqual(parseGoogleClient(text, redirect), { problem: 'file' }, text);
});

test('the step of the guide for an error of Google', () => {
  const steps = {
    'Gmail API has not been used in project 5 before or it is disabled.': 2, 'accessNotConfigured': 2, 'org_internal': 3, 'redirect_uri_mismatch': 5, 'deleted_client': 5,
    'invalid_client: The provided client secret is invalid.': 6, 'unauthorized_client': 6, 'access_denied': 7, 'invalid_grant: Bad Request': 7, 'Request had insufficient authentication scopes.': 7,
    'server_error': 0, '': 0
  };
  for (const [error, step] of Object.entries(steps)) assert.equal(googleSetupStep(error), step, error);
});
