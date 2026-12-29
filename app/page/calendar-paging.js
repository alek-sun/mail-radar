// First: the page starts in this order.
import './tabs.js';
import { renderCalendar } from './calendar.js';
import { $ } from './language.js';
import { calendarExpandedKey, reducedMotion, shared } from './state.js';

export function slideCalendar(direction) {
  const days = $('#calendar-days');
  if (reducedMotion.matches || !direction) return;
  days.classList.remove('is-sliding');
  days.style.setProperty('--dir', String(direction));
  void days.offsetWidth;
  days.classList.add('is-sliding');
}
$('#calendar-days').addEventListener('animationend', event => event.currentTarget.classList.remove('is-sliding'));
$('#calendar-prev').addEventListener('click', () => { shared.calendarMonth.setMonth(shared.calendarMonth.getMonth() - 1); renderCalendar(); slideCalendar(-1); });
$('#calendar-next').addEventListener('click', () => { shared.calendarMonth.setMonth(shared.calendarMonth.getMonth() + 1); renderCalendar(); slideCalendar(1); });
function renderCalendarExpand() {
  $('#calendar-expand').setAttribute('aria-pressed', String(shared.calendarExpanded));
  $('#calendar-expand').title = shared.calendarExpanded ? 'Показать один месяц' : 'Показать ещё два следующих месяца';
  document.querySelector('.calendar-column').classList.toggle('is-expanded', shared.calendarExpanded);
}
$('#calendar-expand').addEventListener('click', () => {
  shared.calendarExpanded = !shared.calendarExpanded;
  try { localStorage.setItem(calendarExpandedKey, shared.calendarExpanded ? '3' : '1'); } catch { }
  renderCalendarExpand();
  renderCalendar();
  slideCalendar(shared.calendarExpanded ? 1 : -1);
});
renderCalendarExpand();
$('#calendar-today').addEventListener('click', () => {
  const current = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  const direction = Math.sign(current - shared.calendarMonth);
  shared.calendarMonth = current;
  shared.selectedCalendarDate = '';
  renderCalendar();
  slideCalendar(direction);
});
