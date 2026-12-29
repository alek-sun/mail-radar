// First: the page starts in this order.
import './loading.js';
import { owlSpeciesByKey } from '../owl-species.js';
import { escapeText } from './event-row.js';
import { replayPoke } from './owl-bubble.js';
import {
  owlGrumble, owlLineQueue, prefetchOwlFacts, prefetchOwlLine, prepareOwlMailFacts, showOwlFact
} from './owl-talk.js';
import { applyOwlPrefs, owlPrefs, playOwlHoot, saveOwlPrefs } from './progress.js';
import { shared } from './state.js';

// Hovering the species name shows a card: photo, range map and summary from Wikipedia (through the server) and a few facts.
const owlSpeciesCards = {};
let owlSpeciesCard = null;
let owlSpeciesCardTimer = 0;
function hideOwlSpeciesCard() {
  clearTimeout(owlSpeciesCardTimer);
  owlSpeciesCardTimer = setTimeout(() => { owlSpeciesCard?.remove(); owlSpeciesCard = null; }, 180);
}
async function showOwlSpeciesCard(link) {
  clearTimeout(owlSpeciesCardTimer);
  const info = owlSpeciesByKey[link.dataset.species];
  if (!info) return;
  if (owlSpeciesCard?.dataset.species === info.key) return;
  owlSpeciesCard?.remove();
  const card = owlSpeciesCard = document.createElement('div');
  card.className = 'owl-species-card';
  card.dataset.species = info.key;
  card.setAttribute('role', 'tooltip');
  card.addEventListener('pointerenter', () => clearTimeout(owlSpeciesCardTimer));
  card.addEventListener('pointerleave', hideOwlSpeciesCard);
  const render = data => {
    card.innerHTML = `<h4>${escapeText(info.name)} <i>${escapeText(info.latin)}</i></h4>
      ${data?.photo || data?.map ? `<div class="owl-species-card-images">${data.photo ? `<figure><img src="${escapeText(data.photo)}" alt="" loading="lazy" referrerpolicy="no-referrer"><figcaption>Фото</figcaption></figure>` : ''}${data.map ? `<figure><img class="is-map" src="${escapeText(data.map)}" alt="" loading="lazy" referrerpolicy="no-referrer"><figcaption>Ареал обитания</figcaption></figure>` : ''}</div>` : ''}
      ${data?.extract ? `<p>${escapeText(data.extract)}</p>` : data === undefined ? '<p class="owl-species-card-source">Загружаю из Википедии…</p>' : ''}
      <ul>${info.facts.map(fact => `<li>${escapeText(fact)}</li>`).join('')}</ul>
      <span class="owl-species-card-source">Фото, карта и описание — Википедия</span>`;
    place();
  };
  const place = () => {
    const rect = link.getBoundingClientRect();
    const menu = link.closest('.menu-list, .menu-owl')?.getBoundingClientRect() || rect;
    const width = card.offsetWidth, height = card.offsetHeight;
    let left = menu.left - width - 12;
    let top = Math.min(Math.max(12, rect.top - 60), innerHeight - height - 12);
    if (left < 12) { left = Math.min(Math.max(12, rect.left), innerWidth - width - 12); top = Math.min(rect.bottom + 8, innerHeight - height - 12); }
    card.style.left = `${left}px`;
    card.style.top = `${Math.max(12, top)}px`;
  };
  document.body.append(card);
  render(owlSpeciesCards[info.key]);
  if (owlSpeciesCards[info.key] === undefined) {
    try { const response = await fetch(`/api/owl-species/${encodeURIComponent(info.key)}`); owlSpeciesCards[info.key] = response.ok ? await response.json() : null; }
    catch { owlSpeciesCards[info.key] = null; }
    if (owlSpeciesCard === card) render(owlSpeciesCards[info.key]);
  }
}
const owlSpeciesLine = document.querySelector('#owl-species');
if (matchMedia('(hover: hover)').matches) {
  owlSpeciesLine?.addEventListener('pointerover', event => { const link = event.target.closest('.owl-species-link'); if (link) void showOwlSpeciesCard(link); });
  owlSpeciesLine?.addEventListener('pointerout', event => { if (event.target.closest('.owl-species-link')) hideOwlSpeciesCard(); });
}
owlSpeciesLine?.addEventListener('focusin', event => { const link = event.target.closest('.owl-species-link'); if (link) void showOwlSpeciesCard(link); });
owlSpeciesLine?.addEventListener('focusout', hideOwlSpeciesCard);
document.querySelector('#more-menu')?.addEventListener('toggle', event => { if (!event.currentTarget.open) { owlSpeciesCard?.remove(); owlSpeciesCard = null; } });
document.querySelector('#owl-volume')?.addEventListener('input', event => {
  owlPrefs.volume = Number(event.target.value);
  saveOwlPrefs();
});
document.querySelector('#owl-volume')?.addEventListener('change', () => playOwlHoot());
applyOwlPrefs();

// During a check the owl glances at the mouse every ~25 s and grumbles that the letters keep her from it.
setInterval(() => {
  if (!shared.mailRefreshActive || shared.owlBubble || document.hidden) return;
  const scene = document.querySelector('.owl-scene');
  if (!scene?.offsetWidth) return;
  replayPoke(scene, 'is-eyeing-mouse', 1_600);
  setTimeout(() => { showOwlFact(owlLineQueue.busy.shift() || owlGrumble('busy')); prefetchOwlLine('busy'); }, 400);
}, 25_000);

// The first line is prepared soon after the page has the mail.
// Facts first, so the first prepared line can already use them.
setTimeout(() => prepareOwlMailFacts().finally(() => prefetchOwlLine(shared.mailRefreshActive ? 'busy' : 'asleep')).finally(prefetchOwlFacts), 4_000);
