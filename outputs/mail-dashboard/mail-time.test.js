// Days with 23 and 25 hours are checked on real clock changes, so the time zone is fixed before any date is made.
process.env.TZ = 'Europe/Amsterdam';
import assert from 'node:assert/strict';
import test from 'node:test';
import { addMailTime, isMailTimeReport, mailTimeStore, mailTimeWeek } from './mail-time.js';

const minute = 60_000;
const at = (...parts) => new Date(...parts).getTime();
const span = (from, minutes) => ({ from, to: from + minutes * minute });
const empty = () => mailTimeStore(null);
const now = at(2026, 11, 23, 12, 0); // Wednesday

test('overlaps, a second window and a repeated report count once', () => {
  const first = addMailTime(empty(), [], [span(now - 10 * minute, 5)], now);
  assert.deepEqual(first.store, { since: '2026-12-23', days: { '2026-12-23': 300 } });
  // The same report again.
  const again = addMailTime(first.store, first.counted, [span(now - 10 * minute, 5)], now);
  assert.equal(again.store.days['2026-12-23'], 300);
  // Another window: it covers the known interval and a minute on each side.
  const second = addMailTime(again.store, again.counted, [span(now - 11 * minute, 7)], now);
  assert.equal(second.store.days['2026-12-23'], 420);
  assert.deepEqual(second.counted, [span(now - 11 * minute, 7)]);
  // Overlaps inside one report, in any order.
  const mixed = addMailTime(empty(), [], [span(now - 5 * minute, 3), span(now - 7 * minute, 3), span(now - 6 * minute, 1)], now);
  assert.equal(mixed.store.days['2026-12-23'], 300);
  // The given store is left as it was: the file may fail to be written.
  assert.equal(first.store.days['2026-12-23'], 300);
});

test('a report that fills the gaps between known intervals adds only the gaps', () => {
  const known = addMailTime(empty(), [], [span(now - 9 * minute, 1), span(now - 6 * minute, 1)], now);
  const filled = addMailTime(known.store, known.counted, [span(now - 10 * minute, 10)], now);
  assert.equal(filled.store.days['2026-12-23'], 600);
  assert.equal(filled.counted.length, 1);
});

