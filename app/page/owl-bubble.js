// First: the page starts in this order.
import { bubbleClock, mouseTarget, pickLine, pickMouseLine, showOwlFact, speechBubble } from './owl-talk.js';
import { fussLines, mouseReplies, pixelFussLines } from '../owl-lines.js';
import { trackActivity } from './activity.js';
import { $ } from './language.js';
import { owlLogAdd } from './owl-log.js';
import { playMouseSqueak, playPropSound, wakeOwl } from './owl-mouse.js';
import { playOwlHoot } from './progress.js';
import { reducedMotion, shared } from './state.js';

// The mouse answers back in a little bubble of her own (only when she is on the strip).
export let mouseBubble = null;
export let mouseBubbleAnchor = null; // the mouse or her hole
// The mouse speaks now and then: at most once in 10 s; when pestered (fuss lines), after 4 s already.
let lastMouseLine = 0;
// `null` is a group with every line rejected: she keeps silent (false), as when it is too soon for a word.
export function mouseAnswers(text = '', anchor = null, { pause = 10_000, instead = false } = {}) {
  // From her hole she can answer too: the bubble then points at the hole.
  const mouse = anchor || document.querySelector('.owlet');
  if (!mouse?.offsetWidth || (!anchor && mouse.classList.contains('is-gone')) || (!text && !shared.mailRefreshActive)) return false;
  if (!instead && (Date.now() - lastMouseLine < pause || mouseBubble?.clock.held())) return false;
  const line = text === null ? null : text || pickMouseLine(mouseReplies);
  if (!line) return false;
  const hide = (atOnce = false) => { bubble.clock.stop(); if (atOnce) return bubble.remove(); bubble.classList.add('is-leaving'); setTimeout(() => bubble.remove(), 300); };
  // Another line for the same occasion, or any of her replies.
  const others = [mouseReplies, ...Object.values(pixelFussLines)].find(list => list.includes(line)) || mouseReplies;
  const bubble = speechBubble(line, mouseTarget(line), {
    hide,
    sayElse: () => mouseAnswers(pickMouseLine(others) || pickMouseLine(mouseReplies), anchor, { instead: true }) && mouseBubble,
    sayAgain: () => mouseAnswers(line, anchor, { instead: true })
  });
  bubble.classList.add('is-mouse');
  document.body.append(bubble);
  if (!placeMouseBubble(bubble, mouse)) {
    bubble.remove();
    return false;
  }
  lastMouseLine = Date.now();
  mouseBubble?.clock.stop();
  mouseBubble?.remove();
  mouseBubble = bubble;
  mouseBubbleAnchor = mouse;
  playMouseSqueak();
  bubble.clock = bubbleClock(bubble, Math.min(6_000, Math.max(3_500, 2_000 + line.length * 60)), hide);
  return true;
}
// Where a placed bubble stands in the window, whatever its animation does.
function bubbleBox(bubble) {
  const left = parseFloat(bubble.style.left) - window.scrollX;
  const top = parseFloat(bubble.style.top) - window.scrollY;
  return { left, top, right: left + bubble.offsetWidth, bottom: top + bubble.offsetHeight };
}
// 10 px apart at least: on a phone the touch areas of 👍/👎 reach out of the bubbles.
function meetsOwlBubble(box) {
  if (!shared.owlBubble?.isConnected || shared.owlBubble.classList.contains('is-leaving')) return false;
  const owl = bubbleBox(shared.owlBubble);
  return box.left < owl.right + 10 && box.right > owl.left - 10 && box.top < owl.bottom + 10 && box.bottom > owl.top - 10;
}
// Above the mouse; under the plaque where the owl's bubble is in the way (a phone). False when neither place is free.
export function placeMouseBubble(bubble, mouse) {
  const rect = mouse.getBoundingClientRect();
  if (!rect.width) return false;
  // Never wider than the plaque she runs on.
  const plaque = (mouse.closest('#progress') || document.body).getBoundingClientRect();
  const minLeft = Math.max(8, plaque.left + 8);
  const maxRight = Math.min(window.innerWidth - 8, plaque.right - 8);
  const centre = rect.left + rect.width / 2;
  bubble.style.left = '0'; // measured with the whole width free
  const place = (right, below = false) => {
    bubble.style.maxWidth = `${Math.max(120, right - minLeft)}px`;
    const width = bubble.offsetWidth;
    const height = bubble.offsetHeight;
    const left = Math.max(minLeft, Math.min(centre - 14, right - width));
    const top = below ? Math.max(rect.bottom, plaque.bottom) + 10 : rect.top - 4 - height;
    return { left, top, right: left + width, bottom: top + height };
  };
  let box = place(maxRight);
  // Never over the percent and Stop: aside, to the left of them.
  const corner = stopCorner();
  if (corner && box.right > corner.left - 6 && box.left < corner.right + 6 && box.top < corner.bottom + 4 && rect.top - 4 > corner.top - 4) box = place(corner.left - 8);
  const below = meetsOwlBubble(box);
  if (below) {
    box = place(maxRight, true);
    if (meetsOwlBubble(box)) return false;
  }
  bubble.classList.toggle('is-below', below);
  bubble.style.left = `${box.left + window.scrollX}px`;
  bubble.style.top = `${box.top + window.scrollY}px`;
  bubble.style.setProperty('--tail', `${Math.round(Math.max(10, Math.min(box.right - box.left - 10, centre - box.left)))}px`);
  return true;
}
// The owl has just begun to speak where the mouse's bubble stands: that one steps aside, or goes when there is no room.
export function mouseMakesRoom() {
  if (!mouseBubble?.isConnected || mouseBubble.classList.contains('is-leaving') || !meetsOwlBubble(bubbleBox(mouseBubble))) return;
  if (placeMouseBubble(mouseBubble, mouseBubbleAnchor)) return;
  mouseBubble.clock.stop();
  mouseBubble.remove();
}
export function hideOwlBubble(atOnce = false) {
  const bubble = shared.owlBubble;
  if (!bubble) return;
  bubble.clock.stop();
  const remove = () => { bubble.remove(); if (shared.owlBubble === bubble) { shared.owlBubble = null; owlMakesRoom(); } };
  if (atOnce) return remove();
  bubble.classList.add('is-leaving');
  setTimeout(remove, 300);
}
window.addEventListener('resize', () => { shared.owlBubble?.clock.stop(); shared.owlBubble?.remove(); shared.owlBubble = null; owlMakesRoom(); });

