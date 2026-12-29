// First: the page starts in this order.
import './day-popover.js';
import { feedbackStore, isRejected, rateText, ratingOf } from '../feedback.js';
import { tr } from '../i18n.js';
import { dayFactsBlock, dayFactsCache, refreshDayFacts } from './calendar.js';
import { api } from './connection.js';
import { $ } from './language.js';
import { hideToastLine, setMessage, showToast, toastSeq } from './notices.js';
import { dropRejectedLines, prepareOwlMailFacts } from './owl-talk.js';
import { todaySheet } from './today.js';

// Likes and dislikes (feedback.js) of what Mail Radar says by itself: facts of the day, the owl, the mouse. The server keeps
// them, and the page knows them too: a rejected text is gone at once, and the next one is picked by weight.
export let feedback = feedbackStore(null);
let feedbackTotal = 0; // of all accounts, for «Очистить оценки»
export let feedbackAccount = ''; // the account the owl's facts about the mail belong to
let feedbackChanges = 0;
let ratingQueue = Promise.resolve(); // one request at a time: the last press is also the last one on the server
const savedRatings = new Map(); // what the server has for the texts rated on this page
export async function loadFeedback(account = feedbackAccount) {
  feedbackAccount = account;
  await ratingQueue;
  const changes = feedbackChanges;
  try {
    const response = await fetch(`/api/feedback${account ? `?account=${encodeURIComponent(account)}` : ''}`);
    const data = response.ok ? await response.json() : null;
    if (!data?.ratings || account !== feedbackAccount) return;
    // Something was rated meanwhile: this answer is already old.
    if (changes !== feedbackChanges) return void loadFeedback();
    feedback = feedbackStore(data);
    feedbackTotal = data.total || 0;
    savedRatings.clear();
    feedbackChanged();
  } catch { }
}
// A target is a rated text: { source, text, topic, lang, account, builtIn }.
export const isAllowed = target => !isRejected(feedback, target.source, target.text, { similar: !target.builtIn });
function setRating(target, rating) {
  feedback = rateText(feedback, { ...target, rating });
  feedbackChanges++;
  feedbackChanged();
}
// Shown at once, then saved. `restore` puts back what the page changed, if the rating was not saved.
function rate(target, rating, restore) {
  const key = `${target.source} ${target.text}`;
  if (!savedRatings.has(key)) savedRatings.set(key, ratingOf(feedback, target.source, target.text));
  setRating(target, rating);
  ratingQueue = ratingQueue.then(async () => {
    try {
      const { source, text, topic, lang, account } = target;
      const data = await api('/api/feedback', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ source, text, topic, lang, account, rating }) });
      savedRatings.set(key, rating);
      feedbackTotal = data.total ?? feedbackTotal;
      renderClearFeedback();
    } catch {
      // Pressed again meanwhile: that press has its own request.
      if (ratingOf(feedback, target.source, target.text) === rating) {
        restore?.();
        setRating(target, savedRatings.get(key) || 0);
      }
      showToast('Оценка не сохранилась. Попробуйте ещё раз.');
    }
  });
}
// A rated text leaves the page at once, whatever the rating; «Отменить» brings it back with the rating it had.
function submitRating(target, rating, restore) {
  const previous = ratingOf(feedback, target.source, target.text);
  rate(target, rating, restore);
  showToast(rating > 0 ? 'Буду показывать такое чаще.' : rating < 0 ? 'Больше не покажу.' : 'Оценка снята.', { actionLabel: 'Отменить', onAction: () => {
    restore?.();
    rate(target, previous);
    // The pressed button goes away with the toast: the focus returns to the text, if it is on the page.
    [...document.querySelectorAll('.rate-buttons')].find(box => rateTargets.get(box)?.text === target.text)?.querySelector(`[data-rating="${rating || previous}"]`).focus();
  } });
}
const rateTargets = new WeakMap(); // .rate-buttons → its target
const thumbIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 11h4v9H4zM8 11l4-7c1.7 1.7 2 3.4 1.5 6H20l-1.7 10H8"/></svg>';
// 👍 and 👎; a pressed one takes the rating back. `snapshot` is called before the rating and returns `restore`.
export function rateButtons(target, { snapshot, onRate } = {}) {
  const box = document.createElement('span');
  box.className = 'rate-buttons';
  rateTargets.set(box, target);
  for (const [rating, label] of [[1, 'Нравится'], [-1, 'Не нравится']]) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `rate-button${rating < 0 ? ' is-dislike' : ''}`;
    button.dataset.rating = String(rating);
    // Translated here: the list of day facts is left alone by the page's translation.
    button.title = tr(label);
    button.setAttribute('aria-label', tr(label));
    button.innerHTML = thumbIcon;
    button.addEventListener('click', event => {
      event.stopPropagation();
      const pressed = ratingOf(feedback, target.source, target.text) === rating;
      // The clearing that still waits would take this rating too: the old ones go first.
      if (clearFeedbackTimer) clearFeedback();
      submitRating(target, pressed ? 0 : rating, snapshot?.());
      onRate?.(pressed ? 0 : rating);
    });
    box.append(button);
  }
  syncRateButtons(box);
  return box;
}
function syncRateButtons(box) {
  const target = rateTargets.get(box);
  const rating = target ? ratingOf(feedback, target.source, target.text) : 0;
  for (const button of box.children) button.setAttribute('aria-pressed', String(Number(button.dataset.rating) === rating));
}
function feedbackChanged() {
  dropRejectedLines();
  refreshDayFacts();
  document.querySelectorAll('.rate-buttons').forEach(syncRateButtons);
  renderClearFeedback();
}

