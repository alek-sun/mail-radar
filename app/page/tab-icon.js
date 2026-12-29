// First: the page starts in this order.
import './filters.js';
import { shared } from './state.js';

// Red dot on the tab icon while there is unread important mail; works without notification permission.
// The tab icon is the pixel logo drawn in the chosen logo colour, with a square red dot while unread mail waits.
// Draws the logo as on the tab: the smooth envelope in «Классический», the pixel one in «Моно»; an optional unread dot.
function drawLogo(size, { badge = false, color, classic } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const context = canvas.getContext('2d');
  context.scale(size / 64, size / 64);
  const badgeColor = getComputedStyle(document.documentElement).getPropertyValue('--badge-dot').trim() || 'red';
  if (classic) {
    context.fillStyle = color;
    context.beginPath(); context.roundRect(0, 0, 64, 64, 16); context.fill();
    context.fillStyle = '#ffffff';
    context.beginPath(); context.roundRect(12, 20, 40, 28, 6); context.fill();
    context.strokeStyle = color; context.lineWidth = 3.5; context.lineCap = 'round'; context.lineJoin = 'round';
    context.beginPath(); context.moveTo(15, 24); context.lineTo(32, 36.5); context.lineTo(49, 24); context.stroke();
    if (badge) {
      context.beginPath(); context.arc(50, 14, 13, 0, Math.PI * 2);
      context.fillStyle = badgeColor; context.fill();
      context.lineWidth = 4; context.strokeStyle = '#ffffff'; context.stroke();
    }
  } else {
    context.imageSmoothingEnabled = false;
    context.fillStyle = color;
    context.fillRect(0, 0, 64, 64);
    context.fillStyle = '#ffffff';
    for (const [x, y, w, h] of logoPixels) context.fillRect(x * 4, y * 4, w * 4, h * 4);
    if (badge) {
      context.fillStyle = '#ffffff';
      context.fillRect(38, 0, 26, 26);
      context.fillStyle = badgeColor;
      context.fillRect(42, 4, 18, 18);
    }
  }
  return canvas;
}
function logoLook() {
  return { color: getComputedStyle(document.documentElement).getPropertyValue('--logo').trim() || '#2f63d8', classic: document.documentElement.dataset.style !== 'mono' };
}
export async function setFaviconBadge(show) {
  const look = logoLook();
  const key = `${show}|${look.color}|${look.classic}`;
  if (key === shared.faviconBadgeShown) return;
  shared.faviconBadgeShown = key;
  try {
    const link = document.querySelector('link[rel="icon"]');
    link.type = 'image/png';
    link.href = drawLogo(64, { ...look, badge: show }).toDataURL('image/png');
  } catch { }
  syncAppIcon(look);
}
// The installed Chrome app gets the same icon (Mail Radar.app keeps its owl, mac/dock-icon.png): sent to the server once per colour and style.
let appIconTimer = 0;
function syncAppIcon(look) {
  const key = `${look.color}|${look.classic}`;
  let sent = '';
  try { sent = localStorage.getItem('mailRadar.appIcon') || ''; } catch { }
  if (sent === key) return;
  clearTimeout(appIconTimer);
  appIconTimer = setTimeout(async () => {
    try {
      const response = await fetch('/api/app-icon', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ icon512: drawLogo(512, look).toDataURL('image/png'), icon192: drawLogo(192, look).toDataURL('image/png') }) });
      if (response.ok) try { localStorage.setItem('mailRadar.appIcon', key); } catch { }
    } catch { }
  }, 1_500);
}
// The envelope of the pixel logo, as [x, y, width, height] cells on a 16×16 grid (the same drawing as in the header).
const logoPixels = [...document.querySelector('.brand-logo-pixel path').getAttribute('d').matchAll(/M(\d+) (\d+)h1v1h-1z/g)].map(match => [Number(match[1]), Number(match[2]), 1, 1]);

export function renderSkeletons(count) {
  const status = document.createElement('p');
  status.className = 'visually-hidden';
  status.textContent = 'Загружаю письма…';
  const skeletons = Array.from({ length: count }, () => {
    const card = document.createElement('div');
    card.className = 'card skeleton-card';
    card.setAttribute('aria-hidden', 'true');
    card.innerHTML = '<span class="skeleton-line is-title"></span><span class="skeleton-line is-meta"></span><span class="skeleton-line"></span><span class="skeleton-line is-short"></span>';
    return card;
  });
  return [status, ...skeletons];
}
