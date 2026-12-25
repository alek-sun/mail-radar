// Active time on the page, counted for all accounts together (.data/mail-time.json): seconds per local day, last 35 days.
// The page reports intervals { from, to } in ms; here they are checked, counted once and split at local midnight.
import { mailTimeLimits } from './mail-helpers.js';
import { keepDays, localDay, weekOf } from './mail-stats.js';

// A browser's clock may read a moment ahead of the server's.
const clockSkewMs = 1_000;
const isDay = value => /^\d{4}-\d{2}-\d{2}$/.test(value);
const shiftDay = (key, offset) => { const date = new Date(`${key}T12:00:00`); date.setDate(date.getDate() + offset); return localDay(date); };

// What the file holds; anything unreadable in it is left out.
export function mailTimeStore(value) {
  const days = Object.fromEntries(Object.entries(value?.days || {}).filter(([key, seconds]) => isDay(key) && Number.isFinite(seconds) && seconds >= 0));
  const since = isDay(value?.since) ? value.since : Object.keys(days).sort()[0] || '';
  return { since, days };
}

// A whole report is refused when it is no list or too long; a wrong interval inside it is only skipped.
export const isMailTimeReport = intervals => Array.isArray(intervals) && intervals.length <= mailTimeLimits.perReport;
const isValid = (item, now) => Number.isFinite(item?.from) && Number.isFinite(item?.to) && item.from < item.to
  && item.to - item.from <= mailTimeLimits.intervalMs && item.from >= now - mailTimeLimits.ageMs && item.to <= now + clockSkewMs;

function merge(intervals) {
  const merged = [];
  for (const { from, to } of [...intervals].sort((a, b) => a.from - b.from)) {
    const last = merged.at(-1);
    if (last && from <= last.to) last.to = Math.max(last.to, to);
    else merged.push({ from, to });
  }
  return merged;
}
// The parts of `intervals` that `counted` does not cover; both are merged and sorted.
function uncovered(intervals, counted) {
  const parts = [];
  for (let { from, to } of intervals) {
    for (const known of counted) {
      if (known.to <= from) continue;
      if (known.from >= to) break;
      if (known.from > from) parts.push({ from, to: known.from });
      from = known.to;
      if (from >= to) break;
    }
    if (from < to) parts.push({ from, to });
  }
  return parts;
}
// Midnight comes from the calendar, not from adding 24 hours: a day may have 23 or 25 of them.
function splitByDay({ from, to }) {
  const parts = [];
  while (from < to) {
    const date = new Date(from);
    const end = Math.min(to, new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1).getTime());
    parts.push({ day: localDay(date), ms: end - from });
    from = end;
  }
  return parts;
}

// Adds a report. `counted` holds the exact intervals of the last 24 hours (memory only), so a repeated report or a second
// window adds nothing. Returns the new { store, counted } and leaves the old ones as they were.
export function addMailTime(store, counted, intervals, now = Date.now()) {
  const known = counted.filter(item => item.to >= now - mailTimeLimits.ageMs);
  const reported = merge(intervals.filter(item => isValid(item, now)));
  const days = { ...store.days };
  let { since } = store;
  for (const { day, ms } of uncovered(reported, known).flatMap(splitByDay)) {
    days[day] = Math.round((days[day] || 0) * 1000 + ms) / 1000;
    if (!since || day < since) since = day;
  }
  const oldest = shiftDay(localDay(new Date(now)), -(keepDays - 1));
  for (const day of Object.keys(days)) if (day < oldest) delete days[day];
  return { store: { since, days }, counted: merge([...known, ...reported]) };
}

// The current week from Monday to Sunday in whole minutes; null for a day before the counting started or still to come.
export function mailTimeWeek(store, now = Date.now()) {
  const today = localDay(new Date(now));
  const since = store.since || today;
  const monday = weekOf(today);
  const days = Array.from({ length: 7 }, (_, index) => shiftDay(monday, index))
    .map(date => ({ date, minutes: date < since || date > today ? null : Math.round((store.days[date] || 0) / 60) }));
  return { today, total: days.reduce((sum, day) => sum + (day.minutes || 0), 0), days };
}
