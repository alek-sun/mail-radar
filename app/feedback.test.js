import assert from 'node:assert/strict';
import test from 'node:test';
import { examplesForModel, feedbackExamples, feedbackLimits, feedbackStore, isRejected, isSimilar, orderByWeight, pickWeighted, rateText, ratingOf, stemsOf, textWeight, topicOf, topicWeight } from './feedback.js';

const empty = feedbackStore(null);
const rate = (list, start = empty) => list.reduce((store, item, index) => rateText(store, { source: 'owl', topic: 'other', rating: -1, ...item }, index + 1), start);

test('a rejected text is blocked exactly, whatever its case and spaces, and only in its own source', () => {
  const store = rate([{ source: 'mouse', text: 'Пи-пи!' }]);
  assert.equal(isRejected(store, 'mouse', '  пи-ПИ! '), true);
  assert.equal(isRejected(store, 'mouse', 'Пи!'), false);
  assert.equal(isRejected(store, 'line', 'Пи-пи!'), false);
});

test('a new text with 60 % of the stems of the shorter one is a repeat', () => {
  const rejected = 'alpha bravo delta gamma kappa';
  const store = rate([{ text: rejected }]);
  assert.equal(isRejected(store, 'owl', 'alpha bravo delta omega sigma'), true); // 3 of 5
  assert.equal(isRejected(store, 'owl', 'alpha bravo theta omega sigma'), false); // 2 of 5
  assert.equal(isRejected(store, 'owl', 'alpha bravo delta omega sigma theta lambda zulus'), true); // 3 of the shorter 5
  assert.equal(isRejected(store, 'owl', 'alpha bravo delta omega sigma', { similar: false }), false); // a built-in line
  assert.equal(isRejected(store, 'mail', 'alpha bravo delta omega sigma'), false);
  // A text liked by itself stays, even when it resembles a rejected one.
  assert.equal(isRejected(rate([{ text: 'alpha bravo delta omega sigma', rating: 1 }], store), 'owl', 'alpha bravo delta omega sigma'), false);
});

test('texts with fewer than three stems match only exactly', () => {
  assert.equal(isSimilar('Мышь спит', 'Мышь спит сегодня в норке'), false);
  assert.equal(isRejected(rate([{ text: 'Мышь спит' }]), 'owl', 'Мышь спит'), true);
});

test('stems join word forms, keep accented letters whole and leave numbers out', () => {
  assert.equal(isSimilar('Важных писем на этой неделе вдвое больше: 20.', 'Важные письма этой недели, больше вдвое: 35.'), true);
  assert.deepEqual([...stemsOf('Élégante bibliothèque 1905 à Genève')], ['élégant', 'bibliot', 'genèv']);
  assert.equal(isSimilar('Die Eröffnung der Straßenbahn in München', 'Eröffnung einer Straßenbahn in München'), true);
});

test('topic weight stays between 0.25 and 3', () => {
  const many = (rating, count) => rate(Array.from({ length: count }, (_, index) => ({ text: `t${index}`, topic: 'voice', rating })));
  assert.equal(topicWeight(empty, 'owl', 'voice'), 1);
  assert.equal(topicWeight(many(1, 1), 'owl', 'voice'), 1.5);
  assert.equal(topicWeight(many(-1, 2), 'owl', 'voice'), 0.5);
  assert.equal(topicWeight(many(1, 50), 'owl', 'voice'), 3);
  assert.equal(topicWeight(many(-1, 50), 'owl', 'voice'), 0.25);
  assert.equal(topicWeight(many(1, 50), 'owl', 'body'), 1);
  assert.equal(topicWeight(many(1, 50), 'mail', 'voice'), 1);
});

test('a liked line weighs double, a fact weighs by its topic', () => {
  const store = rate([{ source: 'mouse', text: 'Пи!', rating: 1 }, { source: 'day', text: 'Открылся музей', topic: 'art', rating: 1 }]);
  assert.equal(textWeight(store, 'mouse', 'Пи!'), 2);
  assert.equal(textWeight(store, 'mouse', 'Сыр мой!'), 1);
  assert.equal(textWeight(store, 'day', 'Другой факт', 'art'), 1.5);
});

