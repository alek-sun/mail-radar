// Pictures of the README that are not plain screenshots, drawn with the app's own owl, fonts and colours on made-up mail:
// the banners, the card for social networks, the "How it works" picture and the animated owl. Needs a running server and python3 with Pillow (it joins the GIF).
//   cd /tmp/pw && node "<repo>/outputs/mail-dashboard/tools/readme-art.mjs" [--only banner|social|how|owl] [--base http://127.0.0.1:8765] [--out <repo>/docs/screenshots]
// GitHub has no API for the social card: upload social-preview.png by hand in Settings → Social preview.
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDemo } from './demo-mail.mjs';

const require = createRequire(path.join(process.cwd(), 'noop.js'));
const { chromium } = require('playwright');
const arg = (name, fallback) => { const index = process.argv.indexOf(`--${name}`); return index > 0 ? process.argv[index + 1] : fallback; };
const here = path.dirname(fileURLToPath(import.meta.url));
const base = arg('base', 'http://127.0.0.1:8765');
const out = arg('out', path.resolve(here, '../../../docs/screenshots'));
const only = arg('only', '');
fs.mkdirSync(out, { recursive: true });

// The moment of the owl's 3.6 s loop shown on still pictures: a letter in the air, the magnifier in her wing.
const POSE_MS = 1_000;
const tagline = ['Your Gmail, read by an AI', 'that lives on your own computer.'];

// Covers the demo page with a poster built from the page's own logo and owl, so its styles and theme apply.
async function poster(browser, { name, scheme, width, height, title, text, cell, stacked = false }) {
  const page = await openDemo(browser, { base, width, height, scheme, busy: true });
  await page.evaluate(({ tagline, title, text, cell, stacked, pose }) => {
    const art = document.createElement('div');
    art.id = 'art';
    art.innerHTML = `<div class="art-text"><div class="art-name"></div><p>${tagline.join('<br>')}</p></div>
      <div class="toolbar-progress is-active art-owl"></div>`;
    const logo = document.querySelector('.brand-logo-pixel').cloneNode(true);
    art.querySelector('.art-name').append(logo, 'Mail Radar');
    art.querySelector('.art-owl').append(document.querySelector('#progress .owl-scene'));
    const style = document.createElement('style');
    style.textContent = `
      body { overflow: hidden; }
      #art { position: fixed; inset: 0; z-index: 9999; display: flex; flex-direction: ${stacked ? 'column' : 'row'}; align-items: center;
        justify-content: ${stacked ? 'center' : 'space-between'}; gap: ${stacked ? 56 : 24}px; padding: 0 72px; box-sizing: border-box;
        background: radial-gradient(circle, var(--border) 1.5px, transparent 1.6px) 0 0 / 16px 16px var(--bg); border: 2px solid var(--border-strong); }
      #art .art-text { text-align: ${stacked ? 'center' : 'left'}; }
      #art .art-name { display: flex; align-items: center; justify-content: ${stacked ? 'center' : 'flex-start'}; gap: .35em; font-size: ${title}px; font-weight: 600; line-height: 1; color: var(--text); white-space: nowrap; }
      #art .art-name svg { display: block; width: 1.1em; height: 1.1em; }
      #art p { margin: ${Math.round(text * 1.1)}px 0 0; font-size: ${text}px; line-height: 1.5; color: var(--text-body); white-space: nowrap; }
      #art .art-owl { all: unset; flex: none; display: block; }
      #art .owl-scene { width: ${71 * cell}px; height: ${27 * cell}px; margin: 0; }`;
    document.head.append(style);
    document.body.append(art);
    for (const animation of art.getAnimations({ subtree: true })) { animation.pause(); animation.currentTime = pose; }
  }, { tagline, title, text, cell, stacked, pose: POSE_MS });
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(out, name) });
  console.log('saved', name);
  await page.context().close();
}

