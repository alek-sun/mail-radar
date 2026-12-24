// Interface languages. Russian is the source: the code keeps its Russian texts, and a dictionary (i18n/<code>.json) maps
// each Russian text to the translation. Keys are the texts themselves; values inside a template are {0}, {1}…
// (`tools/i18n-extract.mjs` collects the keys). A value may be a plural object { one, few, many, other } chosen by the
// first number in the text; plural() word triples are keyed «one|few|many». Shared by the page and the server.
export const languages = [
  { code: 'ru', name: 'Русский', short: 'RU', locale: 'ru-RU', model: 'русский', prep: 'на русском', country: 'RU', flag: '🇷🇺', countryName: 'Россия', inCountry: 'в России' },
  { code: 'en', name: 'English', short: 'EN', locale: 'en-GB', model: 'английский', prep: 'на английском', country: 'GB', flag: '🇬🇧', countryName: 'Великобритания', inCountry: 'в Великобритании' },
  { code: 'de', name: 'Deutsch', short: 'DE', locale: 'de-DE', model: 'немецкий', prep: 'на немецком', country: 'DE', flag: '🇩🇪', countryName: 'Германия', inCountry: 'в Германии' },
  { code: 'es', name: 'Español', short: 'ES', locale: 'es-ES', model: 'испанский', prep: 'на испанском', country: 'ES', flag: '🇪🇸', countryName: 'Испания', inCountry: 'в Испании' },
  { code: 'fr', name: 'Français', short: 'FR', locale: 'fr-FR', model: 'французский', prep: 'на французском', country: 'FR', flag: '🇫🇷', countryName: 'Франция', inCountry: 'во Франции' },
  { code: 'nl', name: 'Nederlands', short: 'NL', locale: 'nl-NL', model: 'нидерландский', prep: 'на нидерландском', country: 'NL', flag: '🇳🇱', countryName: 'Нидерланды', inCountry: 'в Нидерландах' }
];
export const isLanguage = code => languages.some(item => item.code === code);
const cyrillic = /[А-Яа-яЁё]/;
export const languageInfo = (code = current.lang) => languages.find(item => item.code === code) || languages[0];
const pickFrom = rules => (value, number) => {
  if (typeof value === 'string') return value;
  if (!value || typeof value !== 'object') return null;
  const category = Number.isFinite(number) ? rules.select(number) : 'other';
  return value[category] ?? value.other ?? value.many ?? value.one ?? null;
};
const numberIn = text => {
  const match = String(text).match(/-?\d+(?:[.,]\d+)?/);
  return match ? Number(match[0].replace(',', '.')) : NaN;
};
const russianPlural = (count, one, few, many) => {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
};

