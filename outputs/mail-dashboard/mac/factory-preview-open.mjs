// Runs inside the sandbox (factory-preview.sb), started by factory-preview.mjs: the branch's server on its own port
// and a browser window with made-up mail (the branch's tools/demo-mail.mjs, as browser QA uses). Ends when the
// window is closed. Usage: node factory-preview-open.mjs <repo copy> <port> <playwright folder>
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const [repoDir, port, pwDir] = process.argv.slice(2);
const app = path.join(repoDir, 'outputs/mail-dashboard');
const { chromium } = createRequire(path.join(pwDir, 'x.js'))('playwright');
const { openDemo } = await import(pathToFileURL(path.join(app, 'tools/demo-mail.mjs')).href);

// No .env and no tokens: the copy has its own empty .data folder.
const server = spawn(process.execPath, ['server.js'], { cwd: app, env: { PATH: process.env.PATH, HOME: process.env.HOME, PORT: port }, stdio: 'inherit' });
const base = `http://127.0.0.1:${port}`;
for (let i = 0; i < 60; i++) {
  try { if ((await fetch(base)).ok) break; } catch {}
  await new Promise((resolve) => setTimeout(resolve, 500));
}
const browser = await chromium.launch({ headless: false, args: ['--window-size=1440,960'] });
const stop = () => { try { server.kill(); } catch {} process.exit(0); };
browser.on('disconnected', stop);
process.on('SIGTERM', async () => { await browser.close().catch(() => {}); stop(); });
const page = await openDemo(browser, { base, width: 1440, height: 900, scale: 1, lang: 'ru' });
// Closing the last tab ends the preview as well.
page.context().on('close', () => browser.close());
page.on('close', () => browser.close());
console.log(`preview open at ${base}`);
