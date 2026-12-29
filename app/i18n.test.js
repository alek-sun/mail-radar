import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { createTranslator, languages } from './i18n.js';
import { inLanguage } from './mail-helpers.js';
import { activityLabels } from './mail-stats.js';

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

// The page's script: app.js and the modules it is made of.
function pageSource() {
  const page = new URL('./page/', import.meta.url);
  const modules = fs.existsSync(page) ? fs.readdirSync(page).map(name => new URL(name, page)) : [];
  return [new URL('./app.js', import.meta.url), ...modules].map(file => fs.readFileSync(file, 'utf8')).join('\n');
}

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
  const moves = ['Письмо перемещено в архив Gmail.', 'В архив перемещено писем: 3.', 'Письмо перемещено в архив Gmail, а его события удалены из календаря Mail Radar.', 'Письмо удалено в корзину Gmail.', 'В корзину удалено писем: 3.', 'Письмо возвращено в список.', 'Письмо возвращено из корзины.', 'Возвращено писем: 3.'];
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

test('sign-in errors and the lines of the owl debug panel leave no Russian in any language', () => {
  const lines = ['Сначала добавьте GOOGLE_CLIENT_ID и GOOGLE_CLIENT_SECRET в файл .env.', 'Не удалось проверить вход через Google. Подключите аккаунт ещё раз.', 'Вход через Google не завершён. Подключите аккаунт ещё раз. Подробности: access_denied', 'Не удалось завершить вход через Google. Подключите аккаунт ещё раз.', 'Не удалось определить адрес Gmail: fetch failed', 'Вернуться на страницу',
    'Сводка за 2026-12-18', '4.2 КБ для модели', 'рассказано 3', '12 рассказано', 'последняя статья: сипуха', '5 фактов о виде «сипуха»', ', отброшено проверкой: 2', 'готово · повтор, отброшено', 'факт (о почте)', 'частые клики: pile', '1,5 ч', '2.4 с', 'макс. 12', 'Год по неделям (14)', ...Object.values(activityLabels)];
  for (const { code } of languages.filter(item => item.code !== 'ru')) {
    const translator = createTranslator(code, JSON.parse(fs.readFileSync(new URL(`./i18n/${code}.json`, import.meta.url), 'utf8')));
    for (const line of lines) assert.doesNotMatch(translator.tr(line), /[А-Яа-яЁё]/, `${code}: ${line}`);
    assert.match(translator.tr('Вход через Google не завершён. Подключите аккаунт ещё раз. Подробности: <b>access_denied</b>'), /<b>access_denied<\/b>$/);
  }
});

test('English sign-in recovery keeps the account and avoids assuming a test app', () => {
  const translator = createTranslator('en', JSON.parse(fs.readFileSync(new URL('./i18n/en.json', import.meta.url), 'utf8')));
  const address = 'person@example.com';
  for (const line of [
    `Доступ Google для ${address} истёк. Войдите заново, чтобы продолжить проверку почты.`,
    `Доступ Google для ${address} истёк. Нажмите «Войти заново» в шапке, чтобы продолжить проверку почты.`
  ]) {
    const translated = translator.tr(line);
    assert.match(translated, /person@example\.com/);
    assert.match(translated, /sign in again/i);
    assert.doesNotMatch(translated, /7 days|test app|[А-Яа-яЁё]/i);
  }
});

test('English category error preserves the underlying translated detail', () => {
  const translator = createTranslator('en', JSON.parse(fs.readFileSync(new URL('./i18n/en.json', import.meta.url), 'utf8')));
  const message = translator.tr('Не удалось: Локальная модель не смогла обработать письмо. Попробуйте ещё раз.');
  assert.match(message, /category/i);
  assert.match(message, /local model/i);
  assert.doesNotMatch(message, /[А-Яа-яЁё]/);
});

test('English recovery messages retain model names, commands and email counts', () => {
  const translator = createTranslator('en', JSON.parse(fs.readFileSync(new URL('./i18n/en.json', import.meta.url), 'utf8')));
  const missingModel = translator.tr('Не удалось проверить почту: модель llama3 не найдена в Ollama. Выполните в терминале: ollama run llama3');
  assert.match(missingModel, /llama3/);
  assert.match(missingModel, /ollama run llama3/);
  assert.match(missingModel, /check mail/i);
  assert.equal(translator.tr('Не перемещено в корзину писем: 3.'), 'Emails not moved to the bin: 3.');
});

test('English deal-search empty state names the available action', () => {
  const translator = createTranslator('en', JSON.parse(fs.readFileSync(new URL('./i18n/en.json', import.meta.url), 'utf8')));
  const action = translator.tr('Возобновить поиск предложений');
  const notice = translator.tr('Поиск предложений приостановлен. Нажмите «Возобновить поиск предложений», чтобы снова искать предложения.');
  assert.ok(notice.includes(action));
  assert.match(notice, /paused/i);
});

