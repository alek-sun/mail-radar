// Checks the dictionaries in i18n/ against i18n/keys.json: every key translated, the same {n} placeholders, plural
// entries as { one, …, other } objects, no Cyrillic left in a translation.
//   node tools/i18n-check.mjs [code…]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { languages } from '../i18n.js';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'i18n');
const keys = Object.keys(JSON.parse(fs.readFileSync(path.join(dir, 'keys.json'), 'utf8')));
const codes = process.argv.slice(2).length ? process.argv.slice(2) : languages.map(item => item.code).filter(code => code !== 'ru');
const holes = text => [...String(text).matchAll(/\{(\d+)\}/g)].map(match => match[1]).sort().join(',');
let failed = false;
for (const code of codes) {
  const file = path.join(dir, `${code}.json`);
  if (!fs.existsSync(file)) { console.log(`${code}: no file`); failed = true; continue; }
  const dictionary = JSON.parse(fs.readFileSync(file, 'utf8'));
  const problems = [];
  for (const key of keys) {
    if (!(key in dictionary)) { problems.push(`missing: ${key}`); continue; }
    const value = dictionary[key];
    const forms = typeof value === 'string' ? [value] : value && typeof value === 'object' && 'other' in value ? Object.values(value) : null;
    if (!forms || forms.some(form => typeof form !== 'string')) { problems.push(`bad value: ${key}`); continue; }
    if (/^[^{|]+\|[^|]+\|[^|]+$/.test(key) && typeof value === 'string') problems.push(`plural key needs { one, other }: ${key}`);
    for (const form of forms) {
      if (holes(form) !== holes(key)) problems.push(`placeholders differ: ${key} → ${form}`);
      if (/[А-Яа-яЁё]/.test(form)) problems.push(`Cyrillic left: ${key} → ${form}`);
    }
  }
  for (const key of Object.keys(dictionary)) if (!keys.includes(key)) problems.push(`not a key: ${key}`);
  console.log(`${code}: ${keys.length - problems.filter(item => item.startsWith('missing')).length}/${keys.length} keys, ${problems.length} problems`);
  for (const problem of problems.slice(0, 40)) console.log(`  ${problem}`);
  if (problems.length) failed = true;
}
process.exit(failed ? 1 : 0);
