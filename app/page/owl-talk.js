// First: the page starts in this order.
import { wakeOwl } from './owl-mouse.js';
import { owlFactTopics, owlFacts, owlLine } from '../owl-lines.js';
import { pickWeighted, textWeight } from '../feedback.js';
import { language, languageInfo, tr } from '../i18n.js';
import { isOtherLanguage, plural } from '../mail-helpers.js';
import { $, serverKnowsLanguage } from './language.js';
import { hideOwlBubble, mouseAnswers, mouseMakesRoom, placeOwlBubble } from './owl-bubble.js';
import { owlLogAdd, renderOwlLog } from './owl-log.js';
import { lastProgress, owlPrefs } from './progress.js';
import { feedback, feedbackAccount, isAllowed, loadFeedback, rateButtons } from './ratings.js';
import { shared } from './state.js';

// The owl's speech bubble over her head: a line by her state (model-written or stock), a new one each time.
let lastOwlFact = '';
// What is rated when the owl says `text`: where it comes from is found by the text itself.
const owlTopics = new Map(owlFactTopics); // fact about owls → its topic; the model's facts are added as they come
const owlModelLines = new Set(); // lines the model wrote; all others are built in
const countLineStart = /^Эх, мышь бы поймать… а тут ещё /;
const countLine = (count, word) => `Эх, мышь бы поймать… а тут ещё ${count} ${word}.`;
function owlTarget(text) {
  if (owlMailFactsList.includes(text)) return { source: 'mail', text, topic: owlMailTopics.get(text), lang: language(), account: owlMailFactsAccount };
  if (owlTopics.has(text) || owlFactsSeen.includes(text)) {
    const builtIn = owlFactTopics.has(text);
    return { source: 'owl', text, topic: owlTopics.get(text), lang: builtIn ? 'ru' : language(), builtIn };
  }
  // The number of letters changes, the line is the same.
  if (countLineStart.test(text)) return { source: 'line', text: countLine('куча', 'писем'), lang: 'ru', builtIn: true };
  const builtIn = !owlModelLines.has(text);
  return { source: 'line', text, lang: builtIn ? 'ru' : language(), builtIn };
}
export const mouseTarget = text => ({ source: 'mouse', text, lang: 'ru', builtIn: true });
const isAllowedLine = text => isAllowed(owlTarget(text));
const targetWeight = target => textWeight(feedback, target.source, target.text, target.topic);
const owlWeight = text => targetWeight(owlTarget(text));
// A line of the owl (or, with mouseTarget, of the mouse) that is not rejected, a liked one twice as often; null when none is left.
export function pickLine(list, targetOf = owlTarget) {
  return pickWeighted(list.filter(text => isAllowed(targetOf(text))), text => targetWeight(targetOf(text))) ?? null;
}
export const pickMouseLine = list => pickLine(list, mouseTarget);
// What is ready ahead of time loses the rejected texts too.
export function dropRejectedLines() {
  for (const list of [...Object.values(owlLineQueue), owlFactsQueue]) {
    const kept = list.filter(isAllowedLine);
    if (kept.length < list.length) list.splice(0, list.length, ...kept);
  }
}
// The story: the owl would love to catch the mouse, but the letters keep her busy, so she grumbles.
export function owlGrumble(kind) {
  const left = Math.max(0, (lastProgress?.total || 0) - (lastProgress?.loaded || 0));
  const lines = {
    busy: [
      left ? countLine(left, plural(left, 'письмо', 'письма', 'писем')) : countLine('куча', 'писем'),
      'Пищит она тут! Вот разберу почту — и доберусь до тебя.',
      'Вижу, вижу тебя, мышь. Некогда мне, письма!',
      'Только на мышь нацелилась — опять конверт. Безобразие!',
      'Сначала почта, потом мышь. Порядок должен быть!',
      'Эта мышь мой сыр доест, пока я тут письма читаю… Тьфу.'
    ],
    squeak: ['Не пищи, я работаю!', 'Ш-ш! Письмо читаю.', 'Пищи-пищи. Вот закончу — поговорим.', 'Ух, распищалась тут!'],
    escaped: ['Всё разобрано. А мышь опять сыр утащила — ничего, в другой раз поймаю.', 'Почта по полочкам, а мышь — в норку. Зато письма в порядке.', 'Готово. Мышь опять удрала, хитрюга. Пойду вздремну.']
  }[kind];
  return pickLine(lines);
}
// How long a bubble stays: the mouse over it or the keyboard focus inside stops the clock, then it goes on with the time left.
export function bubbleClock(bubble, ms, done, stayAwake = () => {}) {
  let left = ms;
  let since = 0;
  let timer = 0;
  let hovered = false;
  let stopped = false;
  const held = () => !stopped && bubble.isConnected && (hovered || Boolean(bubble.querySelector(':focus-visible')));
  const update = () => {
    if (stopped) return;
    clearTimeout(timer);
    if (since) left = Math.max(0, left - (Date.now() - since));
    since = 0;
    if (held()) {
      stayAwake(5_000);
      timer = setTimeout(update, 4_000);
      return;
    }
    since = Date.now();
    stayAwake(left);
    timer = setTimeout(done, left);
  };
  // Only a real mouse hovers: after a tap there is no leaving.
  bubble.addEventListener('pointerenter', event => { if (event.pointerType === 'mouse') { hovered = true; update(); } });
  bubble.addEventListener('pointerleave', () => { hovered = false; update(); });
  bubble.addEventListener('focusin', update);
  bubble.addEventListener('focusout', () => setTimeout(update));
  update();
  return {
    held,
    stop() { stopped = true; clearTimeout(timer); }
  };
}
// A bubble with a line and its 👍/👎; a click on it puts it out. Only the line is read out, not the buttons. Any
// rating takes the bubble away at once (`hide(true)`, no fade). 👎 also calls `sayElse`, which returns the bubble with another
// line, or nothing when there is none left; «Отменить» calls `sayAgain`.
export function speechBubble(text, target, { hide, sayElse, sayAgain }) {
  const bubble = document.createElement('div');
  bubble.className = 'owl-bubble';
  const line = document.createElement('span');
  line.className = 'owl-bubble-text';
  line.setAttribute('role', 'status');
  // In the interface language at once: the bubble is placed by the size of its text.
  line.textContent = tr(text);
  line.title = 'Скрыть';
  const leave = rating => {
    const byKeyboard = Boolean(bubble.querySelector(':focus-visible'));
    const next = rating < 0 && sayElse();
    if (!next) hide(true);
    else if (byKeyboard) next.querySelector('[data-rating="-1"]').focus();
  };
  bubble.append(line, rateButtons(target, { snapshot: () => sayAgain, onRate: leave }));
  bubble.addEventListener('click', event => { event.stopPropagation(); hide(); });
  return bubble;
}
// Says a line in the bubble; with no text, a fact about the mail (now and then a grumble about the mouse instead).
// `null` is a group with every line rejected: she keeps silent. `instead`: in place of the bubble that is there now.
// Time to read a bubble: about 70 ms a character on top of 3 s, 7–14 s for the owl.
const owlBubbleMs = text => Math.min(14_000, Math.max(7_000, 3_000 + String(text || '').length * 70));
export function showOwlFact(text, { instead = false } = {}) {
  const scene = document.querySelector('.owl-scene');
  if (text === null || !scene || !scene.offsetWidth || !document.querySelector('#progress:not(.hidden)')) return;
  // What she says on her own does not take away a bubble someone is reading.
  if (text && !instead && shared.owlBubble?.clock.held()) return;
  let toMouse = false;
  if (!text) {
    // What she says depends on her state: asleep (idle strip), busy with a check, or after an error.
    const panel = $('#progress');
    const state = panel.classList.contains('is-error') ? 'error' : shared.mailRefreshActive ? 'busy' : 'asleep';
    const justWoke = !instead && state === 'asleep' && Date.now() - owlWokeAt > 60_000;
    if (justWoke) owlWokeAt = Date.now();
    // Plain counts are not told any more: the observations come from the stored statistics (prepareOwlMailFacts()).
    const mailFactsNow = owlMailFactsList;
    const busyLines = [owlGrumble('busy')].filter(Boolean);
    // Facts come far more often than plain lines: about 85 % of what she says (the day's facts about the mail first, then owl facts).
    const fact = !justWoke && state !== 'error' && Math.random() < 0.85 ? nextOwlFact() : null;
    // A line the local model wrote in advance for this state, if one is ready; otherwise a stock line, so a click is never slow.
    const ready = !fact && !justWoke && Math.random() < 0.65 && owlLineQueue[state]?.shift();
    owlLogAdd({ kind: 'shown', state, source: fact ? `факт (${fact.kind})` : ready ? 'модель' : justWoke ? 'заготовка (только проснулась)' : 'заготовка', text: fact?.text || ready || null });
    if (fact) text = fact.text;
    else if (ready) {
      text = ready;
      toMouse = state === 'busy' && /мыш/i.test(text) && Math.random() < 0.6;
    } else {
      let line;
      // Owl facts: the model's fresh batch first, then the checked list; a fact once told is not told again.
      const facts = owlFactsQueue.length ? owlFactsQueue : owlFacts.filter(fact => !owlFactsSeen.includes(fact));
      for (let tries = 0; tries < 5; tries++) { line = owlLine(state, { mailFacts: mailFactsNow, busyLines, justWoke, facts, allowed: isAllowedLine, choose: list => pickWeighted(list, owlWeight) }); if (line?.text !== lastOwlFact) break; }
      // Every line she has for this state is rejected.
      if (!line) return void prefetchOwlLine(state);
      if (owlFactsQueue.includes(line.text)) owlFactsQueue.splice(owlFactsQueue.indexOf(line.text), 1);
      if (owlFactsQueue.length < 2) prefetchOwlFacts();
      text = line.text;
      toMouse = Boolean(line.toMouse);
    }
    prefetchOwlLine(state);
  }
  lastOwlFact = text;
  if ([...owlFacts, ...owlFactsGenerated].includes(text)) rememberOwlFact(text);
  recentOwlLines.push(text);
  if (recentOwlLines.length > 6) recentOwlLines.shift();
  shared.owlBubble?.clock.stop();
  shared.owlBubble?.remove();
  const bubble = shared.owlBubble = speechBubble(text, owlTarget(text), {
    hide: hideOwlBubble,
    sayElse: () => { showOwlFact('', { instead: true }); return shared.owlBubble === bubble ? null : shared.owlBubble; },
    sayAgain: () => showOwlFact(text, { instead: true })
  });
  shared.owlBubble.classList.add('is-side');
  document.body.append(shared.owlBubble);
  placeOwlBubble(shared.owlBubble, scene);
  mouseMakesRoom();
  // She talks awake: asleep, she opens her eyes while the bubble is shown.
  shared.owlBubble.clock = bubbleClock(shared.owlBubble, owlBubbleMs(text), hideOwlBubble, ms => wakeOwl(ms + 500));
  if (toMouse) setTimeout(mouseAnswers, 900);
}
let owlWokeAt = 0;
// Fun lines written by the local model (POST /api/owl-line; no mail content goes to it), one kept ready per state.
export const owlLineQueue = { asleep: [], busy: [], done: [], error: [] };
export const owlLineFetching = {};
export const recentOwlLines = [];
// Owl facts from the local model (POST /api/owl-facts, from a Wikipedia article on one owl species); told ones are remembered.
export const owlFactsQueue = [];
const owlFactsGenerated = [];
export let owlFactsFetching = false;
export let owlFactsSpecies = '';
const owlFactsSeenKey = 'mailRadar.owlFactsSeen';
export const owlFactsSeen = (() => { try { return JSON.parse(localStorage.getItem(owlFactsSeenKey) || '[]'); } catch { return []; } })();
function rememberOwlFact(text) {
  if (owlFactsSeen.includes(text)) return;
  owlFactsSeen.push(text);
  if (owlFactsSeen.length > 1_000) owlFactsSeen.splice(0, owlFactsSeen.length - 1_000);
  try { localStorage.setItem(owlFactsSeenKey, JSON.stringify(owlFactsSeen)); } catch { }
}
export async function prefetchOwlFacts() {
  if (owlFactsFetching || !owlPrefs.scene || document.documentElement.dataset.style !== 'mono') return;
  owlFactsFetching = true;
  const entry = owlLogAdd({ kind: 'owlfacts', state: 'asleep', status: 'идёт' });
  try {
    await serverKnowsLanguage;
    const response = await fetch('/api/owl-facts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ seen: owlFactsSeen.slice(-40) }) });
    const data = response.ok ? await response.json() : null;
    if (!response.ok) Object.assign(entry, { status: 'ошибка', error: (await response.json().catch(() => ({}))).error || String(response.status) });
    else {
      (data.facts || []).forEach((fact, index) => { if (!owlTopics.has(fact)) owlTopics.set(fact, data.topics?.[index]); });
      const fresh = (data.facts || []).filter(fact => !owlFactsSeen.includes(fact) && !owlFactsQueue.includes(fact) && isAllowedLine(fact));
      owlFactsQueue.push(...fresh);
      owlFactsGenerated.push(...fresh);
      owlFactsSpecies = data.debug?.species || owlFactsSpecies;
      Object.assign(entry, { status: 'готово', text: `${tr(`${fresh.length} фактов о виде «${data.debug?.species}»`)}${data.debug?.rejected?.length ? tr(`, отброшено проверкой: ${data.debug.rejected.length}`) : ''}`, debug: data.debug });
    }
  } catch (error) { Object.assign(entry, { status: 'ошибка', error: error.message }); } finally { owlFactsFetching = false; renderOwlLog(); }
}

// Observations about the mail, prepared by the model from exact statistics after the mail loads and after each check.
export let owlMailFactsList = [];
let owlMailFactsAccount = '';
const owlMailTopics = new Map();
export let owlMailStatsShown = '';
let owlMailFactsAt = null;
export let owlMailFactsDay = '';
export let owlMailStatsBytes = 0;
export let owlMailFactsFetching = false;
export async function prepareOwlMailFacts(force = false) {
  // The server keeps the statistics over time and remakes the facts only when the numbers change.
  owlMailFactsFetching = true;
  const entry = owlLogAdd({ kind: 'facts', state: 'asleep', status: 'идёт' });
  try {
    await serverKnowsLanguage;
    const response = await fetch(`/api/owl-mail-facts${force ? '?force=1' : ''}`);
    const data = response.ok ? await response.json() : null;
    if (!response.ok) Object.assign(entry, { status: 'ошибка', error: (await response.json().catch(() => ({}))).error || String(response.status) });
    else { owlMailFactsList = data.facts || []; owlMailFactsList.forEach((fact, index) => owlMailTopics.set(fact, data.topics?.[index])); owlMailFactsAccount = data.account || ''; if (owlMailFactsAccount !== feedbackAccount) void loadFeedback(owlMailFactsAccount); owlMailStatsShown = data.debug?.user || ''; owlMailFactsAt = new Date(); owlMailFactsDay = data.day || ''; owlMailStatsBytes = data.debug?.bytes || 0; Object.assign(entry, { status: 'готово', text: `${owlMailFactsList.length} фактов за ${owlMailFactsDay}`, debug: data.debug }); }
  } catch (error) { Object.assign(entry, { status: 'ошибка', error: error.message }); }
  owlMailFactsFetching = false;
  renderOwlLog();
}
// The next fact to tell: a fact of the day about the mail not yet told on this page, or an owl fact.
export const owlMailFactsTold = new Set();
function nextOwlFact() {
  // Statistics come first (9 times in 10); once all are told they come round again, skipping the last few lines.
  // The topics the person likes come first more often.
  const allowed = owlMailFactsList.filter(isAllowedLine);
  if (allowed.length && allowed.every(fact => owlMailFactsTold.has(fact))) owlMailFactsTold.clear();
  const mail = allowed.filter(fact => !owlMailFactsTold.has(fact) && !recentOwlLines.includes(fact));
  if (mail.length && Math.random() < 0.9) {
    const text = pickWeighted(mail, owlWeight);
    owlMailFactsTold.add(text);
    return { text, kind: 'о почте' };
  }
  // Once more than 200 owl facts have been told, old ones may come back now and then: not the model's facts told in another
  // interface language (the built-in ones are translated). The topics the person likes come more often.
  const old = owlFactsSeen.length > 200 && Math.random() < 0.5 ? owlFactsSeen.filter(fact => !recentOwlLines.includes(fact) && (owlFacts.includes(fact) || !isOtherLanguage(fact, languageInfo().model))) : [];
  const text = pickLine(old) || pickLine(owlFactsQueue) || pickLine(owlFacts.filter(fact => !owlFactsSeen.includes(fact)));
  if (owlFactsQueue.includes(text)) owlFactsQueue.splice(owlFactsQueue.indexOf(text), 1);
  if (owlFactsQueue.length < 2) prefetchOwlFacts();
  return text ? { text, kind: 'о совах' } : null;
}
function pickOwlMailFacts() {
  return owlMailFactsList.filter(isAllowedLine).sort(() => Math.random() - 0.5).slice(0, 3);
}
export async function prefetchOwlLine(state) {
  if (!owlPrefs.scene || document.documentElement.dataset.style !== 'mono') return;
  if ((owlLineQueue[state]?.length || 0) >= 1 || owlLineFetching[state]) return;
  owlLineFetching[state] = true;
  const entry = owlLogAdd({ kind: 'request', state, status: 'идёт', recent: [...recentOwlLines] });
  try {
    await serverKnowsLanguage;
    const response = await fetch('/api/owl-line', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ state, recent: recentOwlLines, mailFacts: pickOwlMailFacts() }) });
    const data = response.ok ? await response.json() : null;
    if (!response.ok) Object.assign(entry, { status: 'ошибка', error: (await response.json().catch(() => ({}))).error || String(response.status) });
    else Object.assign(entry, { status: data?.text ? 'готово' : 'пусто', text: data?.text, debug: data?.debug, duplicate: recentOwlLines.includes(data?.text) });
    if (data?.text) owlModelLines.add(data.text);
    if (data?.text && !recentOwlLines.includes(data.text) && isAllowedLine(data.text)) owlLineQueue[state].push(data.text);
  } catch (error) { Object.assign(entry, { status: 'ошибка', error: error.message }); } finally { owlLineFetching[state] = false; renderOwlLog(); }
}
