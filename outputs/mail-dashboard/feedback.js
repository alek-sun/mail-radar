// Likes and dislikes of the texts Mail Radar says by itself: what is stored, which text is never shown again and what is
// picked more often. Pure functions, shared by the page (app.js) and the server (server.js).

// `day` — facts of «Этот день», `mail` — the owl's facts about the mail, `owl` — her facts about owls, `line` — her other
// lines, `mouse` — the mouse's. Topics are keys for the code; the words after them are for the model.
export const feedbackTopics = {
  day: {
    art: 'искусство, музеи, архитектура', film: 'кино и театр', music: 'музыка', books: 'книги и литература', photo: 'фотография',
    tech: 'компьютеры, интернет, изобретения', science: 'наука и космос', language: 'языки и письменность', history: 'история и археология',
    people: 'рождения известных людей', other: 'остальное'
  },
  mail: {
    volume: 'сколько писем приходит', senders: 'отправители и домены', words: 'слова и темы писем', time: 'дни и часы', categories: 'категории и события',
    ads: 'реклама и магазины', habits: 'как человек пользуется сайтом', records: 'рекорды и серии', other: 'остальное'
  },
  owl: {
    hunting: 'охота и еда', senses: 'зрение и слух', body: 'тело, перья и полёт', home: 'где живут', family: 'птенцы и пары', voice: 'голос',
    size: 'размер и вес', people: 'совы и люди', other: 'остальное'
  }
};
export const feedbackSources = [...Object.keys(feedbackTopics), 'line', 'mouse'];
export const feedbackLimits = { records: 2_000, text: 300, examples: 3 };
// A new text of the model that shares this much of the shorter text's word stems with a rejected one is a repeat of it.
export const similarShare = 0.6;
const minStems = 3;

export const topicOf = (source, topic) => Object.hasOwn(feedbackTopics[source] || {}, String(topic)) ? String(topic) : 'other';
export const topicList = source => Object.entries(feedbackTopics[source]).map(([key, words]) => `${key} — ${words}`).join('; ');

const tidy = text => String(text ?? '').normalize('NFC').replace(/\s+/g, ' ').trim();
const keyOf = text => tidy(text).toLowerCase();
const isRecord = item => feedbackSources.includes(item?.source) && typeof item.text === 'string' && tidy(item.text)
  && item.text.length <= feedbackLimits.text && (item.rating === 1 || item.rating === -1);

// What the file holds; anything unreadable in it is left out.
export function feedbackStore(value) {
  const ratings = (Array.isArray(value?.ratings) ? value.ratings : []).filter(isRecord)
    .map(({ source, text, topic, lang, rating, at }) => ({ source, text: tidy(text), topic: topicOf(source, topic), lang: String(lang || ''), rating, at: Number(at) || 0 }));
  return { ratings };
}

// One rating per source and text; rating 0 takes it back. Returns a new store, the newest rating last.
export function rateText(store, { source, text, topic, lang = '', rating }, at = Date.now()) {
  const key = keyOf(text);
  const ratings = store.ratings.filter(item => item.source !== source || keyOf(item.text) !== key);
  if (rating) ratings.push({ source, text: tidy(text), topic: topicOf(source, topic), lang, rating, at });
  // Over the limit the oldest likes go first: a forgotten dislike would bring a rejected text back.
  while (ratings.length > feedbackLimits.records) ratings.splice(Math.max(0, ratings.findIndex(item => item.rating > 0)), 1);
  return { ratings };
}
// A store is never changed in place, so what is looked up in it often is worked out once.
const indexes = new WeakMap();
function indexOf(store) {
  if (!indexes.has(store)) indexes.set(store, {
    ratings: new Map(store.ratings.map(item => [`${item.source} ${keyOf(item.text)}`, item.rating])),
    rejected: store.ratings.filter(item => item.rating < 0).map(item => ({ source: item.source, stems: stemsOf(item.text) }))
  });
  return indexes.get(store);
}
export const ratingOf = (store, source, text) => indexOf(store).ratings.get(`${source} ${keyOf(text)}`) || 0;