// The owl's bubble goes into free space in her plaque: first right of her head above the low shelf, then right of the
// shelf above the status line. Where nothing is free (a phone), the shelf and then the status line step aside while she talks
// (`.owl-talk-shelf`, `.owl-talk-phase` on #progress). The tail points left at her head.
function owlMakesRoom(...names) {
  const progress = $('#progress');
  for (const name of ['owl-talk-shelf', 'owl-talk-phase']) progress?.classList.toggle(name, names.includes(name));
}
// The percent and Stop of a running check: no bubble may cover them. Null while there is no check.
function stopCorner() {
  const boxes = [...document.querySelectorAll('#progress .progress-percent, #progress-stop')].map(element => element.getBoundingClientRect()).filter(box => box.width);
  return boxes.length ? { left: Math.min(...boxes.map(box => box.left)), right: Math.max(...boxes.map(box => box.right)), top: Math.min(...boxes.map(box => box.top)), bottom: Math.max(...boxes.map(box => box.bottom)) } : null;
}
export function placeOwlBubble(bubble, scene) {
  const progress = scene.closest('#progress');
  const plaque = (progress || document.body).getBoundingClientRect();
  const rect = scene.getBoundingClientRect();
  const headY = rect.top + rect.height * 0.34;
  const shelf = scene.querySelector('.owl-shelf')?.getBoundingClientRect();
  const boxOf = element => {
    // Text blocks count by their text, not by the full row they stretch over.
    if (element.firstElementChild || !element.textContent.trim()) return element.getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(element);
    return range.getBoundingClientRect();
  };
  const obstacles = hidden => [...(progress?.querySelectorAll('*') || [])]
    .filter(element => !element.closest('.owl-scene, .owl-bubble') && !hidden.some(name => element.closest(`.${name === 'owl-talk-phase' ? 'progress-phase' : 'x'}`)))
    .filter(element => element.getClientRects().length && (!element.firstElementChild || element.matches('svg')) && getComputedStyle(element).visibility !== 'hidden')
    .map(boxOf).filter(box => box.width > 1 && box.height > 1)
    .concat(shelf && !hidden.includes('owl-talk-shelf') ? [shelf] : []);
  const fits = (left, top, blocked) => {
    const right = Math.min(window.innerWidth, plaque.right) - 8;
    // The widest box that clears what stands to its right in its rows.
    let width = Math.min(460, right - left);
    for (let pass = 0; pass < 3; pass++) {
      if (width < 150) return null;
      bubble.style.maxWidth = `${width}px`;
      const box = { left, top, right: left + bubble.offsetWidth, bottom: top + bubble.offsetHeight };
      if (box.bottom > plaque.bottom - 6) return null;
      const hit = blocked.filter(item => item.left < box.right + 6 && item.right > box.left - 6 && item.top < box.bottom + 4 && item.bottom > box.top - 4);
      if (!hit.length) return box;
      if (hit.some(item => item.left <= left + 6)) return null;
      width = Math.min(...hit.map(item => item.left)) - 10 - left;
    }
    return null;
  };
  const headRight = rect.left + rect.width * 0.66;
  const tries = [
    [[], headRight],
    [[], shelf ? shelf.right + 10 : headRight],
    [['owl-talk-shelf'], headRight],
    [['owl-talk-shelf', 'owl-talk-phase'], headRight]
  ];
  let place = null;
  for (const [hidden, left] of tries) {
    for (const top of [plaque.top + 6, ...obstacles(hidden).filter(item => item.right > left && item.left < plaque.right && item.bottom > plaque.top + 6).map(item => item.bottom + 6)]) {
      const box = fits(left, top, obstacles(hidden));
      if (box) { place = { box, hidden }; break; }
    }
    if (place) break;
  }
  // Nothing clears even then: right of her head, below the percent and Stop, over the plaque's lower edge if need be.
  if (!place) {
    const right = Math.min(window.innerWidth, plaque.right) - 8;
    const left = Math.min(headRight, right - 150);
    bubble.style.maxWidth = `${right - left}px`;
    place = { box: { left, top: Math.max(plaque.top, stopCorner()?.bottom || 0) + 6 }, hidden: ['owl-talk-shelf', 'owl-talk-phase'] };
  }
  owlMakesRoom(...place.hidden);
  bubble.style.left = `${place.box.left + window.scrollX}px`;
  bubble.style.top = `${place.box.top + window.scrollY}px`;
  bubble.style.setProperty('--tail-y', `${Math.round(Math.max(8, Math.min(bubble.offsetHeight - 8, headY - place.box.top)))}px`);
}

