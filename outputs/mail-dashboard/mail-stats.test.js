import test from 'node:test';
import assert from 'node:assert/strict';
import { compact, countWords, domainOf, langOf, mailMetaOf, mailPeriod, mergeBucket, prune, statsForModel, weekOf } from './mail-stats.js';

const day = (important, extra = {}) => ({ important, archived: 0, ads: 1, categories: { finance: important }, senders: { Bank: important }, hours: new Array(24).fill(0), adShops: {}, events: 0, eventKinds: {}, ...extra });

test('weeks are keyed by their Monday', () => {
  assert.equal(weekOf('2026-12-20'), '2026-12-14');
  assert.equal(weekOf('2026-12-14'), '2026-12-14');
});

test('old days fold into weeks, older than a year are dropped', () => {
  const store = { days: { '2026-12-20': day(1), '2026-11-02': day(2), '2026-11-03': day(3), '2025-11-01': day(9) } };
  compact(store, '2026-12-20');
  assert.deepEqual(Object.keys(store.days), ['2026-12-20']);
  assert.equal(store.weeks['2026-11-02'].important, 5);
  assert.equal(store.weeks['2026-11-02'].categories.finance, 5);
  assert.equal(store.weeks['2025-10-27'], undefined);
});

test('merging keeps averages and trims long name lists', () => {
  const senders = Object.fromEntries(Array.from({ length: 15 }, (_, index) => [`s${index}`, index]));
  const merged = mergeBucket({ firstAction: { sum: 10, count: 1 } }, { firstAction: { sum: 20, count: 1 }, senders, counts: Object.fromEntries(Array.from({ length: 15 }, (_, index) => [`a${index}`, 1])) });
  assert.deepEqual(merged.firstAction, { sum: 30, count: 2 });
  assert.equal(Object.keys(merged.senders).length, 10);
  assert.equal(Object.keys(merged.counts).length, 15);
});

test('words skip service words and merge forms', () => {
  const words = countWords(['Ваш заказ отправлен', 'Заказы и счета', 'Новое письмо: счёт']);
  assert.equal(words['заказ'], 2);
  assert.equal(words['счета'] ?? words['счет'], 2);
  assert.equal(words['ваш'], undefined);
  assert.equal(words['письмо'], undefined);
});

test('language, domain and meta of fetched mail', () => {
  assert.equal(langOf('Привет'), 'ru');
  assert.equal(langOf('Je bestelling is onderweg naar de winkel'), 'nl');
  assert.equal(langOf('Your order has shipped'), 'en');
  assert.equal(domainOf('Shop <news@mail.shop.nl>'.replace(/.*</, '').replace('>', '')), 'shop.nl');
  const meta = mailMetaOf([{ date: '2026-12-20T10:00:00', subject: 'Счёт', size: 5_000, attach: true, senderEmail: 'a@bank.ru' }, { date: '2026-12-20T11:00:00', subject: 'Hello', size: 200_000 }]);
  assert.deepEqual(meta['2026-12-20'], { all: 2, attached: 1, langs: { ru: 1, en: 1 }, sizes: { short: 1, long: 1 }, domains: { 'bank.ru': 1 } });
});

test('a period mixes days and weeks; the model summary is short', () => {
  const stats = { days: { '2026-12-20': day(2, { words: { заказ: 2 } }) }, weeks: { '2026-12-07': day(4, { words: { счет: 1 } }) }, activity: { days: { '2026-12-20': { counts: { visit: 2, archive: 3 }, hours: new Array(24).fill(0), secs: 600 } } } };
  const month = mailPeriod(stats, '2026-11-21', '2026-12-20');
  assert.equal(month.важных, 6);
  assert.deepEqual(month.слова, ['заказ', 'счет']);
  const summary = prune(statsForModel(stats, new Date('2026-12-20T12:00:00')));
  assert.equal(summary.ты_на_сайте.неделя.минут_на_странице, 10);
  assert.deepEqual(summary.заметное.новые_слова_недели, ['заказ']);
  assert.ok(JSON.stringify(summary).length < 4_000);
});
