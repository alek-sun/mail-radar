// The pictures of the factory docs, each for GitHub's light and dark theme: the map (also in the root README), the Telegram
// bot, the auto mode and the isolation of the agents. Drawn at 1280 px and saved at scale 2; text is never below 19 px,
// because GitHub shows them about 830 px wide. Needs only Playwright:
//   cd /tmp/pw && node "<repo>/docs/factory/factory-art.mjs" [--only map|telegram|auto|safety]
// The owls are the app's own species (app/owl-species.js), one per agent; the white one is the bot's avatar.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(path.join(process.cwd(), 'noop.js'))('playwright');
const here = path.dirname(fileURLToPath(import.meta.url));
const only = process.argv[process.argv.indexOf('--only') + 1 || Infinity];

// A snapshot of GitHub data, typed by hand: merged factory PRs, the median from the label `accepted` to the merge, PRs with
// no rework round, and the cost of all agents since 25 December divided by the PRs merged since then ($116 / 28).
const PERIOD = '24–29 December 2026';
const NUMBERS = [['33', 'improvements<br>shipped in six days'], ['1 h 13 min', 'usual time from<br>“Do” to merged'], ['19 of 33', 'needed<br>no rework'], ['$4', 'each, for all agents,<br>at API prices']];

const data = (file, type) => `data:${type};base64,${fs.readFileSync(path.join(here, file)).toString('base64')}`;
const owl = (kind, size) => `<img class="owl" src="${data(`owls/${kind}.png`, 'image/png')}" style="height:${size}px" alt="">`;
const chips = (...names) => `<div class="chips">${names.map((n, i) => `<span${i ? '' : ' class="on"'}>${n}</span>`).join('')}</div>`;
const at = (x, y, w, h) => `left:${x}px;top:${y}px;width:${w}px;height:${h}px`;
// Orthogonal arrows: a list of points, `dash` for the way back.
const arrows = (w, h, list) => `<svg class="arrows" width="${w}" height="${h}"><defs>
  <marker id="tip" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0L10 5L0 10Z"/></marker>
  <marker id="tip-back" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path class="back" d="M0 0L10 5L0 10Z"/></marker></defs>
  ${list.map(([points, dash]) => `<polyline class="${dash ? 'dash' : ''}" points="${points}" marker-end="url(#tip${dash ? '-back' : ''})"/>`).join('')}</svg>`;
const head = (kicker, title, text) => `<header><i>${kicker}</i><h1>${title}</h1><p>${text}</p></header>`;

const agent = (x, kind, name, model, text) => `<div class="card agent" style="${at(x, 262, 273, 236)}"><div class="who">${owl(kind, 84)}<div><b>${name}</b><i>${model}</i></div></div><p>${text}</p></div>`;
// Two agents that work at the same time share a card.
const pair = (x, agents, text) => `<div class="card agent pair" style="${at(x, 262, 273, 236)}">${agents.map(([kind, name, model]) => `<div class="who">${owl(kind, 56)}<div><b>${name}</b><i>${model}</i></div></div>`).join('')}<p>${text}</p></div>`;
const map = {
  height: 1018,
  html: () => `${head('Mail Radar · agent factory', 'AI agents build the app. I press the buttons.', 'Claude Code on GitHub Actions, run from Telegram.')}
    ${arrows(1280, 1018, [['176,498 176,566'], ['384,570 384,502'], ['560,498 560,566'], ['720,570 720,502'], ['897,498 897,566'], ['1103,570 1103,502'], ['794,262 794,226 485,226 485,258', true]])}
    <div class="tag" style="left:640px;top:226px">problems? rework</div>
    ${agent(40, 'eagle', 'PM', 'Sonnet', 'Reads the code and brings small, useful ideas')}
    ${agent(349, 'grey', 'Developer', 'Opus', 'Writes the code, tests and translations')}
    ${pair(658, [['spectacled', 'QA', 'Sonnet'], ['tawny', 'Reviewer', 'Opus']], 'One tries the app, one reads the code')}
    ${agent(967, 'barn', 'Writer', 'Sonnet', 'Updates the docs and the screenshots')}
    <div class="card me" style="${at(40, 570, 378, 196)}"><b>I choose</b>${chips('Do', 'Later', 'Reject')}<p>Auto mode: takes one small idea a day by itself</p></div>
    <div class="card" style="${at(451, 570, 378, 196)}"><b>Scripts publish</b><p>Agents cannot push. A script scans the change for secrets and opens the pull request</p></div>
    <div class="card me" style="${at(862, 570, 378, 196)}"><b>I decide</b>${chips('Merge', 'Rework', 'Reject')}<p>Auto mode: merges when every check is clean</p></div>
    <div class="numbers">${NUMBERS.map(([n, text]) => `<div><b>${n}</b><span>${text}</span></div>`).join('')}</div>
    <footer><span>${PERIOD}</span><span>github.com/alek-sun/mail-radar</span></footer>`,
};

