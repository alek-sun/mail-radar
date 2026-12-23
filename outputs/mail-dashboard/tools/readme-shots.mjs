// Screenshots for the README on made-up mail (demo-mail.mjs), with the interface in English: no real letter, address or calendar entry gets
// into a picture. Needs a running server (for the page and its static files).
//   cd /tmp/pw && node "<repo>/outputs/mail-dashboard/tools/readme-shots.mjs" [--base http://127.0.0.1:8765] [--out <repo>/docs/screenshots]
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { messages, owlFacts, openDemo } from './demo-mail.mjs';

const require = createRequire(path.join(process.cwd(), 'noop.js'));
const { chromium } = require('playwright');
const arg = (name, fallback) => { const index = process.argv.indexOf(`--${name}`); return index > 0 ? process.argv[index + 1] : fallback; };
const here = path.dirname(fileURLToPath(import.meta.url));
const base = arg('base', 'http://127.0.0.1:8765');
const out = arg('out', path.resolve(here, '../../../docs/screenshots'));
fs.mkdirSync(out, { recursive: true });

const card = index => `.card[data-message-id="${messages[index].id}"]`;

// Each shot: page size, theme, what to do on the page, and what to cut out (a selector, padded), or the whole viewport.
const shots = [
  { name: 'overview-light.png', width: 1440, height: 1000, scheme: 'light' },
  { name: 'overview-dark.png', width: 1440, height: 1000, scheme: 'dark', busy: true },
  { name: 'classic.png', width: 1440, height: 1000, scheme: 'light', style: 'classic' },
  { name: 'phone.png', width: 390, height: 844, scheme: 'light', touch: true },
  { name: 'quick-reply.png', width: 1440, height: 1000, scheme: 'light', clip: '.reply-popover', pad: 1,
    act: async page => { await page.locator(`${card(1)} .mail-reply-local`).click(); await page.waitForTimeout(1_200); } },
  { name: 'details.png', width: 1440, height: 1800, scheme: 'light', clip: card(2), pad: 6,
    act: async page => {
      await page.locator(card(2)).click({ position: { x: 300, y: 40 } });
      await page.waitForSelector(`${card(2)} .details-original-toggle`);
      await page.locator(`${card(2)} .details-original-toggle`).click();
      await page.waitForTimeout(800);
    } },
  { name: 'calendar.png', width: 1440, height: 1500, scheme: 'light', clip: ['text=Upcoming events', '.calendar-form'], pad: 16,
    act: async page => { await page.getByText('Add to calendar').first().click(); await page.waitForTimeout(700); } },
  { name: 'owl.png', width: 1440, height: 1000, scheme: 'light', clip: ['#progress', '.owl-bubble'], pad: 8, css: 'main > header, body > header, .page > header { visibility: hidden; }',
    act: async page => {
      // A click on the owl: she does a trick and tells a fact; clicked until the fact is one about the mail.
      for (let i = 0; i < 12; i++) {
        await page.locator('.owl-scene').click({ position: { x: 125, y: 70 }, force: true });
        await page.waitForTimeout(700);
        const text = await page.locator('.owl-bubble').last().textContent().catch(() => '');
        if (owlFacts.includes(text)) break;
        await page.waitForTimeout(800);
      }
      await page.waitForTimeout(1_100);
    } },
  { name: 'settings.png', width: 1440, height: 1100, scheme: 'light', clip: '#more-menu > :not(summary)', pad: 1,
    act: async page => {
      await page.locator('#more-menu > summary').click();
      await page.locator('#more-menu details > summary', { hasText: 'Owl' }).first().click();
      await page.waitForTimeout(900);
    } }
];
const only = arg('only', '');
const browser = await chromium.launch();
for (const shot of shots.filter(item => !only || item.name.startsWith(only))) {
  const page = await openDemo(browser, { base, width: shot.width, height: shot.height, scheme: shot.scheme, style: shot.style || 'mono', touch: Boolean(shot.touch), busy: Boolean(shot.busy) });
  if (shot.css) await page.addStyleTag({ content: shot.css });
  await shot.act?.(page);
  if (!shot.act) await page.mouse.move(1, 1);
  let clip;
  if (shot.clip) {
    // Several selectors: the box that holds them all (the owl's strip with her bubble above it).
    const boxes = await Promise.all([shot.clip].flat().map(selector => page.locator(selector).last().boundingBox()));
    const pad = shot.pad || 0;
    const left = Math.max(0, Math.min(...boxes.map(box => box.x)) - pad);
    const top = Math.max(0, Math.min(...boxes.map(box => box.y)) - pad);
    const right = Math.max(...boxes.map(box => box.x + box.width)) + pad;
    const bottom = Math.max(...boxes.map(box => box.y + box.height)) + pad;
    clip = { x: left, y: top, width: right - left, height: bottom - top };
  }
  await page.screenshot({ path: path.join(out, shot.name), clip });
  console.log('saved', shot.name);
  await page.context().close();
}
await browser.close();
