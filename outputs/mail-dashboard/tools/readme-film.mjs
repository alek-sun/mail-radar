// The short film at the top of the README, on made-up mail (demo-mail.mjs): a mail check, a letter's details, a reply draft, an event for
// the calendar. Needs a running server and python3 with Pillow (it joins the GIF).
//   cd /tmp/pw && node "<repo>/outputs/mail-dashboard/tools/readme-film.mjs" [--only light|dark] [--base http://127.0.0.1:8765] [--out <repo>/docs/screenshots]
import { createRequire } from 'node:module';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { assertDemo, demoMail, draft, messages, openDemo } from './demo-mail.mjs';

const require = createRequire(path.join(process.cwd(), 'noop.js'));
const { chromium } = require('playwright');
const arg = (name, fallback) => { const index = process.argv.indexOf(`--${name}`); return index > 0 ? process.argv[index + 1] : fallback; };
const here = path.dirname(fileURLToPath(import.meta.url));
const base = arg('base', 'http://127.0.0.1:8765');
const out = arg('out', path.resolve(here, '../../../docs/screenshots'));
const only = arg('only', '');
fs.mkdirSync(out, { recursive: true });

const WIDTH = 1200, HEIGHT = 800, BAND = 60, FRAME_MS = 100, CHECK_MS = 7_000;
// The shop and the clinic write during the check; everything else is there from the start.
const [, shop, clinic] = messages;
const arriving = [shop.id, clinic.id];
const isArriving = item => arriving.includes(item.id);