// A translator for one language and its dictionary ({ russian: translation }); Russian needs none.
export function createTranslator(code, dictionary = {}) {
  const lang = isLanguage(code) ? code : 'ru';
  const pick = pickFrom(new Intl.PluralRules(languageInfo(lang).locale));
  const exact = new Map();
  const templates = []; // { parts: literal pieces between placeholders, order: placeholder numbers, regex, value }
  if (lang !== 'ru') for (const [key, value] of Object.entries(dictionary)) {
    if (!/\{\d+\}/.test(key)) { exact.set(key, value); continue; }
    const pieces = key.split(/\{(\d+)\}/);
    const parts = pieces.filter((_, index) => index % 2 === 0);
    const order = pieces.filter((_, index) => index % 2 === 1).map(Number);
    // A placeholder takes as little as it can, except the last one at the very end of the text.
    let body = parts.map(part => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('([\\s\\S]+?)');
    if (parts.at(-1) === '') body = `${body.slice(0, -'+?)'.length)}+)`;
    // How much Russian the template itself has: «{0} в {1}» is too little to be sure of Russian text around it.
    const letters = (parts.join('').match(/[А-Яа-яЁё]/g) || []).length;
    templates.push({ parts, order, regex: new RegExp(`^${body}$`), value, prefix: parts[0], letters });
  }
  // Longer literal text first: «В корзину Gmail: {0}.» before «{0}.»
  templates.sort((a, b) => b.parts.join('').length - a.parts.join('').length);
  const joined = templates.filter(template => template.parts.join('').includes(' · '));
  // One whole text: an exact entry, else a template whose literal pieces match (the values are translated too, when they
  // are interface words themselves). Unknown text comes back as it is.
  function tr(text) {
    if (lang === 'ru' || !text || !cyrillic.test(text)) return text;
    const direct = pick(exact.get(text), numberIn(text));
    if (direct != null) return direct;
    // Status lines are joined with « · »: a template made for the whole line, else each piece on its own (a piece after
    // the first may be keyed with its « · »).
    if (text.includes(' · ')) {
      const whole = fromTemplates(text, joined, true) ?? fromTemplates(text, joined);
      if (whole != null) return whole;
      return text.split(' · ').map((piece, index) => {
        const dotted = index ? tr(`· ${piece}`) : `· ${piece}`;
        return dotted !== `· ${piece}` ? dotted.replace(/^·\s*/, '') : tr(piece);
      }).join(' · ');
    }
    // First a template whose values are all known or not Russian at all («{0} ч{1} назад» for «3 ч 5 мин назад», not
    // «{0} мин назад» with «3 ч 5» inside), then one that keeps the person's own words inside.
    const found = fromTemplates(text, templates, true) ?? fromTemplates(text, templates);
    if (found != null) return found;
    // The page capitalizes some lines after putting them together («Через 3 дня»): tried as written in the code.
    if (/^[А-ЯЁ][а-яё]/.test(text)) {
      const lower = text[0].toLocaleLowerCase('ru-RU') + text.slice(1);
      const done = tr(lower);
      if (done !== lower) return done[0].toLocaleUpperCase(languageInfo(lang).locale) + done.slice(1);
    }
    return text;
  }
  function fromTemplates(text, list, strict = false) {
    for (const template of list) {
      if (template.prefix && !text.startsWith(template.prefix)) continue;
      const match = template.regex.exec(text);
      if (!match) continue;
      const values = template.order.map((_, index) => match[index + 1]);
      const unknown = values.filter(value => cyrillic.test(value) && part(value) === value);
      if (unknown.length && (strict || template.letters < 4)) continue;
      const byNumber = Object.fromEntries(template.order.map((number, index) => [number, values[index]]));
      const value = pick(template.value, values.map(numberIn).find(Number.isFinite));
      if (value == null) continue;
      return value.replace(/\{(\d+)\}/g, (all, number) => (number in byNumber ? part(byNumber[number]) : all));
    }
    return null;
  }
  // A value inside a template: an interface word too, maybe lowercased there («Заранее: пишет черновик»).
  // Only whole known texts: a value may be the person's own words (a category description), not to be picked apart.
  function part(value) {
    const known = text => pick(exact.get(text), numberIn(text)) ?? fromTemplates(text, templates, true);
    const done = known(value);
    if (done != null) return done;
    if (!/^[а-яё]/.test(value)) return value;
    const upper = known(value[0].toLocaleUpperCase('ru-RU') + value.slice(1));
    return upper == null ? value : upper[0].toLocaleLowerCase() + upper.slice(1);
  }
  // The word for a count: Russian forms, or the dictionary entry «one|few|many» in another language.
  function plural(count, one, few, many) {
    const word = lang === 'ru' ? null : pick(exact.get(`${one}|${few}|${many}`), count);
    return word ?? russianPlural(count, one, few, many);
  }
  // Several sentences in one line: each is a key of its own, and glued together they would match nothing (or a template
  // would swallow the next sentence), so they are translated first and joined after.
  const sentences = (...parts) => parts.map(piece => String(piece || '').trim()).filter(Boolean).map(tr).join(' ');
  return { lang, tr, plural, sentences };
}

// The page's language (the server stays Russian and makes its own translators where it needs one).
let current = createTranslator('ru');
export const language = () => current.lang;
export const uiLocale = () => languageInfo().locale;
export function setLanguage(code, dictionary) { current = createTranslator(code, dictionary); }
export const tr = text => current.tr(text);
export const sentences = (...parts) => current.sentences(...parts);
export const plural = (count, one, few, many) => current.plural(count, one, few, many);
