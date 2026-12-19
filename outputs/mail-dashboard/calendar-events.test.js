import assert from 'node:assert/strict';
import test from 'node:test';
import { calendarEventKey, filterExcludedEvents, normalizeCalendarEvents, normalizeSummaryDateYear } from './calendar-events.js';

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
