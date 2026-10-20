const { MAX_OFF_PER_ROLE } = require('../config');
const { vacationRequests } = require('../state');
const { toISO, fromISO, addDays } = require('./dates');

// Статус дня для співробітника: 'past' | 'busy' | 'free'
//  - past: день уже минув
//  - busy: у співробітника вже є заявка на цей день, або в його ролі вже забагато людей у відпустці
function dayStatus(iso, employeeChatId, role, todayISO = toISO(new Date())) {
  if (iso < todayISO) return 'past';

  let sameRoleOff = 0;
  for (const req of vacationRequests.values()) {
    if (req.status === 'declined') continue;
    if (iso < req.startISO || iso > req.endISO) continue;
    if (req.employeeChatId === employeeChatId) return 'busy';
    if (req.role === role) sameRoleOff++;
  }
  return sameRoleOff >= MAX_OFF_PER_ROLE ? 'busy' : 'free';
}

// Дні, до яких можна дотягнути відпустку від startISO без жодного зайнятого дня посередині
function reachableDays(startISO, employeeChatId, role, horizonISO) {
  const days = new Set();
  let current = fromISO(startISO);
  while (toISO(current) <= horizonISO) {
    const iso = toISO(current);
    if (dayStatus(iso, employeeChatId, role) !== 'free') break;
    days.add(iso);
    current = addDays(current, 1);
  }
  return days;
}

module.exports = { dayStatus, reachableDays };