// Pokes a prop: replays a short CSS effect class on the element.
export function replayPoke(element, name, ms) {
  element.classList.remove(name);
  void element.getBoundingClientRect();
  element.classList.add(name);
  clearTimeout(element[`${name}Timer`]);
  element[`${name}Timer`] = setTimeout(() => element.classList.remove(name), ms);
}
// Each pixel thing with a sound reacts on its own to fast clicking: 4 clicks within 2.5 s, about 85 times out of 100
// and at most once in 10 s per thing. The owl's general grumble waits 20 s after it.
const overclicks = {};
export function overclicked(kind) {
  const state = overclicks[kind] ??= { clicks: [], last: 0 };
  const now = Date.now();
  state.clicks.push(now);
  while (state.clicks.length && now - state.clicks[0] > 2_500) state.clicks.shift();
  if (state.clicks.length < 4 || now - state.last < 10_000) return false;
  state.last = now;
  state.clicks.length = 0;
  if (Math.random() >= 0.85) return false;
  lastFuss = now;
  return true;
}
export function pixelFuss(kind) {
  const scene = document.querySelector('.owl-scene');
  const lines = pixelFussLines;
  const owlSays = text => { if (!text) return; owlFussUntil = Date.now() + 3_500; showOwlFact(text); owlLogAdd({ kind: 'shown', state: 'asleep', source: `частые клики: ${kind}`, text }); };
  if (kind === 'mouse') { if (!reducedMotion.matches) replayPoke(document.querySelector('.owlet'), 'is-dizzy', 900); setTimeout(() => mouseAnswers(pickMouseLine(lines.mouse), null, { pause: 4_000 }), 300); }
  if (kind === 'cheese') { if (!reducedMotion.matches) replayPoke(document.querySelector('.cheese'), 'is-tumbling', 900); setTimeout(() => { if (!mouseAnswers(pickMouseLine(lines.cheeseMouse), null, { pause: 4_000 })) owlSays(pickLine(lines.cheese)); }, 300); }
  if (kind === 'pile') { if (!reducedMotion.matches) replayPoke(scene, 'is-scatter', 1_100); setTimeout(() => owlSays(pickLine(lines.pile)), 400); }
  if (kind === 'shelf') { if (!reducedMotion.matches) replayPoke(scene, 'is-quake', 1_100); setTimeout(() => owlSays(pickLine(lines.shelf)), 400); }
  if (kind === 'bar') { if (!reducedMotion.matches) replayPoke(document.querySelector('.owlet'), 'is-dizzy', 900); setTimeout(() => { if (!mouseAnswers(pickMouseLine(lines.bar), null, { pause: 4_000 })) owlSays(pickLine(lines.barOwl)); }, 300); }
}
// Pestered at home, the mouse peeks out of the hole: only her head shows, facing the cheese, then she hides again.
export function peekMouse() {
  const peek = document.querySelector('.mouse-peek');
  if (!peek || reducedMotion.matches) return;
  if (!peek.firstChild) peek.append(document.querySelector('.owlet svg').cloneNode(true));
  replayPoke(peek, 'is-peeking', 3_300);
}
// A knock on the mouse hole: «тук-тук», the hole shudders and the «z» stop for a while; the mouse sometimes answers
// from inside when she is home, and grumbles at a knocking spree.
$('.mouse-hole-rim').addEventListener('click', event => {
  event.stopPropagation();
  const hole = $('.mouse-hole');
  playPropSound('knock');
  if (!reducedMotion.matches) replayPoke(hole, 'is-knocked', 320);
  replayPoke(hole, 'is-awake', 4_000);
  const home = $('#progress').classList.contains('is-idle') || document.querySelector('.owlet')?.classList.contains('is-gone');
  // The owl hears it: she glances at the hole (asleep, she opens her eyes for a moment) and now and then remarks on it.
  const scene = document.querySelector('.owl-scene');
  if (scene?.offsetWidth) {
    wakeOwl(2_400);
    // A glance at the hole, not restarted by every knock.
    if (!reducedMotion.matches && !scene.classList.contains('is-eyeing-mouse')) replayPoke(scene, 'is-eyeing-mouse', 1_600);
  }
  let mouseSpoke = false;
  if (overclicked('hole')) {
    if (home) peekMouse();
    mouseSpoke = mouseAnswers(pickMouseLine(pixelFussLines.holeFuss), hole, { pause: 4_000 });
  }
  else if (home && Math.random() < 0.4) mouseSpoke = mouseAnswers(pickMouseLine(pixelFussLines.hole), hole);
  if (!mouseSpoke && Date.now() > owlFussUntil && Date.now() - lastKnockRemark > 30_000 && Math.random() < 0.35) {
    lastKnockRemark = Date.now();
    setTimeout(() => showOwlFact(pickLine(pixelFussLines.knockOwl)), 600);
  }
});
let lastKnockRemark = 0;
$('.cheese').addEventListener('click', event => {
  event.stopPropagation();
  replayPoke(event.currentTarget, 'is-poked', 600);
  playPropSound('cheese');
  // The mouse minds her cheese: if she is on the bar, she hops at every touch of it and now and then squeaks;
  // when she is home, touching the crumbs wakes her in the hole: a squeak from inside and, now and then, a word.
  const mouse = document.querySelector('.owlet');
  const home = $('#progress').classList.contains('is-idle') || mouse?.classList.contains('is-gone');
  if (!home && overclicked('cheese')) return pixelFuss('cheese');
  if (home) {
    const hole = $('.mouse-hole');
    replayPoke(hole, 'is-awake', 3_000);
    if (overclicked('crumbs')) { peekMouse(); setTimeout(() => mouseAnswers(pickMouseLine(pixelFussLines.crumbs), hole, { pause: 4_000 }) || playMouseSqueak(), 500); return; }
    // A word comes with its own squeak; otherwise, now and then, just a squeak.
    setTimeout(() => { if (!(Math.random() < 0.5 && mouseAnswers(pickMouseLine(pixelFussLines.crumbs), hole)) && Math.random() < 0.5) playMouseSqueak(); }, 300);
    return;
  }
  if (!mouse?.offsetWidth) return;
  if (!reducedMotion.matches && !mouse.classList.contains('is-tossed')) replayPoke(mouse, 'is-jumping', 400);
  if (Math.random() < 0.4) setTimeout(playMouseSqueak, 120);
});
$('.owl-scene').addEventListener('click', event => {
  shared.lastOwlPoke = Date.now();
  const scene = event.currentTarget;
  // The pile and the shelf have their own little shows; only the owl herself does the trick.
  if (event.target.closest('.px-pile2')) { playPropSound('pile'); if (overclicked('pile')) return pixelFuss('pile'); return replayPoke(scene, 'is-poke-pile', 900); }
  if (event.target.closest('.owl-shelf, .px-sorted')) { playPropSound('shelf'); if (overclicked('shelf')) return pixelFuss('shelf'); return replayPoke(scene, 'is-poke-shelf', 1_000); }
  if (!event.target.closest('.owl, .owl-lens')) return;
  trackActivity('owl-click');
  // Fast clicks do not restart everything: a new line at most every 1.2 s, the trick only once it is half done,
  // and nothing replaces the grumble about the clicking while it is shown.
  const now = Date.now();
  if (now < owlFussUntil) return;
  if (now - lastOwlClickLine > 1_200) { lastOwlClickLine = now; showOwlFact(); }
  if (now - lastOwlTrick > 900) { lastOwlTrick = now; owlTrick(scene); }
});
let lastOwlClickLine = 0;
let lastOwlTrick = 0;
export let owlFussUntil = 0;
// The owl notices fast clicking around the page, especially at things that make sounds, and sometimes grumbles about it:
// about 8 times out of 10 and at most once in 20 s, so it does not nag.
const fussClicks = [];
let lastFuss = 0;
let lastFussLine = '';
document.addEventListener('pointerdown', event => {
  // Rating several texts in a row is no fuss.
  if (event.target.closest?.('.rate-button')) return;
  const target = event.target.closest?.('.owl-scene, .owlet, .cheese, #progress, button, a, [role="tab"], summary, .card');
  if (!target) return;
  const now = Date.now();
  const loud = Boolean(event.target.closest('.owl-scene, .owlet, .cheese, #progress'));
  fussClicks.push({ at: now, weight: loud ? 2 : 1 });
  while (fussClicks.length && now - fussClicks[0].at > 5_000) fussClicks.shift();
  if (fussClicks.reduce((sum, click) => sum + click.weight, 0) < 10 || now - lastFuss < 20_000) return;
  // Counted as a fuss either way, so a skipped one does not fire again on the very next click.
  lastFuss = now;
  fussClicks.length = 0;
  if (Math.random() < 0.2) return;
  const fussLine = pickLine(fussLines.filter(line => line !== lastFussLine));
  if (!fussLine) return;
  lastFussLine = fussLine;
  setTimeout(() => {
    const scene = document.querySelector('.owl-scene');
    if (!scene?.offsetWidth) return;
    owlFussUntil = Date.now() + 3_500;
    if (!reducedMotion.matches) replayPoke(scene, 'is-ruffled', 700);
    showOwlFact(lastFussLine);
    owlLogAdd({ kind: 'shown', state: 'asleep', source: 'ворчит на частые клики', text: lastFussLine });
  }, 250);
}, { capture: true, passive: true });
export function owlTrick(scene = document.querySelector('.owl-scene')) {
  if (!scene) return;
  scene.classList.remove('is-tricking');
  void scene.offsetWidth;
  scene.classList.add('is-tricking');
  playOwlHoot();
  clearTimeout(scene.trickTimer);
  scene.trickTimer = setTimeout(() => scene.classList.remove('is-tricking'), 1_900);
}

// The month title and the clock block bring the calendar back to today (on desktop the «Сегодня» button shows only in another month).
$('#calendar-title').addEventListener('click', () => $('#calendar-today').click());