// "How it works": Gmail on the left, everything on the reader's computer in the middle, what goes back to Google on the right.
async function howItWorks(browser, scheme) {
  const page = await openDemo(browser, { base, width: 1280, height: 560, scheme, busy: true });
  await page.evaluate(pose => {
    const box = (title, text, kind = '') => `<div class="how-box ${kind}"><b>${title}</b><span>${text}</span></div>`;
    const arrow = '<svg class="how-arrow" viewBox="0 0 64 20"><path d="M0 10H50" /><path class="tip" d="M46 1L63 10L46 19Z" /></svg>';
    const art = document.createElement('div');
    art.id = 'art';
    art.innerHTML = `
      <div class="how-side">${box('Gmail', 'New letters arrive')}</div>
      ${arrow}
      <div class="how-home"><i>Mail Radar on your computer</i>
        <div class="how-owl toolbar-progress is-active"></div>
        <div class="how-row">${box('AI model', 'Reads each letter, sorts it and sums it up', 'main')}${arrow}${box('Your page', 'Summaries, dates and reply drafts', 'main')}</div>
        <p>The AI model runs here too, in Ollama.</p></div>
      <div class="how-arrows">${arrow}${arrow}</div>
      <div class="how-side"><i>Only with your OK</i>${box('Gmail', 'Your reply, when you press Send')}${box('Google Calendar', 'An event, when you confirm it')}</div>`;
    art.querySelector('.how-owl').append(document.querySelector('#progress .owl-scene'));
    const style = document.createElement('style');
    style.textContent = `
      body { overflow: hidden; }
      #art { position: fixed; inset: 0; z-index: 9999; display: grid; grid-template-columns: 200px 64px 1fr 64px 236px; gap: 14px; align-items: center; padding: 32px; box-sizing: border-box;
        background: radial-gradient(circle, var(--border) 1.5px, transparent 1.6px) 0 0 / 16px 16px var(--bg); color: var(--text-body); font-size: 19px; line-height: 1.4; }
      #art i { font-style: normal; font-size: 17px; color: var(--text-muted); }
      #art .how-side { position: relative; display: grid; gap: 28px; }
      #art .how-side > i { position: absolute; bottom: calc(100% + 12px); left: 0; }
      #art .how-box { display: grid; gap: 8px; align-content: start; padding: 18px; box-sizing: border-box; min-height: 128px; background: var(--surface); border: 2px solid var(--border-strong); }
      #art .how-box b { font-size: 23px; line-height: 1.2; color: var(--text); }
      #art .how-box.main { min-height: 156px; border-color: var(--accent); }
      #art .how-box.main b { color: var(--accent); }
      #art .how-home { padding: 24px; background: var(--accent-soft); border: 2px solid var(--accent); }
      #art .how-home > i { display: block; font-size: 24px; font-weight: 600; color: var(--text); }
      #art .how-owl { all: unset; display: block; margin: 8px 0 20px; }
      #art .owl-scene { display: block; width: ${71 * 6}px; height: ${27 * 6}px; margin: 0 auto; }
      #art .how-row { display: grid; grid-template-columns: 1fr 52px 1fr; gap: 10px; align-items: center; }
      #art .how-home p { margin: 20px 0 0; font-size: 18px; color: var(--text-body); }
      #art .how-arrows { display: grid; gap: 136px; }
      #art .how-arrow { display: block; width: 100%; }
      #art .how-arrow path { fill: none; stroke: var(--accent); stroke-width: 3; }
      #art .how-arrow .tip { fill: var(--accent); stroke: none; }`;
    document.head.append(style);
    document.body.append(art);
    for (const animation of art.getAnimations({ subtree: true })) { animation.pause(); animation.currentTime = pose; }
  }, POSE_MS);
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(out, `how-it-works-${scheme}.png`) });
  console.log('saved', `how-it-works-${scheme}.png`);
  await page.context().close();
}

