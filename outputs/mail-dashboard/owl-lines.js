// What the owl says, by her state: a calm, slightly grumpy and ironic owl who grumbles about the mail and the mouse (never at the user),
// with no pet names and nothing that depends on the user's gender
// and would love to catch the mouse but has the mail to sort.
// Pure data and a picker, so the page (app.js) and the tests can use it.

// Real owl facts, told the granny way, by topic (the keys of feedbackTopics.owl in feedback.js). A like or dislike of a
// built-in text is kept under its Russian text here: an edited text loses its rating.
export const owlFactTopics = new Map([
  ['Я голову на 270 градусов поворачиваю. Удобно: и письма видно, и мышь.', 'body'],
  ['Глаза у нас, сов, в глазницах не двигаются. Вот и кручу головой, как флюгер.', 'senses'],
  ['Мы летаем бесшумно: перья мягкие, с бахромой. Мышь и пискнуть не успеет. Обычно.', 'body'],
  ['Уши у сов на разной высоте — одно выше другого. Так я точно слышу, где мышь шуршит.', 'senses'],
  ['Эти «ушки» на макушке — просто перья, для красоты. Настоящие уши спрятаны по бокам.', 'body'],
  ['У сов три века: верхнее, нижнее и прозрачное, чтобы моргать на лету.', 'senses'],
  ['Мелкую добычу мы глотаем целиком, а косточки потом комочком отрыгиваем — погадка называется. Не самая аппетитная тема, прости.', 'hunting'],
  ['Сипуха за год съедает около тысячи мышей. А я вот ни одной не поймала, всё письма да письма.', 'hunting'],
  ['Самая маленькая сова — эльфовый сыч, весит граммов сорок. Кроха, а туда же — охотник.', 'size'],
  ['Филин — самая крупная сова в Европе, крылья почти два метра. Солидная птица, уважаю.', 'size'],
  ['Совы дальнозоркие: под клювом плохо вижу, щетинками нащупываю. Очки бы мне.', 'senses'],
  ['Стая сов по-английски — «парламент». Вот и заседаю тут, письма разбираю.', 'people']
]);
export const owlFacts = [...owlFactTopics.keys()];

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
  barOwl: ['Полоса не батут. Хотя волны красивые.', 'Ещё волна — и мышь уплывёт.'],
  hole: ['Никого нет дома!', 'Сплю я, сплю.', 'Кто там? Сыр принесли?', 'Стучите тише, тут нора.'],
  holeFuss: ['Хватит барабанить, дверь сломаешь!', 'Пи! Сейчас позову сову!', 'Ладно-ладно, проснулась!'],
  // Waves of the bar rocking the hole while the mouse is home.
  waves: ['Кто там качает мою нору?', 'Пи! Опять шторм!', 'Меня укачало прямо в кровати!'],
  // Crumbs of the cheese touched while the mouse is home.
  crumbs: ['Это мои крошки!', 'Крошки не трогать, это на завтрак.', 'Пи! Кто там у моего сыра?'],
  // The owl hears the knock on the mouse hole.
  knockOwl: ['Кто там стучит? Мышь всё равно не откроет.', 'Тук-тук. Это ко мне или к мыши?', 'Не стучи, мышь спит. И я почти.', 'Стучаться к мыши — дело безнадёжное.', 'Слышу стук. Почта так не стучит.']
};

export const errorLines = [
  'Ох, что-то пошло не так. Наверное, мышь провод грызёт. Подождём и попробуем ещё раз.',
  'Не вышло в этот раз. Почта и раньше, бывало, терялась.',
  'Письма застряли где-то по дороге. Я пока перья почищу, а ты попробуй ещё раз чуть позже.'
];

// Picks a line for a state: 'asleep', 'busy' or 'error'. mailFacts and busyLines come from the page (they depend on the mail).
// `allowed` leaves out what the person rejected, `choose` picks from a list (by default evenly). A group with nothing left
// gives way to the next one; null when every group is empty.
export function owlLine(state, { mailFacts = [], busyLines = [], justWoke = false, random = Math.random, facts = owlFacts, allowed = () => true, choose = list => list[Math.floor(random() * list.length)] } = {}) {
  // Each group with the share of rolls (0–1) up to which it is taken.
  const groups = state === 'error' ? [[1, errorLines], [1, grannySayings], [1, miceSayings]]
    : state === 'asleep' && justWoke ? [[1, wakeLines], [1, grannySayings], [1, miceSayings]]
    : state === 'busy' ? [[0.3, toMouseLines], [0.5, busyLines], [0.8, mailFacts], [0.9, facts], [1, miceSayings]]
    : [[0.35, mailFacts], [0.65, facts], [0.85, grannySayings], [1, miceSayings]];
  const roll = groups[0][0] < 1 ? random() : 0;
  const first = groups.findIndex(([share]) => roll < share);
  for (const [, group] of [...groups.slice(first), ...groups.slice(0, first)]) {
    const list = group.filter(allowed);
    if (list.length) return { text: choose(list), ...(group === toMouseLines ? { toMouse: true } : {}) };
  }
  return null;
}
