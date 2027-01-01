// Layout check for Mail Radar against a running server: every width × theme × style, no console errors,
// no horizontal overflow, screenshots for a look. Requests that change data are answered locally, so the real
// Gmail, calendar, statistics and app icon stay untouched. Up to 620 px also very long words in headlines, on made-up
// letters: at 390 and 320 px, or at the width of --only. With a finger (1024, 820, 700, 390 and 320 px) also the touch areas of
// small controls, at least 44×44 px and never over another control, in --lang and, except at 1024 and 700 px, the languages
// with the longest words.
//
// Playwright is not a dependency of the app. Run from a folder where it is installed:
//   mkdir -p /tmp/pw && cd /tmp/pw && npm i playwright && npx playwright install chromium   (once)
//   cd /tmp/pw && node "<repo>/app/tools/ui-check.mjs" [--base http://127.0.0.1:8765] [--out /tmp/mail-radar-shots] [--state idle|busy] [--only 390] [--text 90..115] [--lang en] [--signin again|access]
// --only takes any width (320 too). --signin shows the header button of an account that lost its access («Войти заново» or «Обновить доступ Gmail»).
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { day, demoMail, demoStatus, letter, openDemo } from './demo-mail.mjs';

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
  // Not innerWidth: on a phone it grows together with a page that is too wide.
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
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
      return { sliced, scrolled: scrollY > 200, height: header.height, more: more.right <= document.documentElement.clientWidth && more.left >= 0, overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth };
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