// A whole mail check on the owl's strip, then what she says about it. Frames are taken in real time and keep their real durations.
async function owlGif(browser, scheme) {
  const page = await openDemo(browser, { base, width: 900, height: 700, scheme, busy: true });
  let started = 0;
  const CHECK_MS = 9_000;
  await page.route('**/api/progress', route => {
    const percent = started ? Math.min(100, Math.round((Date.now() - started) / CHECK_MS * 100)) : 4;
    const status = percent < 35 ? 'Проверяю заголовки писем…' : percent > 85 ? 'Отсеиваю рекламу…' : 'Анализирую полные тексты писем…';
    return route.fulfill({ json: percent < 100
      ? { active: true, phase: 'analyzing', status, percent, newMailTotal: 0 }
      : { active: false, phase: 'complete', percent: 100, newMailTotal: 0, lastUpdated: new Date().toISOString(), prefetch: { running: false } } });
  });
  await page.addStyleTag({ content: 'main > header { visibility: hidden; }' });
  await page.waitForTimeout(3_500);
  const box = await page.locator('#progress').boundingBox();
  const clip = { x: Math.floor(box.x) - 6, y: Math.floor(box.y) - 14, width: Math.ceil(box.width) + 12, height: Math.ceil(box.height) + 22 };
  const frames = fs.mkdtempSync(path.join(os.tmpdir(), 'owl-gif-'));
  const times = [];
  started = Date.now();
  while (Date.now() - started < CHECK_MS + 6_500) {
    const at = Date.now();
    await page.screenshot({ path: path.join(frames, `${String(times.length).padStart(4, '0')}.png`), clip });
    times.push(at - started);
    const rest = 90 - (Date.now() - at);
    if (rest > 0) await page.waitForTimeout(rest);
  }
  console.log(scheme, times.length, 'frames, she said:', await page.locator('.owl-bubble').last().textContent().catch(() => 'nothing'));
  await page.context().close();
  const name = `owl-${scheme}.gif`;
  execFileSync('python3', ['-c', `
import json, sys, glob
from PIL import Image
folder, times, target = sys.argv[1], json.loads(sys.argv[2]), sys.argv[3]
frames = [Image.open(f).convert('RGB') for f in sorted(glob.glob(folder + '/*.png'))]
# One palette for all frames, so colours do not flicker: the most frequent colours, then the nearest free ones merge into them.
# Counting by colour and not by area keeps the small bright things (the cheese, the mouse's ear).
from collections import Counter
counts = Counter()
for frame in frames[::4]: counts.update(dict((c, n) for n, c in frame.getcolors(1 << 24)))
chosen = []
for colour, _ in counts.most_common():
    if all(sum((a - b) ** 2 for a, b in zip(colour, other)) > 60 for other in chosen): chosen.append(colour)
    if len(chosen) == 255: break
palette = Image.new('P', (1, 1))
palette.putpalette([v for colour in chosen for v in colour] + list(chosen[0]) * (256 - len(chosen)))
frames = [f.quantize(palette=palette, dither=Image.Dither.NONE) for f in frames]
ends = times[1:] + [times[-1] + 2500]
frames[0].save(target, save_all=True, append_images=frames[1:], duration=[max(20, b - a) for a, b in zip(times, ends)], loop=0, optimize=False)
`, frames, JSON.stringify(times), path.join(out, name)], { stdio: 'inherit' });
  fs.rmSync(frames, { recursive: true });
  console.log('saved', name, Math.round(fs.statSync(path.join(out, name)).size / 1024), 'KB');
}

const browser = await chromium.launch();
const jobs = [
  ['banner', () => poster(browser, { name: 'banner-light.png', scheme: 'light', width: 1280, height: 340, title: 68, text: 25, cell: 8 })],
  ['banner', () => poster(browser, { name: 'banner-dark.png', scheme: 'dark', width: 1280, height: 340, title: 68, text: 25, cell: 8 })],
  ['social', () => poster(browser, { name: 'social-preview.png', scheme: 'light', width: 1280, height: 640, title: 92, text: 32, cell: 9, stacked: true })],
  ['how', () => howItWorks(browser, 'light')],
  ['how', () => howItWorks(browser, 'dark')],
  ['owl', () => owlGif(browser, 'light')],
  ['owl', () => owlGif(browser, 'dark')]
];
await Promise.all(jobs.filter(([kind]) => !only || kind === only).map(([, run]) => run()));
await browser.close();
