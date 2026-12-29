// Collects the Russian interface texts from the code into i18n/keys.json: string and template literals (values become
// {0}, {1}…; HTML inside a template is split into its text and its title/aria-label/placeholder/alt values), the texts
// and those attributes in index.html, and plural() word triples (as «one|few|many»). Model prompts (long texts) and
// regular expressions are left out. Needs acorn: run from /tmp/pw (`npm i acorn acorn-walk` there once).
//   cd /tmp/pw && node "<repo>/app/tools/i18n-extract.mjs"
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { activityLabels } from '../mail-stats.js';

const require = createRequire(path.join(process.cwd(), 'noop.js'));
const acorn = require('acorn');
const walk = require('acorn-walk');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cyr = /[А-Яа-яЁё]/;
const keys = new Map(); // key → Set(files)
const tidy = text => text.replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
const add = (text, file) => {
  const key = tidy(text);
  if (!key || !cyr.test(key) || key.length > 360) return;
  // A bare placeholder with a word or two of punctuation around it says nothing on its own.
  if (!keys.has(key)) keys.set(key, new Set());
  keys.get(key).add(file);
};
// HTML: text between tags, plus the visible attributes.
const fromHtml = (html, file) => {
  for (const match of html.matchAll(/\b(?:title|aria-label|placeholder|alt|data-tip)="([^"]*)"/g)) add(match[1], file);
  const text = html.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]*>/g, '\u0000');
  for (const piece of text.split('\u0000')) add(piece, file);
};
const fromString = (text, file) => (/<[a-z][^>]*>|<\/[a-z]/i.test(text) ? fromHtml(text, file) : add(text, file));

const pageModules = fs.existsSync(path.join(root, 'page')) ? fs.readdirSync(path.join(root, 'page')).sort().map(name => `page/${name}`) : [];
for (const file of ['app.js', ...pageModules, 'server.js', 'owl-lines.js', 'mail-helpers.js', 'ollama-setup.js', 'owl-species.js']) {
  const source = fs.readFileSync(path.join(root, file), 'utf8');
  const ast = acorn.parse(source, { ecmaVersion: 'latest', sourceType: 'module' });
  walk.full(ast, node => {
    if (node.type === 'Literal' && typeof node.value === 'string' && !node.regex) fromString(node.value, file);
    if (node.type === 'TemplateLiteral') {
      let text = '';
      node.quasis.forEach((quasi, index) => { text += quasi.value.cooked ?? quasi.value.raw; if (index < node.expressions.length) text += `{${index}}`; });
      fromString(text, file);
    }
    if (node.type === 'CallExpression' && node.callee.name === 'plural' && node.arguments.length === 4 && node.arguments.slice(1).every(arg => arg.type === 'Literal')) {
      add(node.arguments.slice(1).map(arg => arg.value).join('|'), file);
    }
  });
}
fromHtml(fs.readFileSync(path.join(root, 'index.html'), 'utf8').replace(/<style>[\s\S]*?<\/style>/, ''), 'index.html');
// The action names of the owl debug charts; the rest of mail-stats.js is written for the model.
for (const label of Object.values(activityLabels)) add(label, 'mail-stats.js');
// Texts that exist only as the page puts pieces together (a text node cut by an element, a label built at run time).
try { for (const key of JSON.parse(fs.readFileSync(path.join(root, 'i18n', 'extra-keys.json'), 'utf8'))) add(key, 'runtime'); } catch { }
const out = Object.fromEntries([...keys].sort(([a], [b]) => a.localeCompare(b, 'ru')).map(([key, files]) => [key, [...files].join(',')]));
fs.mkdirSync(path.join(root, 'i18n'), { recursive: true });
fs.writeFileSync(path.join(root, 'i18n', 'keys.json'), `${JSON.stringify(out, null, 1)}\n`);
console.log(Object.keys(out).length, 'keys');
