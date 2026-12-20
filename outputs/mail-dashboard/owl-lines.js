// What the owl says, by her state: a kind old granny who grumbles about the mail, the mouse and the times (never at the user)
// and would love to catch the mouse but has the mail to sort.
// Pure data and a picker, so the page (app.js) and the tests can use it.

// Real owl facts, told the granny way.
export const owlFacts = [
  'Знаешь, милая, я голову на 270 градусов поворачиваю. Удобно — и письма вижу, и мышь.',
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

// Granny sayings, for the user.
export const grannySayings = [
  'Ты отдыхать не забывай, милая. Письма подождут, а глаза у тебя одни.',
  'Шарф надень, если гулять пойдёшь, — на улице дует.',
  'Чайку бы сейчас, с вареньем. И письма веселее читаются.',
  'Вот в наше время писали гусиным пером. А теперь — раз, и долетело. Чудеса!',
  'Кушать будешь? Мышку не предлагаю, её ещё поймать надо.',
  'Погода-то какая — погуляла бы. Я посторожу почту.',
  'Спать пора, солнышко. Хотя кому я говорю — я ж сова.',
  'Ох, давление скачет. Это от погоды, не переживай.'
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
  'А? Я не сплю, я глаза отдыхаю. Привет, милая.',
  'Ой, это ты! А мне как раз мыши снились.',
  'Проснулась, проснулась. Чем помочь, солнышко?'
];

// To the mouse while she works, and the mouse's answers.
export const toMouseLines = [
  'Эй, серая! Сыр не трожь, это на ужин.',
  'Мышь, а мышь, посиди смирно, я сейчас письма доразберу.',
  'Не мельтеши перед глазами, окаянная!',
  'Подойди-ка поближе, не бойся… Я ж ничего. Почти.'
];
export const mouseReplies = ['Пи!', 'Пи-пи-пи!', 'Не поймаешь!', 'Сыр мой!', 'Пи? Пи.', 'Сначала письма, бабуль!'];

export const errorLines = [
  'Ох, что-то сломалось… Гугл, наверное, опять чудит. Не переживай, попробуем ещё раз.',
  'Не вышло в этот раз, милая. В наше время почта тоже, бывало, терялась.',
  'Ошибка какая-то. Я бы глянула, да радикулит. Попробуй потом ещё разок.'
];

// Picks a line for a state: 'asleep', 'busy' or 'error'. mailFacts and busyLines come from the page (they depend on the mail).
export function owlLine(state, { mailFacts = [], busyLines = [], justWoke = false, random = Math.random } = {}) {
  const from = list => list[Math.floor(random() * list.length)];
  if (state === 'error') return { text: from(errorLines) };
  if (state === 'asleep' && justWoke) return { text: from(wakeLines) };
  const roll = random();
  if (state === 'busy') {
    if (roll < 0.3) return { text: from(toMouseLines), toMouse: true };
    if (roll < 0.5 && busyLines.length) return { text: from(busyLines) };
    if (roll < 0.8 && mailFacts.length) return { text: from(mailFacts) };
    return { text: from(roll < 0.9 ? owlFacts : miceSayings) };
  }
  if (roll < 0.35 && mailFacts.length) return { text: from(mailFacts) };
  if (roll < 0.65) return { text: from(owlFacts) };
  if (roll < 0.85) return { text: from(grannySayings) };
  return { text: from(miceSayings) };
}