// Touch: small controls answer a finger on at least 44×44 px. The area is measured as the page sees it, point by point
// (elementFromPoint), so a neighbour that covers a part of it or a row that cuts it off counts too.
// The header is sticky, and centring its controls would scroll the page to the top and unfold it: the page is put back at once.
const touchSize = 44;
const touchProblems = ([selector, size]) => {
  const small = new Map();
  let measured = 0;
  for (const element of document.querySelectorAll(selector)) {
    if (!element.checkVisibility()) continue;
    measured += 1;
    const top = scrollY;
    element.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
    if (element.closest('main > header')) scrollTo({ top, behavior: 'instant' });
    const box = element.getBoundingClientRect();
    const [x, y] = [box.left + box.width / 2, box.top + box.height / 2];
    const hit = (left, top) => element.contains(document.elementFromPoint(left, top));
    const reach = (stepX, stepY) => { let steps = 0; while (steps < 200 && hit(x + stepX * (steps + .5), y + stepY * (steps + .5))) steps += 1; return steps; };
    const [width, height] = [reach(-1, 0) + reach(1, 0), reach(0, -1) + reach(0, 1)];
    if (width >= size && height >= size) continue;
    const name = `${element.id || element.className || element.parentElement.className} ${width}×${height}`;
    small.set(name, (small.get(name) || 0) + 1);
  }
  // Nothing to measure is a failure too: a box that did not open or a renamed class.
  const missing = measured ? selector.split(', ').filter(part => !document.querySelector(part)) : [selector];
  return [...missing.map(part => `nothing found for ${part}`), ...[...small].map(([name, count]) => `${name}px${count > 1 ? ` (${count})` : ''}`)];
};
// The drawn part of a control answers itself: the invisible area of a neighbour must not take its edge. Points 1 px inside the
// box, along its edges and in the middle; a round corner belongs to the card under it, not to another control.
const coveredProblems = scope => {
  const controls = 'button, a[href], input, summary, [role="button"]';
  const nameOf = element => element.id || element.className || element.parentElement.className;
  const covered = new Set();
  for (const element of document.querySelectorAll(scope)) for (const control of element.querySelectorAll(controls)) {
    if (!control.checkVisibility()) continue;
    const before = scrollY;
    control.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
    if (control.closest('main > header')) scrollTo({ top: before, behavior: 'instant' });
    // A long account name ends at the edge of its row: what the row cuts off is not on the screen.
    const row = control.closest('.account-tabs')?.getBoundingClientRect();
    for (const box of control.getClientRects()) {
      if (box.width < 4 || box.height < 4) continue;
      for (const x of [0, .25, .5, .75, 1]) for (const y of [0, .5, 1]) {
        const left = box.left + 1 + x * (box.width - 2);
        if (row && (left < row.left || left > row.right)) continue;
        const top = document.elementFromPoint(left, box.top + 1 + y * (box.height - 2))?.closest(controls);
        if (top && element.contains(top) && !top.contains(control) && !control.contains(top)) covered.add(`${nameOf(control)} is covered by ${nameOf(top)}`);
      }
    }
  }
  return [...covered];
};
// «⋯» stays on the screen without scrolling sideways, and the names of the intervals stay inside their buttons.
const menuFit = () => {
  const list = document.querySelector('#more-menu > .menu-list');
  const box = list.getBoundingClientRect();
  const cut = [...list.querySelectorAll('.frequency-option')].filter(option => {
    const text = document.createRange();
    text.selectNodeContents(option);
    const [name, button] = [text.getBoundingClientRect(), option.getBoundingClientRect()];
    return name.left < button.left - .5 || name.right > button.right + .5;
  }).map(option => option.textContent);
  return { left: Math.round(box.left), right: Math.round(document.documentElement.clientWidth - box.right), inside: list.scrollWidth - list.clientWidth, cut };
};
// The folded header under a finger: one low row with the first two accounts whole, without scrolling them.
const foldedProblems = () => {
  const header = document.querySelector('main > header');
  if (!header.classList.contains('is-compact')) return ['the header is not folded'];
  const row = document.querySelector('#account-tabs');
  const [height, before] = [header.getBoundingClientRect().height, row.scrollLeft];
  row.scrollLeft = 0;
  const edge = row.getBoundingClientRect().right;
  const cut = [...row.querySelectorAll('.account-tab')].slice(0, 2).map(tab => Math.round(tab.getBoundingClientRect().right - edge)).filter(extra => extra > 0);
  row.scrollLeft = before;
  return [...(height > 64 ? [`header ${Math.round(height)}px`] : []), ...cut.map(extra => `an account is cut by ${extra}px`)];
};
const headerControls = '.header-button, .model-status, .account-tab, .account-add';
const touchMail = { ...demoMail, marketingMessages: longWords.slice(2).map((headline, index) => letter({ marketing: true, senderName: 'Beispiel GmbH', subject: headline, headline, summary: '', details: 'A made-up offer.', date: new Date().toISOString(), category: 'other', until: index ? '' : day(2), code: index ? '' : 'DEMO20', url: 'https://shop.example/' })) };
const touchStatus = signIn ? { ...demoStatus, needsReauth: signIn === 'again', canModifyGmail: signIn === 'again', accounts: demoStatus.accounts.map((account, index) => ({ ...account, needsReauth: signIn === 'again' && !index })) } : demoStatus;
// The interface languages with the longest words besides --lang. From 700 px it is a tablet: the wide layout under a finger,
// where the actions of «Маркетинг» wrap under the promo code.
for (const width of (only ? widths : [1024, 820, 700, 390, 320]).filter(value => value <= 1024)) for (const style of ['mono', 'classic']) for (const code of new Set([1024, 700].includes(width) ? [lang] : [lang, 'de', 'nl', 'fr', 'es'])) {
  const page = await openDemo(browser, { base, width, height: 900, style, lang: code, touch: true, scale: 1, mail: touchMail, status: touchStatus });
  const name = `${width}-${style}-${code}-touch${textSize ? `-text${textSize}` : ''}${signIn ? `-signin-${signIn}` : ''}`;
  if (textSize) await page.evaluate(size => document.documentElement.style.setProperty('--text-zoom', String(size / 100)), textSize);
  const found = [];
  const check = async (place, selector, scope = '') => {
    found.push(...(await page.evaluate(touchProblems, [selector, touchSize])).map(problem => `${place}: ${problem}`));
    if (scope) found.push(...(await page.evaluate(coveredProblems, scope)).map(problem => `${place}: ${problem}`));
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    if (overflow > 0) found.push(`${place}: overflow ${overflow}px`);
  };
  const shot = place => page.screenshot({ path: path.join(out, `${name}-${place}.png`) });
  if (!await page.evaluate(() => matchMedia('(pointer: coarse)').matches)) found.push('the browser does not emulate a finger');
  await check('page', `${headerControls}, .mail-title-actions button`, '#cards .card');
  await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
  await page.waitForTimeout(300);
  await page.evaluate(() => { document.querySelector('#more-menu').open = true; for (const section of document.querySelectorAll('#more-menu .menu-section')) section.open = true; document.querySelector('#more-menu .menu-colors').classList.add('is-open'); });
  await page.waitForTimeout(600);
  await shot('menu');
  await check('menu', '#more-menu .menu-theme-options button, .menu-text-size-control button, .menu-color-toggle, .menu-swatches button, .menu-owl-swatches button', '#more-menu > .menu-list');
  // Also with the largest text: it leaves the menu the fewest pixels.
  for (const size of textSize ? [textSize] : [100, 115]) {
    await page.evaluate(value => document.documentElement.style.setProperty('--text-zoom', String(value / 100)), size);
    await page.waitForTimeout(300);
    const menu = await page.evaluate(menuFit);
    if (menu.left < 0 || menu.right < 0 || menu.inside > 0) found.push(`menu at ${size} %: off screen or scrolls sideways (left ${menu.left}px, right ${menu.right}px, inside ${menu.inside}px)`);
    if (menu.cut.length) found.push(`menu at ${size} %: wider than the button: ${menu.cut.join(', ')}`);
  }
  if (!textSize) await page.evaluate(() => document.documentElement.style.setProperty('--text-zoom', '1'));
  await page.evaluate(() => { document.querySelector('#more-menu').open = false; });
  await page.evaluate(() => scrollTo({ top: 900, behavior: 'instant' }));
  await page.waitForTimeout(400);
  await shot('scrolled');
  await check('scrolled', headerControls, 'main > header');
  if (width <= 620) {
    const folded = async place => found.push(...(await page.evaluate(foldedProblems)).map(problem => `${place}: ${problem}`));
    await folded('scrolled');
    // The fullest row: the key of «Войти заново» and new letters in the other account.
    await page.evaluate(() => {
      document.querySelector('#reauthorize').classList.remove('hidden');
      document.querySelector('.account-tab[aria-selected="false"] .account-count').textContent = '3';
    });
    await page.waitForTimeout(300);
    await shot('scrolled-key');
    await folded('scrolled with the key');
    await check('scrolled with the key', headerControls, 'main > header');
    if (!signIn) await page.evaluate(() => document.querySelector('#reauthorize').classList.add('hidden'));
  }
  // The header unfolds before the click, not under it.
  await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
  await page.waitForTimeout(400);
  // Several demo letters can be answered: the first one is enough.
  await page.locator('.card .mail-reply-local').first().click();
  await page.waitForTimeout(1_200);
  await shot('reply');
  await check('reply', '.reply-draft-icon, .reply-draft-lang button');
  await page.evaluate(() => { document.querySelector('.reply-draft-close').click(); scrollTo({ top: 0, behavior: 'instant' }); });
  await page.locator('#category-tab-marketing').click();
  await page.waitForTimeout(700);
  await shot('marketing');
  await check('marketing', '.marketing-level-option, .mail-title-actions button', '#cards .card');
  if (found.length) problems.push({ name, found });
  console.log(`${found.length ? 'FAIL' : 'ok  '} ${name}${found.length ? ` ${found.join(', ')}` : ''}`);
  await page.context().close();
}
await browser.close();
console.log(problems.length ? `${problems.length} problem(s); screenshots in ${out}` : `All good; screenshots in ${out}`);
process.exit(problems.length ? 1 : 0);
