// The page starts in the order of its modules: each one imports the module before it first (see app.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const imports = file => [...read(file).matchAll(/^import (?:[^;]*? from )?'([^']+)';$/gm)].map(match => path.join(path.dirname(file), match[1]));
const pageFiles = () => fs.existsSync(path.join(root, 'page')) ? fs.readdirSync(path.join(root, 'page')).map(name => path.join('page', name)).sort() : [];

test('every page module is in the start chain, once', () => {
  const chain = [];
  for (let file = imports('app.js')[0]; file?.startsWith('page'); file = imports(file)[0]) {
    assert.ok(!chain.includes(file), `${file} is in the chain twice`);
    chain.push(file);
  }
  assert.deepEqual([...chain].sort(), pageFiles());
});

test('page modules import only files that exist', () => {
  for (const file of ['app.js', ...pageFiles()]) for (const target of imports(file)) assert.ok(fs.existsSync(path.join(root, target)), `${file} imports ${target}`);
});