const chat = (x, step, title, sub, lines, ...rows) => `<div class="step" style="left:${x}px"><h2>${step}</h2><div class="bubble"><b>${title}</b><i>${sub}</i>${lines.map((l) => `<p>${l}</p>`).join('')}</div>
  ${rows.map((row, r) => `<div class="keys">${row.map((k, i) => `<span${!r && !i && k !== 'Stop' ? ' class="on"' : ''}>${k}</span>`).join('')}</div>`).join('')}</div>`;
const telegram = {
  height: 734,
  html: () => `<div class="corner">${owl('snowy', 132)}</div>${head('Control room', 'The whole factory is one Telegram chat', 'It answers in seconds, has no server, and stays silent unless it needs me.')}
    ${chat(40, '1. An idea arrives', 'Mark letters with attachments', '#60 · up to a day', ['A paperclip on the card shows which letters carry files.'], ['Do', 'Later', 'Reject'])}
    ${chat(451, '2. I watch it live', 'Building: Mark letters…', '#60', ['✓ Developer writes', '✓ Pull request', '▸ QA in the browser, 3 min'], ['Stop'])}
    ${chat(862, '3. I decide', 'Checks passed: Mark letters…', 'idea #60 · PR #63', ['What changed, and what is wrong, if anything.'], ['Merge', 'Reject'], ['What’s wrong', 'Open on Mac'])}
    <div class="commands">${[['any text', 'a new task'], ['/auto', 'auto mode, undo'], ['/status', 'what runs now'], ['/list', 'open decisions'], ['/ideas', 'three more ideas'], ['/usage', 'spending']].map(([c, t]) => `<div><b>${c}</b><span>${t}</span></div>`).join('')}</div>`,
};

const stage = (x, time, title, text, kind) => `<div class="card" style="${at(x, 236, 273, 236)}"><div class="who">${owl(kind, 72)}<div><b>${title}</b><i>${time}</i></div></div><p>${text}</p></div>`;
const auto = {
  height: 768,
  html: () => `${head('Auto mode · /auto', 'One small improvement a day, by itself', 'Off by default. Anything doubtful still comes to me.')}
    ${arrows(1280, 768, [['313,354 345,354'], ['622,354 654,354'], ['931,354 963,354'], ['1040,472 1040,506 640,506 640,540'], ['1166,472 1166,540'], ['794,236 794,202 485,202 485,232', true]])}
    <div class="tag" style="left:640px;top:202px">up to 5 reworks</div>
    ${stage(40, 'after 10:00', 'Pick', 'My own tasks first, then the smallest. No fit: the PM is asked again', 'eagle')}
    ${stage(349, 'Developer', 'Build', 'A run that failed is repeated, up to five times', 'grey')}
    ${stage(658, 'QA, Reviewer', 'Check', 'Tests, a walk in the browser and a code review', 'spectacled')}
    ${stage(967, 'a script', 'Merge?', 'Only if QA saw exactly this version and all is clean', 'snowy')}
    <div class="card good" style="${at(349, 540, 582, 188)}"><b>Clean: merged</b><p>It lands as a few commits: code, tests, translations, docs. One button undoes it. Back in manual mode, I can undo up to five.</p></div>
    <div class="card me" style="${at(967, 540, 273, 188)}"><b>Doubtful: mine</b><p>Mail, sign-in, network, privacy, old tests. It does not block tomorrow</p></div>
    <div class="card quiet" style="${at(40, 540, 273, 188)}"><b>Never taken</b><p>Large tasks and ideas I put off or rejected</p></div>`,
};