test('order is stable without ratings and picks follow the weights', () => {
  const items = [{ id: 1, w: 1 }, { id: 2, w: 1 }, { id: 3, w: 3 }];
  assert.deepEqual(orderByWeight(items, () => 1), items);
  assert.deepEqual(orderByWeight(items, item => item.w).map(item => item.id), [3, 1, 2]);
  assert.deepEqual([0, 0.21, 0.41, 0.99].map(value => pickWeighted(items, item => item.w, () => value).id), [1, 2, 3, 3]);
  assert.equal(pickWeighted([], () => 1), undefined);
});

test('one rating per text: a new one replaces it, 0 removes it', () => {
  let store = rateText(empty, { source: 'line', text: 'Чай опять остыл.', rating: 1 }, 1);
  store = rateText(store, { source: 'line', text: 'чай  опять остыл.', rating: -1 }, 2);
  assert.equal(store.ratings.length, 1);
  assert.equal(ratingOf(store, 'line', 'Чай опять остыл.'), -1);
  assert.deepEqual(rateText(store, { source: 'line', text: 'Чай опять остыл.', rating: 0 }), empty);
});

test('over the limit the oldest likes go first', () => {
  const full = { ratings: Array.from({ length: feedbackLimits.records }, (_, index) => ({ source: 'owl', text: `t${index}`, topic: 'other', lang: 'ru', rating: index === 5 || index === 9 ? 1 : -1, at: index })) };
  const once = rateText(full, { source: 'owl', text: 'new one', rating: -1 });
  assert.equal(once.ratings.length, feedbackLimits.records);
  assert.deepEqual([ratingOf(once, 'owl', 't5'), ratingOf(once, 'owl', 't9'), ratingOf(once, 'owl', 't0')], [0, 1, -1]);
  const twice = rateText(rateText(once, { source: 'owl', text: 'new two', rating: -1 }), { source: 'owl', text: 'new three', rating: -1 });
  assert.deepEqual([ratingOf(twice, 'owl', 't9'), ratingOf(twice, 'owl', 't0'), ratingOf(twice, 'owl', 'new three')], [0, 0, -1]);
});

test('damaged data becomes an empty store, wrong records are left out', () => {
  for (const value of [undefined, null, 5, 'x', [], {}, { ratings: 'x' }]) assert.deepEqual(feedbackStore(value), empty);
  const good = { source: 'owl', text: 'Факт.', topic: 'voice', lang: 'ru', rating: 1, at: 7 };
  const wrong = [null, { ...good, source: 'letter' }, { ...good, rating: 5 }, { ...good, text: ' ' }, { ...good, text: 'x'.repeat(301) }];
  assert.deepEqual(feedbackStore({ ratings: [...wrong, good] }), { ratings: [good] });
  assert.equal(topicOf('owl', 'constructor'), 'other');
  assert.equal(topicOf('line', 'voice'), 'other');
});

test('examples: the latest three of the source, only in the language the model writes in now', () => {
  const store = rate([1, 2, 3, 4].map(number => ({ text: `Факт ${number}`, lang: 'ru', rating: 1 })).concat({ text: 'An English fact', lang: 'en', rating: 1 }, { text: 'Скучный факт', lang: 'ru' }, { source: 'day', text: 'В 1900 году', lang: 'ru' }));
  assert.deepEqual(feedbackExamples(store, 'owl', 'ru'), { liked: ['Факт 4', 'Факт 3', 'Факт 2'], disliked: ['Скучный факт'] });
  assert.deepEqual(feedbackExamples(store, 'owl', 'en'), { liked: ['An English fact'], disliked: [] });
  assert.deepEqual(feedbackExamples(rate([{ source: 'mail', text: 'Acme пишет в 9:30', lang: 'ru' }]), 'mail', 'ru').disliked, ['Acme пишет в N:N']);
  assert.deepEqual(examplesForModel(store, 'line', 'ru'), {});
  assert.deepEqual(examplesForModel(store, 'day', 'ru').оценки_человека.не_понравилось, ['В 1900 году']);
});