// «⋯ → Ещё → Лайки и дизлайки»: switched off, there are no buttons (CSS); the ratings already given still count.
const ratingsKey = 'mailRadar.ratings';
export let ratingsOn = (() => { try { return localStorage.getItem(ratingsKey) !== 'off'; } catch { return true; } })();
function applyRatingsOn() {
  if (ratingsOn) delete document.documentElement.dataset.ratings; else document.documentElement.dataset.ratings = 'off';
  for (const button of document.querySelectorAll('[data-ratings-choice]')) button.setAttribute('aria-pressed', String((button.dataset.ratingsChoice === 'on') === ratingsOn));
}
$('.menu-ratings').addEventListener('click', event => {
  event.stopPropagation();
  const button = event.target.closest('[data-ratings-choice]');
  if (!button) return;
  ratingsOn = button.dataset.ratingsChoice === 'on';
  try { if (ratingsOn) localStorage.removeItem(ratingsKey); else localStorage.setItem(ratingsKey, 'off'); } catch { }
  applyRatingsOn();
  refreshDayFacts();
});
applyRatingsOn();

// «⋯ → Ещё → Очистить оценки»: there is no way back, so it starts only after the undo toast has expired.
let clearFeedbackTimer = 0;
let clearFeedbackToast = 0;
function renderClearFeedback() {
  $('#clear-feedback').disabled = Boolean(clearFeedbackTimer) || !feedbackTotal;
}
$('#clear-feedback').addEventListener('click', () => {
  if (clearFeedbackTimer) return;
  clearFeedbackTimer = setTimeout(clearFeedback, 6_000);
  renderClearFeedback();
  showToast('Очищаю оценки.', { actionLabel: 'Отменить', onAction: () => {
    clearTimeout(clearFeedbackTimer);
    clearFeedbackTimer = 0;
    renderClearFeedback();
    showToast('Отменено: оценки остались.');
  } });
  clearFeedbackToast = toastSeq;
});
// At once on the page, on the server in turn: a rating given after it is also saved after it.
function clearFeedback() {
  clearTimeout(clearFeedbackTimer);
  clearFeedbackTimer = 0;
  // Its «Отменить» has nothing left to undo.
  if (clearFeedbackToast === toastSeq) hideToastLine('notice');
  feedback = feedbackStore(null);
  feedbackTotal = 0;
  feedbackChanges++;
  feedbackChanged();
  const changes = feedbackChanges;
  ratingQueue = ratingQueue.then(async () => {
    try {
      await api('/api/feedback', { method: 'DELETE' });
      feedbackTotal = 0;
      savedRatings.clear();
      renderClearFeedback();
      // The rejected facts were left out by the server: they are asked for again. An open sheet with a new rating in it
      // stays as it is, or its «Отменить» could not put the fact back.
      dayFactsCache.clear();
      const block = changes === feedbackChanges && todaySheet?.querySelector('.day-facts');
      if (block) block.replaceWith(dayFactsBlock(todaySheet.dataset.date));
      void prepareOwlMailFacts();
    } catch (error) {
      setMessage(error.message, 'error');
      void loadFeedback();
    }
  });
}
void loadFeedback();