test('English archive notice distinguishes Gmail from the Mail Radar calendar', () => {
  const translator = createTranslator('en', JSON.parse(fs.readFileSync(new URL('./i18n/en.json', import.meta.url), 'utf8')));
  const notice = translator.sentences('', 'Письмо перемещено в архив Gmail, а его события удалены из календаря Mail Radar.', 'Событие удалено из Google Календаря.');
  assert.match(notice, /Gmail archive/);
  assert.match(notice, /Mail Radar calendar/);
  assert.match(notice, /Google Calendar/);
  assert.doesNotMatch(notice, /[А-Яа-яЁё]/);
});

test('English reply language label names the language selected by the button', () => {
  const translator = createTranslator('en', JSON.parse(fs.readFileSync(new URL('./i18n/en.json', import.meta.url), 'utf8')));
  assert.equal(translator.tr('Показать по-русски'), 'Show in Russian');
});

test('English category guidance describes substring matching and model fallback', () => {
  const translator = createTranslator('en', JSON.parse(fs.readFileSync(new URL('./i18n/en.json', import.meta.url), 'utf8')));
  const rules = translator.tr('Перечислите слова или части адреса через запятую. Регистр не важен. Письмо попадёт в эту категорию, если его тема, имя или адрес отправителя содержит один из фрагментов, в том числе из «Маркетинга».');
  const description = translator.tr('Модель использует это описание для писем, которые не подошли под правила ниже.');
  assert.match(rules, /subject, sender name or address contains/i);
  assert.match(rules, /ignores case/i);
  assert.match(description, /emails that don't match the rules/i);
});

test('English reply confirmation names the action and selected language', () => {
  const translator = createTranslator('en', JSON.parse(fs.readFileSync(new URL('./i18n/en.json', import.meta.url), 'utf8')));
  assert.equal(translator.tr('Подтвердить отправку'), 'Confirm send');
  assert.equal(translator.tr('Отправить на английском?'), 'Send reply in English?');
});

test('recovery and deal notices name their actual actions in every translation', () => {
  const email = 'person@example.com';
  for (const { code } of languages.filter(item => item.code !== 'ru')) {
    const translator = createTranslator(code, JSON.parse(fs.readFileSync(new URL(`./i18n/${code}.json`, import.meta.url), 'utf8')));
    const signIn = translator.tr('Войти заново');
    const reauth = translator.tr(`Доступ Google для ${email} истёк. Нажмите «Войти заново» в шапке, чтобы продолжить проверку почты.`);
    assert.ok(reauth.includes(signIn), `${code}: sign-in action`);
    assert.ok(reauth.includes(email), `${code}: account`);
    assert.doesNotMatch(reauth, /[А-Яа-яЁё]/, code);
    assert.ok(translator.tr('Нажмите «Обновить доступ Gmail», чтобы менять статус прочитанности писем.').includes(translator.tr('Обновить доступ Gmail')), `${code}: Gmail action`);
    assert.ok(translator.tr('Поиск предложений приостановлен. Нажмите «Возобновить поиск предложений», чтобы снова искать предложения.').includes(translator.tr('Возобновить поиск предложений')), `${code}: deal action`);
    const model = translator.tr('Не удалось проверить почту: модель llama3 не найдена в Ollama. Выполните в терминале: ollama run llama3');
    assert.ok(model.includes('ollama run llama3'), `${code}: model command`);
    assert.doesNotMatch(model, /[А-Яа-яЁё]/, code);
  }
});

test('Russian source accurately describes reauthentication, archive and send confirmation', () => {
  const app = pageSource();
  const reauth = app.slice(app.indexOf('function renderReauth('), app.indexOf('\n}', app.indexOf('function renderReauth(')));
  assert.doesNotMatch(reauth, /7 дней|тестовое приложение|тестовое OAuth/);
  assert.match(reauth, /Войти заново/);
  const russian = createTranslator('ru');
  const archive = russian.tr('Письмо перемещено в архив Gmail, а его события удалены из календаря Mail Radar.');
  assert.match(archive, /архив Gmail/);
  assert.match(archive, /календаря Mail Radar/);
  assert.match(app, /Подтвердить отправку/);
});

test('reply language and archive notices are accurate in each translation', () => {
  const expected = {
    en: ['Show in Russian', /Gmail archive/, /Mail Radar calendar/],
    de: ['Auf Russisch anzeigen', /Gmail-Archiv/, /Mail-Radar-Kalender/],
    es: ['Mostrar en ruso', /archivo de Gmail/, /calendario de Mail Radar/],
    fr: ['Afficher en russe', /archivé dans Gmail/, /calendrier Mail Radar/],
    nl: ['In het Russisch weergeven', /Gmail-archief/, /Mail Radar-agenda/]
  };
  for (const [code, [label, gmail, calendar]] of Object.entries(expected)) {
    const translator = createTranslator(code, JSON.parse(fs.readFileSync(new URL(`./i18n/${code}.json`, import.meta.url), 'utf8')));
    assert.equal(translator.tr('Показать по-русски'), label);
    const notice = translator.sentences('', 'Письмо перемещено в архив Gmail, а его события удалены из календаря Mail Radar.', 'Событие удалено из Google Календаря.');
    assert.match(notice, gmail);
    assert.match(notice, calendar);
    assert.match(notice, /Google/);
    assert.doesNotMatch(notice, /[А-Яа-яЁё]/, code);
  }
});

test('the question on the send button fits its row at 390 px in every language', () => {
  const names = ['русский', 'английский', 'нидерландский', 'немецкий', 'французский', 'испанский', 'итальянский', 'португальский', 'польский', 'украинский', 'другой'];
  for (const { code } of languages) {
    const translator = createTranslator(code, code === 'ru' ? {} : JSON.parse(fs.readFileSync(new URL(`./i18n/${code}.json`, import.meta.url), 'utf8')));
    for (const question of ['Подтвердить отправку', ...names.map(name => `Отправить ${inLanguage(name)}?`)]) {
      const label = translator.tr(question);
      // «Моно» at 14 px takes 8.4 px a letter; the row has 256 px for the button, 18 of them its padding.
      assert.ok(label.length <= 28, `${code}: ${label}`);
      if (code !== 'ru') assert.doesNotMatch(label, /[А-Яа-яЁё]/, code);
    }
  }
});

test('a missing refresh token points to the account menu in every language, not to disconnecting', () => {
  const message = 'Не удалось обновить доступ Google. Откройте меню аккаунта и нажмите «Обновить доступ Google».';
  assert.ok(fs.readFileSync(new URL('./server.js', import.meta.url), 'utf8').includes(message));
  for (const { code } of languages.filter(item => item.code !== 'ru')) {
    const translator = createTranslator(code, JSON.parse(fs.readFileSync(new URL(`./i18n/${code}.json`, import.meta.url), 'utf8')));
    assert.ok(translator.tr(message).includes(translator.tr('Обновить доступ Google')), code);
  }
});

test('the page translator skips a textarea, so its hints are translated where they are written', () => {
  const app = pageSource();
  const fields = app.match(/<textarea\b[^>]*>/g);
  assert.ok(fields.some(field => field.includes('какие письма относятся к этой категории')));
  for (const field of fields) assert.doesNotMatch(field, /(?:title|aria-label|placeholder)="[^"$]*[А-Яа-яЁё]/, field);
});

