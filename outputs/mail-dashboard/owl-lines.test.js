import assert from 'node:assert/strict';
import test from 'node:test';
import { owlLine, wakeLines, errorLines, toMouseLines, owlFacts } from './owl-lines.js';

test('owlLine picks by state', () => {
  const fixed = value => () => value;
  assert.ok(errorLines.includes(owlLine('error', { random: fixed(0) }).text));
  assert.ok(wakeLines.includes(owlLine('asleep', { justWoke: true, random: fixed(0) }).text));
  const toMouse = owlLine('busy', { random: fixed(0.1) });
  assert.ok(toMouseLines.includes(toMouse.text) && toMouse.toMouse);
  assert.equal(owlLine('busy', { random: fixed(0.4), busyLines: ['письма!'] }).text, 'письма!');
  assert.equal(owlLine('asleep', { random: fixed(0.2), mailFacts: ['факт'] }).text, 'факт');
  assert.ok(owlFacts.includes(owlLine('asleep', { random: fixed(0.5) }).text));
});