async function film(browser, scheme) {
  const later = messages.map(item => ({ ...item, isNew: isArriving(item), isRead: !isArriving(item) }));
  const mail = { ...demoMail, messages: later.filter(item => !isArriving(item)), newMessageIds: [] };
  const page = await openDemo(browser, { base, width: WIDTH, height: HEIGHT, scheme, scale: 1, busy: true, mail });
  let started = 0;
  await page.route('**/api/progress', route => {
    const percent = started ? Math.min(100, Math.round((Date.now() - started) / CHECK_MS * 100)) : 2;
    if (percent === 100) Object.assign(mail, { messages: later, newMessageIds: arriving });
    const status = percent < 35 ? 'Проверяю заголовки писем…' : percent > 85 ? 'Отсеиваю рекламу…' : 'Анализирую полные тексты писем…';
    return route.fulfill({ json: percent < 100
      ? { active: true, phase: 'analyzing', status, percent, newMailTotal: percent > 60 ? 2 : 0 }
      : { active: false, phase: 'complete', percent: 100, newMailTotal: 2, lastUpdated: new Date().toISOString(), prefetch: { running: false } } });
  });
  await page.route(/\/api\/messages\/[^/]+\/reply-draft/, async route => { await new Promise(done => setTimeout(done, 1_200)); await route.fulfill({ json: draft }).catch(() => {}); });
  await page.route('**/api/calendar/events', route => route.fulfill({ json: { id: 'demo-event', htmlLink: 'https://calendar.google.com/' } }));

  // Headless Chromium draws no pointer, so the film has its own.
  await page.evaluate(() => {
    const style = document.createElement('style');
    style.textContent = `
      #film-pointer { position: fixed; left: 0; top: 0; z-index: 99999; width: 26px; height: 26px; pointer-events: none; }
      #film-pointer path { fill: #111827; stroke: #fff; stroke-width: 1.5; }
      #film-pointer.down path { fill: var(--accent); }`;
    const pointer = document.createElement('div');
    pointer.id = 'film-pointer';
    pointer.innerHTML = '<svg viewBox="0 0 24 24"><path d="M4 2v18l5-4.500 3.200 6.800 3-1.400-3.200-6.600h6.800Z"/></svg>';
    document.head.append(style);
    document.body.append(pointer);
    addEventListener('mousemove', event => { pointer.style.transform = `translate(${event.clientX - 4}px, ${event.clientY - 2}px)`; }, true);
    addEventListener('mousedown', () => pointer.classList.add('down'), true);
    addEventListener('mouseup', () => setTimeout(() => pointer.classList.remove('down'), 200), true);
  });
  // Captions stand in a band above the page, so they never cover a button; they are drawn here and joined to the frames later.
  const frames = fs.mkdtempSync(path.join(os.tmpdir(), 'readme-film-'));
  const captions = [];
  const drawCaption = async (text, index) => {
    const id = await page.evaluate(([value, height, number]) => {
      const band = document.createElement('div');
      band.id = `film-caption-${number}`;
      band.textContent = value;
      band.style.cssText = `position: fixed; inset: 0 0 auto; z-index: 99999; height: ${height}px; display: flex; align-items: center; justify-content: center;
        background: var(--accent); color: var(--bg); font-size: 24px; font-weight: 600;`;
      document.body.append(band);
      return band.id;
    }, [text, BAND, index]);
    await page.locator(`#${id}`).screenshot({ path: path.join(frames, `caption-${index}.png`) });
    await page.evaluate(value => document.getElementById(value).remove(), id);
  };
  const lines = ['Mail Radar checks your Gmail with a local AI model', 'Only the letters that matter, each in two sentences', 'Open a letter: main points and what to do',
    "A reply draft in the sender's language", 'Dates go to your calendar when you confirm'];
  for (const [index, text] of lines.entries()) await drawCaption(text, index);
  const caption = index => captions.push([Date.now(), index]);
  const wait = ms => page.waitForTimeout(ms);
  let at = { x: 640, y: 420 };
  await page.mouse.move(at.x, at.y);
  const moveTo = async (x, y) => {
    const steps = 14, from = at;
    for (let i = 1; i <= steps; i++) {
      const part = (1 - Math.cos(Math.PI * i / steps)) / 2;
      await page.mouse.move(from.x + (x - from.x) * part, from.y + (y - from.y) * part);
      await wait(30);
    }
    at = { x, y };
  };
  const point = async locator => { const box = await locator.boundingBox(); await moveTo(box.x + Math.min(box.width / 2, 260), box.y + Math.min(box.height / 2, 24)); };
  const click = async locator => { await point(locator); await wait(250); await page.mouse.down(); await wait(90); await page.mouse.up(); };
  const show = (locator, block = 'center') => locator.evaluate((element, place) => element.scrollIntoView({ block: place, behavior: 'smooth' }), block).then(() => wait(900));

  // Frames come from the browser only when something changes; each keeps its real time.
  const times = [];
  const session = await page.context().newCDPSession(page);
  session.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
    void session.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
    const time = Math.round(metadata.timestamp * 1000);
    if (times.length && time - times.at(-1) < FRAME_MS) return;
    fs.writeFileSync(path.join(frames, `${String(times.length).padStart(4, '0')}.png`), Buffer.from(data, 'base64'));
    times.push(time);
  });
  const card = item => page.locator(`.card[data-message-id="${item.id}"]`);

  // The page is drawn whole again after the bands before the first frame is taken.
  await wait(1_000);
  await page.screenshot();
  caption(0);
  await session.send('Page.startScreencast', { format: 'png', maxWidth: WIDTH, maxHeight: HEIGHT });
  started = Date.now();
  await card(clinic).waitFor({ timeout: CHECK_MS + 10_000 });
  caption(1);
  await wait(4_500);

  caption(2);
  await click(card(clinic));
  await card(clinic).locator('.details-original-toggle').waitFor();
  await show(card(clinic), 'start');
  await wait(4_000);

  // The owl and her words stay above the edge: they would cover the reply window.
  await show(card(shop), 'start');
  caption(3);
  await click(card(shop).locator('.mail-reply-local'));
  await page.locator('.reply-popover textarea').waitFor();
  await wait(3_500);
  await click(page.locator('.reply-popover').getByText('Kann der Tisch', { exact: false }).first());
  await wait(2_500);
  await page.keyboard.press('Escape');

  const event = card(clinic).locator('.details-event-body').first();
  await show(event);
  caption(4);
  await click(event.getByText('Add to calendar'));
  await show(page.locator('.calendar-form'));
  await wait(2_500);
  await click(page.locator('.calendar-form button[type=submit]'));
  await page.locator('#toast').getByText('Google Calendar').first().waitFor();
  await wait(4_000);
  await assertDemo(page);
  await session.send('Page.stopScreencast');
  const end = Date.now();
  await page.context().close();

  const name = `film-${scheme}.gif`;
  await promisify(execFile)('python3', ['-c', `
import json, sys, glob
from collections import Counter
from PIL import Image
folder, times, target, captions = sys.argv[1], json.loads(sys.argv[2]), sys.argv[3], json.loads(sys.argv[4])
files = sorted(glob.glob(folder + '/[0-9]*.png'))
bands = {i: Image.open(f'{folder}/caption-{i}.png').convert('RGB') for _, i in captions}
def frame(n):
    page, band = Image.open(files[n]).convert('RGB'), bands[[i for at, i in captions if at <= times[n + 1]][-1]]
    whole = Image.new('RGB', (page.width, page.height + band.height))
    whole.paste(band, (0, 0)); whole.paste(page, (0, band.height))
    return whole
# One palette for all frames, so colours do not flicker; the most frequent colours win, near ones merge.
counts = Counter()
for n in range(0, len(files), 12): counts.update(dict((c, k) for k, c in frame(n).getcolors(1 << 24)))
chosen = []
for colour, _ in counts.most_common(20000):
    if all(sum((a - b) ** 2 for a, b in zip(colour, other)) > 90 for other in chosen): chosen.append(colour)
    if len(chosen) == 255: break
palette = Image.new('P', (1, 1))
palette.putpalette([v for colour in chosen for v in colour] + list(chosen[0]) * (256 - len(chosen)))
frames = [frame(n).quantize(palette=palette, dither=Image.Dither.NONE) for n in range(len(files))]
frames[0].save(target, save_all=True, append_images=frames[1:], duration=[max(20, b - a) for a, b in zip(times, times[1:])], loop=0, optimize=False)
`, frames, JSON.stringify([...times, end]), path.join(out, name), JSON.stringify(captions)]);
  fs.rmSync(frames, { recursive: true });
  console.log('saved', name, times.length, 'frames,', Math.round((end - times[0]) / 1000), 's,', Math.round(fs.statSync(path.join(out, name)).size / 1024), 'KB');
}

const browser = await chromium.launch();
await Promise.all(['light', 'dark'].filter(scheme => !only || scheme === only).map(scheme => film(browser, scheme)));
await browser.close();
