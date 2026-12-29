// First: the page starts in this order.
import './calendar-paging.js';
import { pixelFussLines } from '../owl-lines.js';
import { trackActivity } from './activity.js';
import { $ } from './language.js';
import { mouseAnswers, overclicked, owlFussUntil, peekMouse, pixelFuss, replayPoke } from './owl-bubble.js';
import { owlGrumble, pickMouseLine, showOwlFact } from './owl-talk.js';
import { owlPrefs } from './progress.js';
import { reducedMotion, shared } from './state.js';

// A click on the progress mouse makes her jump.
// A click on the progress bar sends a wave from that spot to the end; if the mouse is ahead, the wave tosses her up with a squeak.
document.querySelector('.progress-bar').addEventListener('click', event => {
  if (event.target.closest('.owlet, .cheese')) return;
  if (document.documentElement.dataset.style !== 'mono' || document.documentElement.dataset.owl === 'off') return;
  // Waves run in the idle strip too: then they reach the hole and bother the mouse at home.
  // No waves right by the mouse hole and the cheese: there they would run straight into the hole.
  if (event.clientX > document.querySelector('.cheese').getBoundingClientRect().left - 24) return;
  playPropSound('patter');
  barWave(event.currentTarget, event.clientX);
  if (overclicked('bar')) pixelFuss('bar');
});
// A pixel wave: its centre steps to the end of the bar, and every cell near it rises in a bell (up to 11 px) and settles back.
// Several waves can run at once: one loop draws them all and cuts a gap under each one in the cells and the fill (mask),
// so the cells look lifted rather than copied.
const barWaves = [];
let barWaveLoop = 0;
const holeWaves = [];
function waveHitsHole() {
  const mouse = document.querySelector('.owlet');
  const home = $('#progress').classList.contains('is-idle') || mouse?.classList.contains('is-gone');
  if (!home) return;
  const hole = $('.mouse-hole');
  if (!reducedMotion.matches) replayPoke(hole, 'is-knocked', 320);
  replayPoke(hole, 'is-awake', 3_000);
  // Three waves within 8 s: she has had enough — peeks out and grumbles (at most once in 10 s).
  const now = Date.now();
  holeWaves.push(now);
  while (holeWaves.length && now - holeWaves[0] > 8_000) holeWaves.shift();
  if (holeWaves.length < 3 || now - (waveHitsHole.last || 0) < 10_000) return;
  waveHitsHole.last = now;
  holeWaves.length = 0;
  peekMouse();
  setTimeout(() => mouseAnswers(pickMouseLine(pixelFussLines.waves), hole, { pause: 4_000 }) || playMouseSqueak(), 500);
}
function barWave(bar, clientX) {
  trackActivity('wave');
  const rect = bar.getBoundingClientRect();
  // With «Размер текста» the page is zoomed: screen pixels (clientX, rects) are turned into the bar's own pixels.
  const scale = rect.width / (bar.offsetWidth || rect.width) || 1;
  const width = rect.width / scale;
  const from = Math.max(0, Math.min(width, (clientX - rect.left) / scale));
  const element = document.createElement('span');
  element.className = 'bar-wave';
  bar.append(element);
  // Every wave tosses the mouse when it reaches her, as long as she is on the bar (after a check she runs off past the end).
  // Where the cheese (or its crumbs) lies on the bar, in the bar's own pixels: the wave makes it hop on the way.
  const cheese = document.querySelector('.cheese');
  const cheeseBox = cheese?.offsetWidth ? cheese.getBoundingClientRect() : null;
  const cheeseAt = cheeseBox ? (cheeseBox.left + cheeseBox.width / 2 - rect.left) / scale : Infinity;
  barWaves.push({ bar, element, from, width, left: rect.left, scale, cheeseAt, started: performance.now(), tossed: false });
  if (!barWaveLoop) barWaveLoop = requestAnimationFrame(drawBarWaves);
}
function drawBarWaves(now) {
  const speed = reducedMotion.matches ? 99 : 0.55; // px per ms
  const fill = document.querySelector('#progress-bar-fill');
  const cellsLayer = document.querySelector('.progress-cells');
  const css = getComputedStyle(document.documentElement);
  const accent = css.getPropertyValue('--accent-bg').trim();
  // Lifted cells keep their own colour: blue from the filled part, the bar's grey from the empty part.
  const empty = css.getPropertyValue('--border').trim();
  const filled = getComputedStyle(fill).opacity === '0' ? 0 : fill.offsetWidth;
  const lift = new Map();
  for (const wave of barWaves) {
    // Pixel steps: the crest jumps cell by cell and heights snap to whole 3 px rows, so the wave reads as a staircase.
    wave.centre = wave.from + Math.floor((now - wave.started) * speed / 7) * 7;
    const shadows = [];
    for (let k = Math.floor((wave.centre - 40) / 7); k <= Math.ceil((wave.centre + 40) / 7); k++) {
      const x = k * 7;
      if (x < 0 || x > wave.width - 5) continue;
      const height = 3 * Math.round(11 * Math.exp(-(((x + 2.5 - wave.centre) / 15) ** 2)) / 3);
      if (!height) continue;
      // Where two waves meet, a cell follows the higher one and is drawn once.
      if ((lift.get(x)?.height || 0) >= height) continue;
      lift.set(x, { height, wave });
    }
    // The mouse moves on as the check goes, so she is looked up every frame: the toss comes when the crest really reaches her.
    if (!wave.tossed) {
      const mouse = document.querySelector('.owlet');
      if (mouse?.offsetWidth && !mouse.classList.contains('is-gone')) {
        const box = mouse.getBoundingClientRect();
        const mouseX = (box.left + box.width / 2 - wave.left) / wave.scale;
        if (mouseX < wave.from - 4) wave.tossed = true; // she is behind the wave's start: leave her be
        else if (wave.centre >= mouseX - 6 && mouseX <= wave.width + 4) { wave.tossed = true; tossMouse(); }
      }
    }
  }
  for (const wave of barWaves) wave.shadows = [];
  for (const [x, { height, wave }] of lift) wave.shadows.push(`${x}px ${-height.toFixed(1)}px 0 0 ${x < filled ? accent : empty}`);
  for (const wave of barWaves) wave.element.style.boxShadow = wave.shadows.join(', ') || 'none';
  // One mask with a transparent window under every lifted cell.
  const gaps = [...lift.keys()].sort((a, b) => a - b);
  const stops = ['#000 0'];
  for (const x of gaps) stops.push(`#000 ${x}px`, `transparent ${x}px`, `transparent ${x + 5}px`, `#000 ${x + 5}px`);
  const mask = gaps.length ? `linear-gradient(90deg, ${stops.join(', ')})` : '';
  for (const layer of [fill, cellsLayer]) { layer.style.maskImage = mask; layer.style.webkitMaskImage = mask; }
  // A wave that reaches the end of the bar rocks the mouse hole; with the mouse at home that wakes and, in a row, annoys her.
  for (const wave of barWaves) if (!wave.hitHole && wave.centre >= wave.width - 16) { wave.hitHole = true; waveHitsHole(); }
  for (const wave of barWaves) if (!wave.hitCheese && wave.centre >= wave.cheeseAt - 6) {
    wave.hitCheese = true;
    if (!reducedMotion.matches) replayPoke(document.querySelector('.cheese'), 'is-hopping', 450);
  }
  for (let i = barWaves.length - 1; i >= 0; i--) if (barWaves[i].centre > barWaves[i].width + 40) { barWaves[i].element.remove(); barWaves.splice(i, 1); }
  barWaveLoop = barWaves.length ? requestAnimationFrame(drawBarWaves) : 0;
  if (!barWaves.length) for (const layer of [fill, cellsLayer]) { layer.style.maskImage = ''; layer.style.webkitMaskImage = ''; }
}
// The owl hears the mouse squeak: asleep, she wakes up for a few seconds and dozes off again; she comments now and then,
// not on every squeak (one time in five at most, and not within 30 s of the last such remark).
let lastSqueakRemark = 0;
// A sleeping owl opens her eyes for a while (a squeak, or anything she says) and then dozes off again.
export function wakeOwl(ms) {
  const scene = document.querySelector('.owl-scene');
  const panel = document.querySelector('#progress');
  if (!scene?.offsetWidth || panel.classList.contains('is-active') || panel.classList.contains('is-error')) return;
  // Already awake: just stay awake longer, without restarting the eyes (repeated knocks made her blink every time).
  const until = Date.now() + ms;
  if (scene.classList.contains('is-woken') && until <= (scene.wokenUntil || 0)) return;
  scene.wokenUntil = Math.max(until, scene.wokenUntil || 0);
  scene.classList.add('is-woken');
  clearTimeout(scene.wokenTimer);
  scene.wokenTimer = setTimeout(() => scene.classList.remove('is-woken'), scene.wokenUntil - Date.now());
}
function owlHearsSqueak() {
  const scene = document.querySelector('.owl-scene');
  const panel = document.querySelector('#progress');
  const asleep = scene?.offsetWidth && !panel.classList.contains('is-active') && !panel.classList.contains('is-error');
  if (asleep) wakeOwl(3_200);
  const now = Date.now();
  if (now < owlFussUntil || now - lastSqueakRemark < 30_000 || Math.random() >= 0.2) return;
  lastSqueakRemark = now;
  setTimeout(() => showOwlFact(owlGrumble('squeak')), 500);
}
function tossMouse() {
  const mouse = document.querySelector('.owlet');
  mouse.classList.remove('is-tossed', 'is-jumping');
  void mouse.offsetWidth;
  mouse.classList.add('is-tossed');
  playMouseSqueak();
  owlHearsSqueak();
  clearTimeout(mouse.tossTimer);
  mouse.tossTimer = setTimeout(() => mouse.classList.remove('is-tossed'), 650);
}