const safety = {
  height: 584,
  html: () => `${head('Safety', 'The agent that writes code cannot publish it', 'Every task runs as two separate jobs. Only files pass between them.')}
    ${arrows(1280, 584, [['570,402 706,402']])}
    <div class="tag" style="left:638px;top:372px">files only</div>
    <div class="card main" style="${at(40, 220, 530, 324)}"><div class="who">${owl('grey', 84)}<div><b>Agent job</b><i>with a model</i></div></div>
      <ul><li>Read-only GitHub token</li><li>Network: only the hosts on a list</li><li>No Telegram, no mail, no Gmail keys</li><li>Tests on made-up letters</li></ul></div>
    <div class="card" style="${at(710, 220, 530, 324)}"><div class="who"><svg class="gear" viewBox="0 0 21 21"><path d="M3 5h15v3H3zM3 13h15v3H3z"/><path class="dot" d="M5 6h1v1H5zM5 14h1v1H5zM8 6h1v1H8zM8 14h1v1H8z"/></svg><div><b>Publish job</b><i>no model</i></div></div>
      <ul><li>Takes the files, makes its own commit</li><li>Stops if it finds a secret</li><li>Stops if the factory itself is changed</li><li>Pushes, opens the pull request</li></ul></div>`,
};

const themes = {
  light: { bg: '#f4f6fa', dot: '#dde4ef', surface: '#ffffff', text: '#172033', body: '#3d4a63', muted: '#56627a', border: '#c3cee0', accent: '#2457c5', soft: '#e8eefb', on: '#ffffff', me: '#a84f0a', meSoft: '#fff3e4', good: '#23744a', goodSoft: '#e8f5ec' },
  dark: { bg: '#0b111c', dot: '#1f2a3c', surface: '#141d2c', text: '#eef3fc', body: '#c3cede', muted: '#93a1b8', border: '#3a4a64', accent: '#82a8ff', soft: '#17264a', on: '#0b111c', me: '#ffb454', meSoft: '#2a2010', good: '#6fd39b', goodSoft: '#10281d' },
};
const css = (t) => `
  ${[400, 600].map((w) => `@font-face{font-family:JBM;font-weight:${w};src:url(${data(`../../app/fonts/jetbrains-mono-latin-${w}-normal.woff2`, 'font/woff2')})}`).join('')}
  *{box-sizing:border-box;margin:0;padding:0} i{font-style:normal}
  body{position:relative;width:1280px;overflow:hidden;font:400 19px/1.42 JBM,monospace;color:${t.body};background:radial-gradient(circle,${t.dot} 1.5px,transparent 1.6px) 0 0/16px 16px ${t.bg}}
  header{position:absolute;left:40px;top:36px;width:1200px} header i{color:${t.accent};font-weight:600;font-size:20px} h1{font-size:42px;line-height:1.25;letter-spacing:-1.4px;color:${t.text};font-weight:600;margin:4px 0 6px} header p{font-size:21px}
  .arrows{position:absolute;inset:0} polyline{fill:none;stroke:${t.accent};stroke-width:3} polyline.dash{stroke:${t.me};stroke-dasharray:9 7} marker path{fill:${t.accent}} marker path.back{fill:${t.me}}
  .tag{position:absolute;transform:translate(-50%,-50%);padding:2px 12px;background:${t.bg};color:${t.me};font-weight:600;white-space:nowrap}
  .card{position:absolute;padding:18px;background:${t.surface};border:2px solid ${t.border}} .card>b,.who b{display:block;color:${t.text};font-size:24px;line-height:1.2;font-weight:600} .card>p{margin-top:12px}
  .agent,.main{border-color:${t.accent}} .agent .who b,.main .who b{color:${t.accent}}
  .me{border-color:${t.me};background:${t.meSoft}} .me>b{color:${t.me}} .good{border-color:${t.good};background:${t.goodSoft}} .good>b{color:${t.good}} .quiet{background:transparent;border-style:dashed}
  .who{display:flex;align-items:center;gap:14px} .who i{display:block;color:${t.muted};margin-top:4px} .owl{display:block;image-rendering:pixelated}
  .pair .who+.who{margin-top:8px} .pair .who i{margin-top:0} .pair>p{margin-top:8px}
  .chips{display:flex;gap:8px;margin-top:12px} .chips span,.keys span{padding:5px 13px;border:2px solid ${t.me};color:${t.me};font-weight:600;background:${t.surface}} .chips .on{background:${t.me};color:${t.on}}
  .numbers{position:absolute;left:40px;top:800px;width:1200px;height:142px;display:grid;grid-template-columns:repeat(4,1fr);background:${t.soft};border:2px solid ${t.accent}} .numbers div{padding:18px 20px} .numbers div+div{border-left:2px solid ${t.border}}
  .numbers b{display:block;font-size:38px;line-height:1.15;letter-spacing:-1.5px;color:${t.accent};white-space:nowrap;margin-bottom:6px} .numbers span{display:block;line-height:1.3}
  footer{position:absolute;left:40px;top:962px;width:1200px;display:flex;justify-content:space-between;color:${t.muted}}
  .corner{position:absolute;right:40px;top:40px}
  .step{position:absolute;top:204px;width:378px} h2{font-size:22px;color:${t.text};font-weight:600;margin-bottom:12px} .bubble{min-height:216px;padding:16px 18px;background:${t.surface};border:2px solid ${t.border}} .bubble b{display:block;color:${t.text};font-weight:600;line-height:1.3} .bubble i{display:block;color:${t.muted};margin:4px 0 12px}
  .keys{display:flex;gap:6px;margin-top:6px} .keys span{flex:1;text-align:center;padding:8px 4px;border-color:${t.accent};color:${t.accent};white-space:nowrap} .keys .on{background:${t.accent};color:${t.on}}
  .commands{position:absolute;left:40px;top:594px;width:1200px;display:grid;grid-template-columns:repeat(3,1fr);background:${t.soft};border:2px solid ${t.accent};padding:16px 20px;gap:10px 20px} .commands div{display:flex;gap:14px} .commands b{color:${t.accent};font-weight:600;width:104px}
  ul{list-style:none;margin-top:18px} li{padding:9px 0 9px 28px;position:relative;border-top:2px solid ${t.dot}} li::before{content:'';position:absolute;left:4px;top:18px;width:10px;height:10px;background:${t.accent}}
  .gear{width:84px;height:84px;fill:${t.muted}} .gear .dot{fill:${t.surface}}`;

const browser = await chromium.launch();
await Promise.all(Object.entries({ map, telegram, auto, safety }).filter(([name]) => !only || name === only).flatMap(([name, { height, html }]) => Object.entries(themes).map(async ([theme, t]) => {
  const page = await browser.newPage({ viewport: { width: 1280, height }, deviceScaleFactor: 2 });
  await page.setContent(`<!DOCTYPE html><meta charset="utf-8"><style>${css(t)} body{height:${height}px}</style>${html()}`);
  await page.evaluate(() => document.fonts.ready);
  // Text that does not fit its box is an error, not a surprise on GitHub.
  const spilled = await page.evaluate(() => [...document.querySelectorAll('.card,.bubble,.keys span,.numbers div,.commands div,header')].filter((e) => e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent.trim().slice(0, 50)));
  if (spilled.length) { console.error(`${name}-${theme}: does not fit: ${spilled.join(' | ')}`); process.exitCode = 1; }
  await page.screenshot({ path: path.join(here, `factory-${name}-${theme}.png`) });
})));
await browser.close();
