// Layout check for Mail Radar against a running server: every width × theme × style, no console errors,
// no horizontal overflow, screenshots for a look. Requests that change data are answered locally, so the real
// Gmail, calendar, statistics and app icon stay untouched. Up to 620 px also very long words in headlines, on made-up
// letters: at 390 and 320 px, or at the width of --only.
//
// Playwright is not a dependency of the app. Run from a folder where it is installed:
//   mkdir -p /tmp/pw && cd /tmp/pw && npm i playwright && npx playwright install chromium   (once)
//   cd /tmp/pw && node "<repo>/app/tools/ui-check.mjs" [--base http://127.0.0.1:8765] [--out /tmp/mail-radar-shots] [--state idle|busy] [--only 390] [--text 90..115] [--lang en] [--signin again|access]
// --only takes any width (320 too). --signin shows the header button of an account that lost its access («Войти заново» or «Обновить доступ Gmail»).
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { demoMail, letter, openDemo } from './demo-mail.mjs';

const require = createRequire(path.join(process.cwd(), 'noop.js'));
const { chromium } = require('playwright');
const arg = (name, fallback) => { const index = process.argv.indexOf(`--${name}`); return index > 0 ? process.argv[index + 1] : fallback; };
const base = arg('base', 'http://127.0.0.1:8765');
const out = arg('out', '/tmp/mail-radar-shots');
const state = arg('state', 'idle');
const only = arg('only', '');
const textSize = arg('text', '');
const lang = arg('lang', 'ru');
const signIn = arg('signin', '');
if (signIn && !['again', 'access'].includes(signIn)) throw new Error('--signin takes "again" or "access"');
fs.mkdirSync(out, { recursive: true });

const widths = only ? [Number(only)] : [1440, 1024, 880, 390];
const progress = state === 'busy'
  ? { active: true, phase: 'analyzing', status: 'Анализирую полные тексты писем…', percent: 40, total: 100, loaded: 40, analyzed: 40, newMailTotal: 3 }
  : { active: false, phase: 'complete', percent: 100, lastUpdated: 5 };
