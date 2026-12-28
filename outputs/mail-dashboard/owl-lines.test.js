import assert from 'node:assert/strict';
import test from 'node:test';
import { feedbackTopics } from './feedback.js';
import { owlLine, wakeLines, errorLines, grannySayings, miceSayings, toMouseLines, owlFacts, owlFactTopics } from './owl-lines.js';

const fixed = value => () => value;

test('owlLine picks by state', () => {
  assert.ok(errorLines.includes(owlLine('error', { random: fixed(0) }).text));
  assert.ok(wakeLines.includes(owlLine('asleep', { justWoke: true, random: fixed(0) }).text));
  const toMouse = owlLine('busy', { random: fixed(0.1) });
  assert.ok(toMouseLines.includes(toMouse.text) && toMouse.toMouse);
  assert.equal(owlLine('busy', { random: fixed(0.4), busyLines: ['письма!'] }).text, 'письма!');
  assert.equal(owlLine('asleep', { random: fixed(0.2), mailFacts: ['факт'] }).text, 'факт');
  assert.ok(owlFacts.includes(owlLine('asleep', { random: fixed(0.5) }).text));
});

test('rejected lines are left out, and an empty group gives way to the next', () => {
  const facts = owlFacts.slice(0, 2);
  assert.equal(owlLine('asleep', { random: fixed(0.5), facts, allowed: text => text !== facts[0] }).text, facts[1]);
  assert.ok(grannySayings.includes(owlLine('asleep', { random: fixed(0.5), allowed: text => !owlFacts.includes(text) }).text));
  assert.ok(grannySayings.includes(owlLine('error', { random: fixed(0), allowed: text => !errorLines.includes(text) }).text));
  // After the last group comes the first one.
  assert.equal(owlLine('asleep', { random: fixed(0.9), mailFacts: ['факт'], allowed: text => !miceSayings.includes(text) }).text, 'факт');
  assert.equal(owlLine('busy', { allowed: () => false }), null);
  assert.equal(owlLine('asleep', { random: fixed(0.5), choose: list => list.at(-1) }).text, owlFacts.at(-1));
});

test('the owl speaks of a failed check without the formal «вы»', () => {
  for (const line of errorLines) assert.doesNotMatch(line, /(?:йте|ите|ьте)(?:сь)?(?![а-яё])/i, line);
});

test('every built-in owl fact has a topic', () => {
  assert.equal(owlFacts.length, 12);
  for (const [text, topic] of owlFactTopics) assert.ok(topic !== 'other' && topic in feedbackTopics.owl, text);
});
