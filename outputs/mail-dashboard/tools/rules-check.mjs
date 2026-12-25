// Checks the style rules from CLAUDE.md in index.html: colours only through tokens (defined in :root and in both dark
// blocks), no rounded corners in «Моно». Problems that predate the check are listed in tools/rules-baseline.json and
// only reported with --all. Usage: node tools/rules-check.mjs [--all] [--write-baseline]; exit code 1 on new problems.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const styleStart = html.indexOf('<style>') + '<style>'.length;
const css = html.slice(styleStart, html.indexOf('</style>', styleStart));
const lineOf = (offset) => html.slice(0, styleStart + offset).split('\n').length;

// Flat list of declarations with their selector and enclosing at-rules.
function declarations(text) {
  const out = [];
  const stack = [];
  let buf = '';
  let start = 0;
  let quote = null;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quote) { buf += ch; if (ch === quote && text[i - 1] !== '\\') quote = null; continue; }
    if (ch === '/' && text[i + 1] === '*') { i = text.indexOf('*/', i + 2) + 1; continue; }
    if (ch === '"' || ch === "'") { quote = ch; buf += ch; continue; }
    if (ch === '{') { stack.push(buf.trim()); buf = ''; start = i + 1; continue; }
    if (ch === ';' || ch === '}') {
      const decl = buf.trim();
      if (decl.includes(':') && stack.length) {
        const colon = decl.indexOf(':');
        const selectors = stack.filter((s) => !s.startsWith('@'));
        out.push({
          prop: decl.slice(0, colon).trim(),
          value: decl.slice(colon + 1).trim(),
          selector: selectors.at(-1) || '',
          media: stack.filter((s) => s.startsWith('@')).join(' '),
          line: lineOf(start),
        });
      }
      buf = '';
      start = i + 1;
      if (ch === '}') stack.pop();
      continue;
    }
    buf += ch;
  }
  return out;
}

const decls = declarations(css);
const colorRe = /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?)\(\s*\d/i;
const withoutUrls = (value) => value.replace(/url\((?:"[^"]*"|'[^']*'|[^)]*)\)/g, '');
const isToken = (d) => d.prop.startsWith('--') && d.selector.startsWith(':root');
const problems = [];

// 1. Colours only through tokens.
for (const d of decls) {
  if (!isToken(d) && colorRe.test(withoutUrls(d.value))) problems.push(`${d.line}: colour literal outside :root tokens — ${d.selector} { ${d.prop}: ${d.value.slice(0, 60)} }`);
}

// 2. A colour token of the light :root needs a value in both dark blocks.
const lightTokens = decls.filter((d) => d.selector === ':root' && !d.media && d.prop.startsWith('--') && colorRe.test(withoutUrls(d.value)));
const darkMedia = new Set(decls.filter((d) => /prefers-color-scheme:\s*dark/.test(d.media) && d.selector.startsWith(':root')).map((d) => d.prop));
const darkTheme = new Set(decls.filter((d) => d.selector === ':root[data-theme="dark"]' && !d.media).map((d) => d.prop));
for (const t of lightTokens) {
  const missing = [!darkMedia.has(t.prop) && '@media (prefers-color-scheme: dark)', !darkTheme.has(t.prop) && ':root[data-theme="dark"]'].filter(Boolean);
  if (missing.length) problems.push(`${t.line}: colour token ${t.prop} has no dark value in ${missing.join(' and ')}`);
}

// 3. No rounded corners in «Моно»: one rule resets every radius with !important, and nothing may outrank it.
const reset = decls.some((d) => d.selector.startsWith(':root[data-style="mono"] *') && d.prop === 'border-radius' && /^0\s*!important$/.test(d.value));
if (!reset) problems.push('«Моно» lost its rule `:root[data-style="mono"] * { border-radius: 0 !important }`');
for (const d of decls) {
  if (!/^border(-[a-z]+)*-radius$/.test(d.prop) || !d.value.includes('!important') || /^0(px)?\s*!important$/.test(d.value)) continue;
  const bad = d.selector.split(',').map((s) => s.trim()).filter((s) => !s.includes(':not([data-style="mono"])'));
  if (bad.length) problems.push(`${d.line}: radius with !important overrides «Моно» — ${bad.join(', ').slice(0, 80)} { ${d.prop}: ${d.value} }`);
}

// Known problems are compared without line numbers, so edits elsewhere in the file do not break the baseline.
const baselineFile = path.join(root, 'tools/rules-baseline.json');
const key = (p) => p.replace(/^\d+: /, '');
if (process.argv.includes('--write-baseline')) {
  fs.writeFileSync(baselineFile, `${JSON.stringify([...new Set(problems.map(key))].sort(), null, 2)}\n`);
  console.log(`${problems.length} problems written to tools/rules-baseline.json`);
  process.exit(0);
}
const known = new Set(fs.existsSync(baselineFile) ? JSON.parse(fs.readFileSync(baselineFile, 'utf8')) : []);
const fresh = problems.filter((p) => !known.has(key(p)));
for (const p of process.argv.includes('--all') ? problems : fresh) console.log(p);
console.log(`${fresh.length} new problems${known.size ? ` (${problems.length - fresh.length} known, in tools/rules-baseline.json)` : ''}`);
process.exit(fresh.length ? 1 : 0);