test('the question before disconnecting an account is whole in every language, also without an address', () => {
  for (const { code } of languages.filter(item => item.code !== 'ru')) {
    const translator = createTranslator(code, JSON.parse(fs.readFileSync(new URL(`./i18n/${code}.json`, import.meta.url), 'utf8')));
    for (const name of ['person@example.com', translator.tr('этот аккаунт')]) {
      for (const text of [`Отключить ${name} и удалить его локальные данные Mail Radar? Письма в Gmail не изменятся.`, `Отключить ${name}? Mail Radar перестанет проверять почту, письма в Gmail не изменятся.`]) {
        const line = translator.tr(text);
        assert.ok(line.includes(name), `${code}: ${line}`);
        assert.doesNotMatch(line, /[А-Яа-яЁё]/, code);
      }
    }
    for (const label of ['Отключить аккаунт', 'Отмена']) assert.doesNotMatch(translator.tr(label), /[А-Яа-яЁё]/, code);
  }
});

test('the line above the list names Marketing, Archive and Deleted in every language, while searching too', () => {
  for (const { code } of languages.filter(item => item.code !== 'ru')) {
    const { tr, plural } = createTranslator(code, JSON.parse(fs.readFileSync(new URL(`./i18n/${code}.json`, import.meta.url), 'utf8')));
    for (const name of ['Маркетинг', 'Архив', 'Удалённые']) {
      for (const count of [0, 1, 40]) {
        const emails = `${count} ${plural(count, 'письмо', 'письма', 'писем')}`;
        assert.equal(tr(`${name} · ${emails}`), `${tr(name)} · ${emails}`, code);
      }
      const line = tr(`${name} · Найдено 2 из 40`);
      assert.equal(line, `${tr(name)} · ${tr('Найдено 2 из 40')}`, code);
      assert.doesNotMatch(line, /[А-Яа-яЁё]/, code);
    }
  }
});

test('the rule of a category reads as a description in every language', () => {
  for (const { code } of languages.filter(item => item.code !== 'ru')) {
    const translator = createTranslator(code, JSON.parse(fs.readFileSync(new URL(`./i18n/${code}.json`, import.meta.url), 'utf8')));
    for (const prefix of ['описание для модели', 'Описание для модели']) {
      const line = translator.tr(`${prefix}: Course emails`);
      assert.match(line, /: Course emails$/, code);
      assert.doesNotMatch(line, /[А-Яа-яЁё]/, code);
    }
  }
});
