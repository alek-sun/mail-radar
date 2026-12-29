import assert from 'node:assert/strict';
import test from 'node:test';
import { calendarEventKey, carryHiddenEvents, filterExcludedEvents, hideEvent, isHiddenEvent, normalizeCalendarEvents, normalizeSummaryDateYear, pruneHiddenEvents, showEvent, splitHiddenEvents, upcomingEvents } from './calendar-events.js';

test('yearless January event uses the next year for a December email', () => {
  const [event] = normalizeCalendarEvents([
    { date: '2026-12-20', title: 'Занятие по танцам', kind: 'appointment', location: '' }
  ], { emailDate: '2026-12-19T01:07:08.000Z', headline: 'Запись на танцы 20 января' });

  assert.equal(event.date, '2027-01-20');
});

test('weekday schedule aligns with its start date and year', () => {
  const events = normalizeCalendarEvents([
    { date: '2027-01-05', title: 'Занятие группы А2 (Понедельник)', kind: 'appointment', location: '' },
    { date: '2027-01-07', title: 'Занятие группы А2 (Среда)', kind: 'appointment', location: '' }
  ], { emailDate: '2026-12-16T19:38:39.000Z', headline: 'Запись на занятия в группе А2 с 11 января' });

  assert.deepEqual(events.map(event => event.date), ['2027-01-11', '2027-01-13']);
  assert.equal(normalizeSummaryDateYear(
    'Занятия начинаются с 11 января 2026 года по понедельникам и средам.',
    { emailDate: '2026-12-16T19:38:39.000Z', headline: 'Запись на занятия в группе А2 с 11 января' }
  ), 'Занятия начинаются с 11 января 2027 года по понедельникам и средам.');
});

test('event exclusions hide only the matching calendar event', () => {
  const events = [
    { date: '2027-01-20', title: 'Занятие по танцам', kind: 'appointment', location: '' },
    { date: '2027-01-21', title: 'Встреча', kind: 'meeting', location: 'Онлайн' }
  ];

  assert.deepEqual(filterExcludedEvents(events, [calendarEventKey(events[0])]), [events[1]]);
});

const dance = { date: '2027-01-20', title: 'Занятие', kind: 'appointment', location: '' };
const secondDance = { ...dance, date: '2027-01-27' };

test('hiding one of two events with the same title leaves the other, and showing it brings it back', () => {
  const mail = { id: 'a', events: [dance, secondDance] };
  const marks = hideEvent({}, 'a', dance);
  assert.deepEqual(splitHiddenEvents([mail, { id: 'b', events: [dance] }], marks), {
    shown: [{ mail, event: secondDance }, { mail: { id: 'b', events: [dance] }, event: dance }],
    hidden: [{ mail, event: dance }]
  });
  assert.equal(hideEvent(marks, 'a', { ...dance, location: undefined }), marks);
  assert.equal(showEvent(marks, 'a', secondDance), marks);
  assert.deepEqual(showEvent(marks, 'a', dance), {});
});

test('after a translation the event is hidden under both titles: a letter back from the trash keeps the old one', () => {
  const marks = hideEvent(hideEvent({}, 'a', dance), 'other', dance);
  const after = [{ ...dance, title: 'Dance class' }, { ...secondDance, title: 'Second dance class' }];
  const carried = carryHiddenEvents(marks, 'a', [dance, secondDance], after);
  assert.equal(isHiddenEvent(carried, 'a', after[0]), true);
  assert.equal(isHiddenEvent(carried, 'a', dance), true);
  assert.equal(isHiddenEvent(carried, 'a', after[1]), false);
  assert.deepEqual(carried.other, marks.other);
  // Read twice (the summary cache and the mail file), carried once.
  assert.equal(carryHiddenEvents(carried, 'a', [dance, secondDance], after), carried);
  assert.equal(carryHiddenEvents(marks, 'a', [secondDance], [after[1]]), marks);
  assert.deepEqual(showEvent(carried, 'a', after[0]), { other: marks.other });
});

test('equal titles on one day that get different translations both stay hidden or shown as they were', () => {
  const online = { ...dance, location: 'Онлайн' };
  const after = [{ ...dance, title: 'Class' }, { ...online, title: 'Lesson' }];
  const carried = carryHiddenEvents(hideEvent({}, 'a', online), 'a', [dance, online], after);
  assert.deepEqual(after.map(event => isHiddenEvent(carried, 'a', event)), [false, true]);
});

test('old marks go only when the letter is unknown and the event is over', () => {
  const past = { ...dance, date: '2026-12-01' };
  const marks = hideEvent(hideEvent(hideEvent(hideEvent({}, 'known', past), 'gone', past), 'gone', dance), 'over', past);
  const left = pruneHiddenEvents(marks, new Set(['known']), '2026-12-25');
  assert.deepEqual(Object.keys(left), ['known', 'gone']);
  assert.deepEqual([past, dance].map(event => isHiddenEvent(left, 'gone', event)), [false, true]);
  assert.equal(pruneHiddenEvents(left, new Set(['known']), '2026-12-25'), left);
});

test('a hidden event frees its place among the eight upcoming ones', () => {
  const events = Array.from({ length: 10 }, (_, index) => ({ ...dance, date: `2027-01-${String(20 - index).padStart(2, '0')}` }));
  const marks = hideEvent({}, 'a', events.at(-1));
  const upcoming = upcomingEvents(splitHiddenEvents([{ id: 'a', events }], marks).shown.map(({ event }) => event), '2027-01-01');
  assert.deepEqual(upcoming.map(event => event.date.slice(-2)), ['12', '13', '14', '15', '16', '17', '18', '19']);
  assert.equal(upcomingEvents(events, '2027-01-19').length, 2);
});