const browser = await chromium.launch();
const problems = [];
for (const width of widths) for (const scheme of ['light', 'dark']) for (const style of ['mono', 'classic']) {
  const touch = width < 500;
  const context = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: scheme, hasTouch: touch, isMobile: touch });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await page.addInitScript(([choice, text, code]) => {
    localStorage.setItem('mailRadar.styleVariant', choice);
    localStorage.setItem('mailRadar.lang', code);
    if (text) localStorage.setItem('mailRadar.textSize', text);
    HTMLMediaElement.prototype.play = () => Promise.resolve();
  }, [style, textSize, lang]);
  // Order matters: Playwright asks the last registered route first. The catch-all goes first, the specific ones after it.
  await page.route('**/api/**', route => route.request().method() === 'GET' ? route.continue() : route.fulfill({ json: { ok: true } }));
  await page.route('**/api/owl-mail-facts*', route => route.fulfill({ json: { facts: [] } }));
  await page.route('**/api/progress', route => route.fulfill({ json: progress }));
  if (signIn) await page.route('**/api/status', async route => {
    const status = await (await route.fetch()).json();
    return route.fulfill({ json: { ...status, connected: true, needsReauth: signIn === 'again', canModifyGmail: signIn === 'again' } });
  });
  await page.goto(base);
  await page.waitForTimeout(1_500);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  // The header's «⋯» stays on screen: settings and the language are only there. With --signin the button must be there too.
  const lost = await page.evaluate(selectors => selectors.filter(selector => {
    const box = document.querySelector(selector).getBoundingClientRect();
    return !box.width || box.left < 0 || box.right > document.documentElement.clientWidth;
  }), ['#more-menu > summary', ...(signIn ? ['#reauthorize'] : [])]);
  const name = `${width}-${scheme}-${style}-${state}${textSize ? `-text${textSize}` : ''}${signIn ? `-signin-${signIn}` : ''}.png`;
  await page.screenshot({ path: path.join(out, name) });
  // A narrow window: the first headline is on the first screen (844 px, a phone), and the scrolled header is one row with «⋯» in it.
  const narrow = [];
  if (width <= 620) {
    const headline = await page.evaluate(() => document.querySelector('#cards .mail-headline')?.getBoundingClientRect().bottom ?? 0);
    if (headline > 844) narrow.push(`first headline ends at ${Math.round(headline)}px`);
    await page.evaluate(() => scrollTo({ top: 500, behavior: 'instant' }));
    await page.waitForTimeout(300);
    const folded = await page.evaluate(() => {
      const header = document.querySelector('main > header').getBoundingClientRect();
      const more = document.querySelector('#more-menu > summary').getBoundingClientRect();
      // The accounts' counters: whole or not drawn at all.
      const row = document.querySelector('#account-tabs').getBoundingClientRect();
      const sliced = [...document.querySelectorAll('#account-tabs .account-count:not(:empty, .is-cut)')].map(count => count.getBoundingClientRect()).filter(box => box.width && (box.left < row.left || box.right > row.right)).length;
      return { sliced, scrolled: scrollY > 200, height: header.height, more: more.right <= document.documentElement.clientWidth && more.left >= 0, overflow: document.documentElement.scrollWidth - innerWidth };
    });
    if (folded.scrolled && folded.height > 72) narrow.push(`scrolled header ${Math.round(folded.height)}px`);
    if (!folded.more) narrow.push('scrolled header: «⋯» off screen');
    if (folded.sliced) narrow.push(`scrolled header: ${folded.sliced} sliced counter(s)`);
    if (folded.overflow > 0) narrow.push(`scrolled: overflow ${folded.overflow}px`);
    await page.screenshot({ path: path.join(out, name.replace('.png', '-scrolled.png')) });
  }
  const ok = overflow <= 0 && !lost.length && !errors.length && !narrow.length;
  if (!ok) problems.push({ name, overflow, lost, errors, narrow });
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${overflow > 0 ? ` overflow ${overflow}px` : ''}${lost.length ? ` off screen: ${lost.join(', ')}` : ''}${narrow.length ? ` ${narrow.join(', ')}` : ''}${errors.length ? ` errors: ${errors.join(' | ')}` : ''}`);
  await context.close();
}

// A word longer than the headline's column breaks inside it: nothing runs under the buttons or past the column.
// The last headline has ordinary words only: a word of up to six letters stays whole.
const longWords = ['Donaudampfschifffahrtselektrizitätenhauptbetriebswerkbauunterbeamtengesellschaft', 'Ihre Kraftfahrzeughaftpflichtversicherungsbescheinigung für 2027', 'File quarterly_report_final_version_for_the_accounting_department_2027.pdf', 'Call to polish the talk slides'];
const longLetters = fields => longWords.map(headline => letter({ senderName: 'Beispiel GmbH', subject: headline, headline, summary: 'A made-up letter with a very long word.', date: new Date().toISOString(), category: 'other', ...fields }));
const longMail = { ...demoMail, messages: longLetters({ canReply: true }), marketingMessages: longLetters({ marketing: true }), newMessageIds: [], customCategories: [] };
// The lines of the text are measured (Range), not its box: a word that does not break sticks out of the box.
const headlineProblems = () => [...document.querySelectorAll('#cards .card')].flatMap(card => {
  const text = card.querySelector('.mail-headline-text');
  const column = text.parentElement.getBoundingClientRect();
  const actions = card.querySelector('.mail-title-actions').getBoundingClientRect();
  const range = document.createRange();
  range.selectNodeContents(text);
  const lines = [...range.getClientRects()];
  const name = `«${text.textContent.slice(0, 16)}…»`;
  const split = [...text.textContent.matchAll(/\S+/g)].filter(({ 0: word, index }) => {
    if (word.length > 6) return false;
    const letters = document.createRange();
    letters.setStart(text.firstChild, index);
    letters.setEnd(text.firstChild, index + word.length);
    return [...letters.getClientRects()].filter(rect => rect.width).length > 1;
  }).map(([word]) => word);
  return [
    ...(split.length ? [`${name} splits ${split.join(', ')}`] : []),
    ...(lines.some(line => line.width) ? [] : [`${name} is not shown`]),
    ...(lines.some(line => line.right > column.right + 1) ? [`${name} is wider than its column`] : []),
    ...(lines.some(line => line.right > actions.left + 1 && line.left < actions.right - 1 && line.bottom > actions.top + 1 && line.top < actions.bottom - 1) ? [`${name} overlaps the buttons`] : [])
  ];
});
for (const width of (only ? widths : [390, 320]).filter(value => value <= 620)) for (const scheme of ['light', 'dark']) for (const style of ['mono', 'classic']) {
  const page = await openDemo(browser, { base, width, height: 900, scheme, style, touch: width < 500, scale: 1, mail: longMail });
  for (const list of ['mail', 'marketing']) {
    if (list === 'marketing') {
      await page.locator('#category-tab-marketing').click();
      await page.waitForTimeout(700);
    }
    const name = `${width}-${scheme}-${style}-long-word-${list}.png`;
    const found = await page.evaluate(headlineProblems);
    const count = await page.locator('#cards .card').count();
    if (count !== longWords.length) found.push(`${count} cards instead of ${longWords.length}`);
    await page.screenshot({ path: path.join(out, name), fullPage: true });
    if (found.length) problems.push({ name, found });
    console.log(`${found.length ? 'FAIL' : 'ok  '} ${name}${found.length ? ` ${found.join(', ')}` : ''}`);
  }
  await page.context().close();
}
await browser.close();
console.log(problems.length ? `${problems.length} problem(s); screenshots in ${out}` : `All good; screenshots in ${out}`);
process.exit(problems.length ? 1 : 0);
