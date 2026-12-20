// What the owl says, by her state: a calm, slightly grumpy and ironic owl who grumbles about the mail and the mouse (never at the user),
// with no pet names and nothing that depends on the user's gender
// and would love to catch the mouse but has the mail to sort.
// Pure data and a picker, so the page (app.js) and the tests can use it.

// Real owl facts, told the granny way.
export const owlFacts = [
  'Я голову на 270 градусов поворачиваю. Удобно: и письма видно, и мышь.',
  'Глаза у нас, сов, в глазницах не двигаются. Вот и кручу головой, как флюгер.',
  'Мы летаем бесшумно: перья мягкие, с бахромой. Мышь и пискнуть не успеет. Обычно.',
  'Уши у сов на разной высоте — одно выше другого. Так я точно слышу, где мышь шуршит.',
  'Эти «ушки» на макушке — просто перья, для красоты. Настоящие уши спрятаны по бокам.',
  'У сов три века: верхнее, нижнее и прозрачное, чтобы моргать на лету.',
  'Мелкую добычу мы глотаем целиком, а косточки потом комочком отрыгиваем — погадка называется. Не самая аппетитная тема, прости.',
  'Сипуха за год съедает около тысячи мышей. А я вот ни одной не поймала, всё письма да письма.',
  'Самая маленькая сова — эльфовый сыч, весит граммов сорок. Кроха, а туда же — охотник.',
  'Филин — самая крупная сова в Европе, крылья почти два метра. Солидная птица, уважаю.',
  'Совы дальнозоркие: под клювом плохо вижу, щетинками нащупываю. Очки бы мне.',
  'Стая сов по-английски — «парламент». Вот и заседаю тут, письма разбираю.'
];

// Small owl remarks, for the user.
export const grannySayings = [
  'Отдыхать тоже надо. Письма подождут, а глаза одни.',
  'На улице, похоже, дует. Хорошо, что у меня перья.',
  'Чай опять остыл. Письма всегда приходят в самый неподходящий момент.',
  'Когда-то писали гусиным пером. А теперь — раз, и долетело. Неплохо придумано.',
  'Мышь на обед не предлагаю: её ещё поймать надо.',
  'Погода хорошая. Можно погулять, а почту я посторожу.',
  'Кому-то пора спать. А у меня, как у совы, всё только начинается.',
  'Погода меняется — перья топорщатся. Верная примета.'
];

// About mice in general.
export const miceSayings = [
  'Мыши нынче пошли — наглые, сыр средь бела дня едят!',
  'Раньше мыши старших уважали. А эта — пищит и бегает.',
  'Мышь в доме — к прибыли. Или к пустому холодильнику, как повезёт.',
  'Мышка-норушка, а ведёт себя как хозяйка.',
  'Вот поймаю — будет знать, как по моей полосе бегать!'
];

// Waking her up between checks.
export const wakeLines = [
  'Ох… задремала. Что, опять письма? Сейчас, сейчас.',
  'А? Я не сплю. Я глаза отдыхаю. Привет.',
  'Ой, это ты! А мне как раз мыши снились.',
  'Проснулась, проснулась. Что у нас тут?'
];

// To the mouse while she works, and the mouse's answers.
export const toMouseLines = [
  'Эй, серая! Сыр не трожь, это на ужин.',
  'Мышь, а мышь, посиди смирно, я сейчас письма доразберу.',
  'Не мельтеши перед глазами, мышь!',
  'Подойди-ка поближе, не бойся… Я ж ничего. Почти.'
];
export const mouseReplies = ['Пи!', 'Пи-пи-пи!', 'Не поймаешь!', 'Сыр мой!', 'Пи? Пи.', 'Сначала письма, бабуль!'];

// When someone clicks around too fast (especially at things that make sounds): a quiet grumble, never at the person.
export const fussLines = [
  'Тише-тише, у меня уши не казённые.',
  'Ты так стучишь, что мышь спряталась под сыр.',
  'Это не барабан. Хотя ритм неплохой.',
  'Кнопки никуда не убегут, честное совиное.',
  'Ещё пара кликов — и я уйду пить чай.',
  'Слышу, слышу. Весь лес уже слышит.',
  'Репетируешь концерт для мыши?',
  'Перья дыбом от такого стука.',
  'Можно чуть медленнее? Я сова, а не дятел.',
  'Мышь просит передать: её уши тоже не железные.'
];

// Each pixel thing with a sound has its own answer to being clicked too fast (the mouse speaks for herself).
export const pixelFussLines = {
  mouse: ['Я не кнопка!', 'Голова кружится…', 'Пи-пи-пи! Щекотно!', 'Хватит тыкать, я бегу!'],
  cheese: ['Не мни сыр, он мышиный.', 'Сыр не резиновый, между прочим.', 'Оставь сыр в покое, мышь нервничает.'],
  cheeseMouse: ['Это мой сыр!', 'Руки прочь от сыра!', 'Пи! Не трогай!'],
  pile: ['Стопку только разобрала, а ты опять её трясёшь.', 'Письма сейчас разлетятся по всему гнезду.', 'Конверты не любят, когда их тормошат.'],
  shelf: ['Полка старая, землетрясений не выдержит.', 'Книги сейчас сами себя расставят — по полу.', 'Тише, тише, там словари.'],
  bar: ['Укачало…', 'Это полоса, а не батут!', 'Пи! Меня сейчас стошнит волнами.'],
  barOwl: ['Полоса не батут. Хотя волны красивые.', 'Ещё волна — и мышь уплывёт.']
};

export const errorLines = [
  'Ох, что-то сломалось… Гугл, наверное, опять чудит. Не переживай, попробуем ещё раз.',
  'Не вышло в этот раз. Почта и раньше, бывало, терялась.',
  'Ошибка какая-то. Подождём и попробуем ещё раз.'
];

// Picks a line for a state: 'asleep', 'busy' or 'error'. mailFacts and busyLines come from the page (they depend on the mail).
export function owlLine(state, { mailFacts = [], busyLines = [], justWoke = false, random = Math.random, facts = owlFacts } = {}) {
  const from = list => list[Math.floor(random() * list.length)];
  if (state === 'error') return { text: from(errorLines) };
  if (state === 'asleep' && justWoke) return { text: from(wakeLines) };
  const roll = random();
  if (state === 'busy') {
    if (roll < 0.3) return { text: from(toMouseLines), toMouse: true };
    if (roll < 0.5 && busyLines.length) return { text: from(busyLines) };
    if (roll < 0.8 && mailFacts.length) return { text: from(mailFacts) };
    return { text: from(roll < 0.9 && facts.length ? facts : miceSayings) };
  }
  if (roll < 0.35 && mailFacts.length) return { text: from(mailFacts) };
  if (roll < 0.65 && facts.length) return { text: from(facts) };
  if (roll < 0.85) return { text: from(grannySayings) };
  return { text: from(miceSayings) };
}
