// What the owl says, by her state: a grumpy old granny who would love to catch the mouse but has the mail to sort.
// Pure data and a picker, so the page (app.js) and the tests can use it.

// Real owl facts, told the granny way.
export const owlFacts = [
  'А ты знала, милочка, что я голову на 270 градусов поворачиваю? То-то же. А ты шею размять не можешь.',
  'Глаза у нас, сов, в глазницах не двигаются. Вот и верчу головой, как дура старая.',
  'Мы летаем бесшумно: перья мягкие, с бахромой. Мышь и пискнуть не успеет. Обычно.',
  'Уши у сов на разной высоте — одно выше другого. Так я точно слышу, где мышь шуршит.',
  'Эти «ушки» на макушке — просто перья, для красоты. Настоящие уши по бокам спрятаны.',
  'У сов три века: верхнее, нижнее и прозрачное, чтобы моргать на лету.',
  'Мелкую добычу мы глотаем целиком, а косточки потом комочком отрыгиваем. Погадка называется. Не морщись!',
  'Сипуха за год съедает около тысячи мышей. А я вот ни одной не поймала, всё письма да письма.',
  'Самая маленькая сова — эльфовый сыч, весит граммов сорок. Как твоё письмо с вложением, примерно.',
  'Филин — самая крупная сова в Европе, крылья почти два метра. Солидная птица, не то что некоторые.',
  'Совы дальнозоркие: под клювом плохо вижу, щетинками нащупываю. Очки бы мне.',
  'Стая сов по-английски — «парламент». Вот и сидим, заседаем, письма разбираем.'
];

// Granny sayings, for the user.
export const grannySayings = [
  'Не сутулься за компьютером! Спину держи, а то станешь как я — совой.',
  'Шапку надень, на улице дует. И письма потом дочитаешь.',
  'Ой, давление скачет. Это от твоих писем, не иначе.',
  'Вот в наше время писали гусиным пером, и ничего, все живы были.',
  'Кушать будешь? Мышку не предлагаю, её ещё поймать надо.',
  'Всё в этих ваших интернетах сидишь. Сходи погуляй, погода-то какая.',
  'Спать пора, милочка. Хотя кому я говорю — я ж сова.',
  'Чаю попей, с вареньем. Письма никуда не убегут. В отличие от мышей.'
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
  'Кто тут старуху будит?! А, это ты, милочка…',
  'Ох… задремала. Что, опять письма?',
  'Не тыкай, не тыкай, я не сплю. Я глаза отдыхаю.',
  'Ну что такое? Только сон хороший снился — про мышей.'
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
  'Ох, что-то сломалось… Гугл, наверное, опять чудит.',
  'Ничего не вышло, милочка. В наше время почта хоть доходила.',
  'Ошибка какая-то. Я туда не полезу, у меня радикулит.'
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
