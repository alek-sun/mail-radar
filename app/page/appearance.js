// First: the page starts in this order.
import './account-menu.js';
import { trackActivity } from './activity.js';
import { updateDocumentTitle } from './filters.js';
import { moveTabIndicator } from './list.js';
import { progressHideTimer, showIdleOwl } from './progress.js';
import { moreMenu } from './refresh.js';
import { shared } from './state.js';

// Page style from «⋯» → «Стиль»: «Моно» (data-style="mono", the default) or «Классический» (no attribute).
const styleKey = 'mailRadar.styleVariant';
function applyStyleVariant(choice) {
  if (choice === 'classic') delete document.documentElement.dataset.style;
  else document.documentElement.dataset.style = 'mono';
  for (const button of document.querySelectorAll('[data-style-choice]')) button.setAttribute('aria-pressed', String(button.dataset.styleChoice === (choice === 'classic' ? 'classic' : 'mono')));
  updateDocumentTitle();
  if (!shared.mailRefreshActive && typeof progressHideTimer !== 'undefined' && !progressHideTimer) showIdleOwl();
  // Widths change with the font: let sliding indicators and tab dividers re-measure.
  requestAnimationFrame(() => { moveTabIndicator(); shared.accountIndicator?.move(); });
}
for (const button of document.querySelectorAll('[data-style-choice]')) button.addEventListener('click', event => {
  event.stopPropagation();
  const choice = button.dataset.styleChoice;
  try { localStorage.setItem(styleKey, choice); } catch { }
  applyStyleVariant(choice);
});
applyStyleVariant((() => { try { return localStorage.getItem(styleKey) || 'mono'; } catch { return 'mono'; } })());

// Accent and logo colours from «⋯»: data-accent switches the accent tokens, --logo paints the logo and the tab icon.
const accentKey = 'mailRadar.accent';
const logoColorKey = 'mailRadar.logoColor';
const logoColors = {"red": "#d63a33", "crimson": "#b02a3e", "coral": "#f0705a", "orange": "#ef7d32", "amber": "#e0a21a", "olive": "#7b8a26", "lime": "#7ab51e", "green": "#3a944a", "forest": "#2f6b3e", "mint": "#22a884", "teal": "#138f9a", "cyan": "#1aa7c4", "sky": "#1e92d6", "blue": "#2f63d8", "navy": "#24427f", "indigo": "#4c4fd6", "lavender": "#9a86e8", "violet": "#7a4fe0", "plum": "#9a3f8e", "magenta": "#c23aa6", "pink": "#d8447f", "rose": "#e46f8f", "coffee": "#8a5a35", "graphite": "#4b5566"};
function applyColors() {
  // One choice colours both the accent and the logo.
  let accent = 'blue';
  try { accent = localStorage.getItem(accentKey) || 'blue'; } catch { }
  if (!logoColors[accent]) accent = 'blue';
  if (accent === 'blue') delete document.documentElement.dataset.accent; else document.documentElement.dataset.accent = accent;
  document.documentElement.style.setProperty('--logo', logoColors[accent]);
  for (const button of document.querySelectorAll('[data-accent-choice]')) button.setAttribute('aria-pressed', String(button.dataset.accentChoice === accent));
  updateDocumentTitle();
  requestAnimationFrame(() => { moveTabIndicator(); shared.accountIndicator?.move(); });
}
for (const row of document.querySelectorAll('.menu-colors')) {
  row.addEventListener('click', event => {
    event.stopPropagation();
    const toggle = event.target.closest('.menu-color-toggle');
    if (toggle) {
      const open = row.classList.toggle('is-open');
      toggle.setAttribute('aria-expanded', String(open));
      return;
    }
    const button = event.target.closest('[data-accent-choice]');
    if (!button) return;
    try { localStorage.setItem(accentKey, button.dataset.accentChoice); localStorage.removeItem(logoColorKey); } catch { }
    applyColors();
  });
}
applyColors();