test('an interval is split at local midnight, New Year included', () => {
  const midnight = at(2027, 0, 1);
  const { store } = addMailTime(empty(), [], [{ from: midnight - 2 * minute, to: midnight + 3 * minute }], midnight + 5 * minute);
  assert.deepEqual(store, { since: '2026-12-31', days: { '2026-12-31': 120, '2027-01-01': 180 } });
  const week = mailTimeWeek(store, midnight + 5 * minute);
  assert.deepEqual(week.days.map(day => day.date), ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03']);
  assert.deepEqual(week.days.map(day => day.minutes), [null, null, null, 2, 3, null, null]);
  assert.equal(week.total, 5);
});

test('days of 23 and 25 hours keep their own time', () => {
  // The clock goes 02:00 → 03:00 on 29 March and 03:00 → 02:00 on 25 October 2026.
  for (const [month, date] of [[2, 29], [9, 25]]) {
    const key = `2026-${String(month + 1).padStart(2, '0')}-${date}`;
    const start = at(2026, month, date);
    const end = at(2026, month, date + 1);
    assert.equal((end - start) / 3_600_000, month === 2 ? 23 : 25);
    const over = addMailTime(empty(), [], [{ from: start - minute, to: start + minute }], start + minute);
    assert.equal(over.store.days[key], 60);
    const out = addMailTime(over.store, over.counted, [{ from: end - minute, to: end + minute }], end + minute);
    assert.equal(out.store.days[key], 120);
    assert.equal(Object.keys(out.store.days).length, 3);
    // Across the change itself: real minutes, not clock ones.
    const change = at(2026, month, date, 1, 58);
    assert.equal(addMailTime(empty(), [], [span(change, 5)], change + 5 * minute).store.days[key], 300);
  }
});

test('invalid intervals are skipped, the rest of the report counts', () => {
  const bad = [
    { from: now - 11 * minute, to: now - minute + 1 }, // over 10 minutes
    span(now - 24 * 60 * minute - 1, 1), // older than 24 hours
    { from: now - minute, to: now + 2_000 }, // ends in the future
    span(now + minute, 1),
    { from: now - minute, to: now - 2 * minute },
    { from: now - minute, to: now - minute },
    { from: String(now - minute), to: now }, { from: NaN, to: now }, {}, null, 5
  ];
  const skipped = addMailTime(empty(), [], bad, now);
  assert.deepEqual(skipped, { store: { since: '', days: {} }, counted: [] });
  assert.equal(addMailTime(empty(), [], [...bad, span(now - 10 * minute, 10)], now).store.days['2026-12-23'], 600);
});

test('a report is a list of up to 60 intervals', () => {
  assert.equal(isMailTimeReport(new Array(60).fill({})), true);
  assert.equal(isMailTimeReport(new Array(61).fill({})), false);
  assert.equal(isMailTimeReport([]), true);
  for (const value of [undefined, null, {}, 'x']) assert.equal(isMailTimeReport(value), false);
});

test('the last 35 days are kept, exact intervals for 24 hours', () => {
  const store = mailTimeStore({ since: '2026-10-01', days: { '2026-11-18': 60, '2026-11-19': 60, '2026-12-22': 60 } });
  const next = addMailTime(store, [span(now - 25 * 60 * minute, 5), span(now - 23 * 60 * minute, 5)], [span(now - minute, 1)], now);
  assert.deepEqual(Object.keys(next.store.days), ['2026-11-19', '2026-12-22', '2026-12-23']);
  assert.equal(next.store.since, '2026-10-01');
  assert.equal(next.counted.length, 2);
});

test('the week: days before the counting and to come have no time, finished days without use have 0', () => {
  const store = mailTimeStore({ since: '2026-12-22', days: { '2026-12-23': 90 } });
  const sunday = at(2026, 11, 27, 23, 59);
  assert.deepEqual(mailTimeWeek(store, at(2026, 11, 25, 9)).days.map(day => day.minutes), [null, 0, 2, 0, 0, null, null]);
  assert.equal(mailTimeWeek(store, sunday).days[0].date, '2026-12-21');
  assert.deepEqual(mailTimeWeek(store, sunday + 2 * minute).days.map(day => day.minutes), [0, null, null, null, null, null, null]);
  // Nothing counted yet: the counting starts today.
  assert.deepEqual(mailTimeWeek(empty(), now), { today: '2026-12-23', total: 0, days: mailTimeWeek(empty(), now).days });
  assert.deepEqual(mailTimeWeek(empty(), now).days.map(day => day.minutes), [null, null, 0, null, null, null, null]);
});

test('the total is the sum of the rounded days', () => {
  const store = mailTimeStore({ since: '2026-12-01', days: { '2026-12-21': 89, '2026-12-22': 89, '2026-12-23': 29 } });
  const week = mailTimeWeek(store, now);
  assert.deepEqual(week.days.slice(0, 3).map(day => day.minutes), [1, 1, 0]);
  assert.equal(week.total, 2);
});

test('short intervals add up without rounding each of them', () => {
  let state = { store: empty(), counted: [] };
  for (let index = 0; index < 100; index++) state = addMailTime(state.store, state.counted, [{ from: now - 60_000 + index * 500, to: now - 60_000 + index * 500 + 333 }], now);
  assert.equal(state.store.days['2026-12-23'], 33.3);
});

test('a damaged file gives what can still be read', () => {
  for (const value of [null, 5, [], 'x', { days: 7 }, { days: { nonsense: 5, '2026-12-20': 'a', '2026-12-21': -4 } }]) assert.deepEqual(mailTimeStore(value), { since: '', days: {} });
  assert.deepEqual(mailTimeStore({ since: 5, days: { '2026-12-22': 5, '2026-12-20': 7 } }), { since: '2026-12-20', days: { '2026-12-22': 5, '2026-12-20': 7 } });
});
