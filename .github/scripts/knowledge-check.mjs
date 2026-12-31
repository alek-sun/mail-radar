// Checks the form of docs/knowledge/: every topic is in the index, every entry is one line «- **Rule.** Why. (source)»,
// the files stay short, and nothing personal gets in. Exits with 1 and a list of problems.
// Usage: node knowledge-check.mjs [folder]
import fs from 'node:fs';
import path from 'node:path';

const dir = process.argv[2] || 'docs/knowledge';
const MAX_ENTRIES = 40;
const MAX_LENGTH = 400;
const SOURCE = /\((?:by hand|(?:#\d+|[0-9a-f]{7,40})(?:, (?:#\d+|[0-9a-f]{7,40}))*)\)$/;

const problems = [];
const index = fs.readFileSync(path.join(dir, 'README.md'), 'utf8');
const files = fs.readdirSync(dir).filter((f) => f !== 'README.md');
for (const [, name] of index.matchAll(/\]\(([\w-]+\.md)\)/g)) if (!files.includes(name)) problems.push(`README.md: ${name} does not exist`);
for (const file of files) {
  if (!/^[\w-]+\.md$/.test(file)) { problems.push(`${file}: only Markdown topics belong here`); continue; }
  if (!index.includes(`](${file})`)) problems.push(`${file}: not in the index (README.md)`);
  const entries = [];
  fs.readFileSync(path.join(dir, file), 'utf8').split('\n').forEach((line, i) => {
    if (/[\w.+-]+@[\w-]+\.\w+/.test(line)) problems.push(`${file}:${i + 1}: an email address`);
    if (/^\s+\S/.test(line)) problems.push(`${file}:${i + 1}: an entry is one line`);
    if (!line.startsWith('- ')) return;
    if (!/^- \*\*.+?\*\*/.test(line)) problems.push(`${file}:${i + 1}: no rule in bold`);
    if (!SOURCE.test(line)) problems.push(`${file}:${i + 1}: no source at the end: (#12), (a commit) or (by hand)`);
    if (line.length > MAX_LENGTH) problems.push(`${file}:${i + 1}: ${line.length} characters, at most ${MAX_LENGTH}`);
    const rule = line.match(/\*\*(.+?)\*\*/)?.[1].toLowerCase();
    if (rule && entries.includes(rule)) problems.push(`${file}:${i + 1}: the same rule twice`);
    entries.push(rule);
  });
  if (entries.length > MAX_ENTRIES) problems.push(`${file}: ${entries.length} entries, at most ${MAX_ENTRIES}: merge close ones, delete the outdated`);
}
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
console.log(`Knowledge base: ${files.length} topics, 0 problems`);