// Theme: «Авто» follows the system, «Светлая»/«Тёмная» set data-theme on <html> (read early by a script in <head>).
// Sections of «⋯» fold; the ones left open stay open next time.
// The «⋯» menu ends above the bottom of the window (it scrolls inside): its height is fitted on open and on resize,
// from where it really starts (the header is taller on a phone).
function fitMoreMenu() {
  const list = document.querySelector('#more-menu > .menu-list');
  if (!list || !moreMenu.open) return;
  list.style.maxHeight = `${Math.max(160, window.innerHeight - list.getBoundingClientRect().top - 12)}px`;
}
moreMenu.addEventListener('toggle', fitMoreMenu);
// The interval switch lives in the menu: its sliding mark is measured once the menu (and the section) is open.
moreMenu.addEventListener('toggle', () => requestAnimationFrame(() => shared.frequencyIndicator?.move()), true);
addEventListener('resize', fitMoreMenu);
const menuSectionsKey = 'mailRadar.menuSections';
(() => {
  let open = [];
  try { open = JSON.parse(localStorage.getItem(menuSectionsKey) || '[]'); } catch { }
  for (const section of document.querySelectorAll('#more-menu .menu-section')) {
    section.open = open.includes(section.dataset.section);
    section.addEventListener('toggle', () => {
      const now = [...document.querySelectorAll('#more-menu .menu-section[open]')].map(element => element.dataset.section);
      try { localStorage.setItem(menuSectionsKey, JSON.stringify(now)); } catch { }
    });
  }
})();

// Monospace font of «Моно» («⋯ → Вид → Шрифт»): JetBrains Mono by default or Fira Code, both bundled in fonts/.
const fontKey = 'mailRadar.font';
const fontChoices = ['jetbrains', 'fira'];
function applyFont(choice) {
  if (choice && choice !== 'jetbrains' && fontChoices.includes(choice)) document.documentElement.dataset.font = choice;
  else delete document.documentElement.dataset.font;
  const current = document.documentElement.dataset.font || 'jetbrains';
  for (const button of document.querySelectorAll('[data-font-choice]')) button.setAttribute('aria-pressed', String(button.dataset.fontChoice === current));
  // Widths change with the font: let sliding indicators re-measure once it has loaded.
  void document.fonts?.ready.then(() => requestAnimationFrame(() => { moveTabIndicator(); shared.accountIndicator?.move(); }));
}
document.querySelector('.menu-font')?.addEventListener('click', event => {
  const button = event.target.closest('[data-font-choice]');
  if (!button) return;
  event.stopPropagation();
  try { if (button.dataset.fontChoice === 'jetbrains') localStorage.removeItem(fontKey); else localStorage.setItem(fontKey, button.dataset.fontChoice); } catch { }
  applyFont(button.dataset.fontChoice);
  trackActivity('style');
});
applyFont((() => { try { return localStorage.getItem(fontKey) || 'jetbrains'; } catch { return 'jetbrains'; } })());

// «Размер текста» (− / + in «⋯»): the whole page content (main) is zoomed 90–115 %; menus, bubbles and popovers outside main keep their size.
const textSizeKey = 'mailRadar.textSize';
function applyTextSize(value) {
  const size = Math.min(115, Math.max(90, Math.round(Number(value) / 5) * 5 || 100));
  document.documentElement.style.setProperty('--text-zoom', String(size / 100));
  const label = document.querySelector('#text-size-value');
  if (label) label.textContent = `${size} %`;
  const smaller = document.querySelector('#text-smaller');
  const bigger = document.querySelector('#text-bigger');
  if (smaller) smaller.disabled = size <= 90;
  if (bigger) bigger.disabled = size >= 115;
  textSize = size;
  requestAnimationFrame(() => { moveTabIndicator(); shared.accountIndicator?.move(); });
  return size;
}
// − and + step by 5 % (a slider made the page jump under the finger while dragging).
let textSize = 100;
for (const [id, step] of [['#text-smaller', -5], ['#text-bigger', 5]]) document.querySelector(id)?.addEventListener('click', event => {
  event.stopPropagation();
  const size = applyTextSize(textSize + step);
  try { if (size === 100) localStorage.removeItem(textSizeKey); else localStorage.setItem(textSizeKey, String(size)); } catch { }
});
applyTextSize((() => { try { return localStorage.getItem(textSizeKey) || 100; } catch { return 100; } })());

const themeKey = 'mailRadar.theme';
function applyTheme(choice) {
  if (choice === 'light' || choice === 'dark') document.documentElement.dataset.theme = choice;
  else delete document.documentElement.dataset.theme;
  for (const button of document.querySelectorAll('[data-theme-choice]')) button.setAttribute('aria-pressed', String(button.dataset.themeChoice === (choice || 'system')));
  // The red dot on the tab icon takes its colour from the theme.
  shared.faviconBadgeShown = null;
  updateDocumentTitle();
}
document.querySelector('.menu-theme').addEventListener('click', event => {
  const button = event.target.closest('[data-theme-choice]');
  if (!button) return;
  event.stopPropagation();
  const choice = button.dataset.themeChoice;
  try { if (choice === 'system') localStorage.removeItem(themeKey); else localStorage.setItem(themeKey, choice); } catch { }
  applyTheme(choice);
});
applyTheme((() => { try { return localStorage.getItem(themeKey) || 'system'; } catch { return 'system'; } })());