// Rough stems of the longer words of any language: common endings cut, then the first letters. Numbers are left out, so the
// same remark with new numbers is still the same one.
export function stemsOf(text) {
  const words = keyOf(text).replace(/ё/g, 'е').match(/\p{L}{4,}/gu) || [];
  return new Set(words.map(word => {
    const cut = /[а-я]/.test(word) ? word.replace(/(ами|ями|ого|его|ому|ему|ов|ев|ей|ам|ям|ах|ях|ом|ем|ой|ий|ый|ая|ое|ые|ую|а|я|ы|и|у|ю|е|о|ь)$/, '') : word.replace(/(ing|ed|es|en|s|e)$/, '');
    return (cut.length >= 3 ? cut : word).slice(0, 7);
  }));
}
function shareStems(one, two) {
  const [small, large] = one.size <= two.size ? [one, two] : [two, one];
  return small.size >= minStems && [...small].filter(stem => large.has(stem)).length / small.size >= similarShare;
}
export const isSimilar = (one, two) => shareStems(stemsOf(one), stemsOf(two));
// Never to be shown again. `similar: false` is for built-in lines: only the very same text counts.
export function isRejected(store, source, text, { similar = true } = {}) {
  const own = ratingOf(store, source, text);
  if (own) return own < 0;
  const rejected = similar ? indexOf(store).rejected.filter(item => item.source === source) : [];
  if (!rejected.length) return false;
  const stems = stemsOf(text);
  return rejected.some(item => shareStems(item.stems, stems));
}

export function topicWeight(store, source, topic) {
  const of = topicOf(source, topic);
  let likes = 0;
  let dislikes = 0;
  for (const item of store.ratings) if (item.source === source && item.topic === of) { if (item.rating > 0) likes++; else dislikes++; }
  return Math.min(3, Math.max(0.25, (2 + likes) / (2 + dislikes)));
}
// Facts weigh by their topic; a line has none, so a liked one simply comes twice as often.
export const textWeight = (store, source, text, topic) => feedbackTopics[source] ? topicWeight(store, source, topic) : ratingOf(store, source, text) > 0 ? 2 : 1;

// One of `items` by weight; undefined for an empty list.
export function pickWeighted(items, weightOf, random = Math.random) {
  const weights = items.map(weightOf);
  let left = random() * weights.reduce((sum, weight) => sum + weight, 0);
  for (let index = 0; index < items.length; index++) { left -= weights[index]; if (left < 0) return items[index]; }
  return items.at(-1);
}
// Heavier first; equal ones keep their order.
export const orderByWeight = (items, weightOf) => items.map(item => ({ item, weight: weightOf(item) })).sort((a, b) => b.weight - a.weight).map(({ item }) => item);

// The latest liked and disliked texts of one source, only in the language the model writes in now: examples in another one
// pull its answers into that language. Digits of mail facts are masked: old numbers must not get into new facts.
export function feedbackExamples(store, source, lang, limit = feedbackLimits.examples) {
  const latest = rating => store.ratings.filter(item => item.source === source && item.lang === lang && item.rating === rating).sort((a, b) => b.at - a.at).slice(0, limit)
    .map(item => source === 'mail' ? item.text.replace(/\d+/g, 'N') : item.text);
  return { liked: latest(1), disliked: latest(-1) };
}
// The same for the user message of a prompt: nothing at all while there are no ratings.
export function examplesForModel(store, source, lang) {
  const { liked, disliked } = feedbackExamples(store, source, lang);
  if (!liked.length && !disliked.length) return {};
  return { оценки_человека: {
    ...(liked.length ? { понравилось: liked } : {}),
    ...(disliked.length ? { не_понравилось: disliked } : {}),
    как_учесть: 'Это только примеры вкуса: пиши ближе к понравившимся по теме и тону, не повторяй и не перефразируй ни одного, имена, числа и сведения из них не бери.'
  } };
}
