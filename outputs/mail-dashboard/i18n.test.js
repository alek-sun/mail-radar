import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { createTranslator, languages } from './i18n.js';

const english = createTranslator('en', {
  'Архив': 'Archive',
  'Финансы': 'Finance',
  'Пишет черновик ответа': 'Writing a reply draft',
  'В корзину Gmail: {0}.': 'Moved to the Gmail Trash: {0}.',
  'письмо|письма|писем': { one: 'letter', other: 'letters' },
  'В категории «{0}» пока нет писем.': 'No letters in “{0}” yet.',
  '{0} ч назад': { one: '{0} hour ago', other: '{0} hours ago' },
  'Заранее: {0}': 'In advance: {0}',
  'Дремлю до {0}': 'Dozing till {0}',
  '· последняя проверка {0}': '· last check {0}',
  'Что было в этот день · часовой пояс: {0}': 'On this day · time zone: {0}'
});

test('exact texts, templates and nested interface words', () => {
  assert.equal(english.tr('Архив'), 'Archive');
  assert.equal(english.tr('В категории «Финансы» пока нет писем.'), 'No letters in “Finance” yet.');
  assert.equal(english.tr('Заранее: пишет черновик ответа'), 'In advance: writing a reply draft');
  assert.equal(english.tr('Незнакомый текст'), 'Незнакомый текст');
  assert.equal(english.tr('Mail Radar'), 'Mail Radar');
});

test('plural words and plural templates follow English rules', () => {
  assert.equal(english.tr(`В корзину Gmail: 21 ${english.plural(21, 'письмо', 'письма', 'писем')}.`), 'Moved to the Gmail Trash: 21 letters.');
  assert.equal(english.plural(1, 'письмо', 'письма', 'писем'), 'letter');
  assert.equal(english.tr('1 ч назад'), '1 hour ago');
  assert.equal(english.tr('5 ч назад'), '5 hours ago');
});

test('lines joined with « · »', () => {
  assert.equal(english.tr('Дремлю до 21:00 · последняя проверка 5 ч назад'), 'Dozing till 21:00 · last check 5 hours ago');
  assert.equal(english.tr('Что было в этот день · часовой пояс: Europe/Amsterdam'), 'On this day · time zone: Europe/Amsterdam');
});

test('a notice of several sentences is translated sentence by sentence in every language', () => {
  const moves = ['Письмо перемещено в архив Gmail.', 'В архив перемещено писем: 3.', 'Письмо и его события перемещены в архив Gmail.', 'Письмо удалено в корзину Gmail.', 'В корзину удалено писем: 3.', 'Письмо возвращено в список.', 'Письмо возвращено из корзины.', 'Возвращено писем: 3.'];
  const notes = ['', 'Событие удалено из Google Календаря.', 'Событий удалено из Google Календаря: 2.', 'Событие возвращено в Google Календарь.', 'Событий возвращено в Google Календарь: 2.'];
  for (const { code } of languages.filter(item => item.code !== 'ru')) {
    const translator = createTranslator(code, JSON.parse(fs.readFileSync(new URL(`./i18n/${code}.json`, import.meta.url), 'utf8')));
    for (const move of moves) for (const note of notes) assert.doesNotMatch(translator.sentences('Вы отписались от Shop. ', move, note), /[А-Яа-яЁё]/, `${code}: ${move} ${note}`);
  }
  assert.equal(english.sentences('', 'В корзину Gmail: 2.', 'Архив'), 'Moved to the Gmail Trash: 2. Archive');
  assert.equal(createTranslator('ru').sentences('Один. ', '', 'Два.'), 'Один. Два.');
});

test('Russian needs no dictionary', () => {
  const russian = createTranslator('ru', { 'Архив': 'Archive' });
  assert.equal(russian.tr('Архив'), 'Архив');
  assert.equal(russian.plural(22, 'письмо', 'письма', 'писем'), 'письма');
});

test('a line capitalized after it was put together', () => {
  const german = createTranslator('de', { 'через {0} {1}': 'in {0} {1}', 'день|дня|дней': { one: 'Tag', other: 'Tagen' } });
  assert.equal(german.tr(`Через 20 ${german.plural(20, 'день', 'дня', 'дней')}`), 'In 20 Tagen');
});