// The mouse squeaks when clicked (sounds/mouse-squeak.m4a; bump the version when the file changes).
let mouseSqueakVersion = 2;
let mouseSqueakAudio = null;
let squeakCopies = 0;
export function playMouseSqueak() {
  if (!owlPrefs.squeak) return;
  try {
    mouseSqueakAudio ??= Object.assign(new Audio(`/sounds/mouse-squeak.m4a?v=${mouseSqueakVersion}`), { volume: 0.6 });
    mouseSqueakAudio.volume = Math.min(1, owlPrefs.volume / 100 * 0.85);
    // A squeak still playing is not cut short: a copy plays alongside (waves can reach her one after another).
    const busy = !mouseSqueakAudio.paused && !mouseSqueakAudio.ended;
    // At most three squeaks at once: fast clicking must not pile up audio.
    if (busy && squeakCopies >= 2) return;
    const audio = busy ? Object.assign(mouseSqueakAudio.cloneNode(), { volume: mouseSqueakAudio.volume }) : mouseSqueakAudio;
    if (busy) { squeakCopies++; audio.addEventListener('ended', () => { squeakCopies--; }, { once: true }); audio.addEventListener('error', () => { squeakCopies--; }, { once: true }); }
    audio.currentTime = 0;
    void audio.play().catch(() => {});
  } catch { }
}
$('.owlet').addEventListener('animationend', event => { if (event.animationName === 'mouse-away') event.currentTarget.classList.add('is-gone'); });
$('.owlet').addEventListener('click', event => {
  trackActivity('mouse-click');
  const mouse = event.currentTarget;
  playMouseSqueak();
  if (overclicked('mouse')) pixelFuss('mouse');
  else owlHearsSqueak();
  mouse.classList.remove('is-jumping');
  void mouse.offsetWidth;
  mouse.classList.add('is-jumping');
  clearTimeout(mouse.jumpTimer);
  mouse.jumpTimer = setTimeout(() => mouse.classList.remove('is-jumping'), 420);
});

// A click on the owl plays a little trick; clicking again restarts it.
$('#progress').addEventListener('pointerdown', () => { shared.lastOwlPoke = Date.now(); });
// Sounds of the pixel props (sounds/pile.m4a, shelf.m4a, cheese.m4a): paper for the letters, a book for the shelf, a bite for the cheese.
const propSoundVersion = { pile: 2, shelf: 2, cheese: 2, patter: 1, knock: 2 };
// Some sounds are louder than the others: their own share of the volume.
const propSoundGain = { knock: 0.5 };
const propSounds = {};
const propSoundAt = {};
export function playPropSound(kind) {
  if (!owlPrefs.props) return;
  // Clicks faster than 120 ms apart do not restart the same sound, so it does not stutter.
  if (Date.now() - (propSoundAt[kind] || 0) < 120) return;
  propSoundAt[kind] = Date.now();
  try {
    propSounds[kind] ??= new Audio(`/sounds/${kind}.m4a?v=${propSoundVersion[kind]}`);
    propSounds[kind].volume = Math.min(1, owlPrefs.volume / 100 * 0.8 * (propSoundGain[kind] ?? 1));
    propSounds[kind].currentTime = 0;
    void propSounds[kind].play().catch(() => {});
  } catch { }
}
