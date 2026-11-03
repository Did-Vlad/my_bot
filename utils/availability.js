const { MAX_OFF_PER_ROLE } = require('../config');
const { listRequests } = require('../storage');
const { toISO, fromISO, addDays, toDisplay } = require('./dates');

// 'past' | 'busy' | 'free'
function dayStatus(iso, employeeChatId, role, todayISO = toISO(new Date())) {
  if (iso < todayISO) return 'past';

  let sameRoleOff = 0;
  for (const req of listRequests()) {
    if (req.status === 'declined') continue;
    if (iso < req.startDate || iso > req.endDate) continue;
    if (req.telegramId === employeeChatId) return 'busy';
    if (req.role === role) sameRoleOff++;
  }
  return sameRoleOff >= MAX_OFF_PER_ROLE ? 'busy' : 'free';
}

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

// Лаб. 11: перший недоступний день періоду або null
function firstUnavailableDay(startISO, endISO, employeeChatId, role) {
  let current = fromISO(startISO);
  while (toISO(current) <= endISO) {
    const iso = toISO(current);
    if (dayStatus(iso, employeeChatId, role) !== 'free') return iso;
    current = addDays(current, 1);
  }
  return null;
}

// Лаб. 11: лишає періоди, які реально можна взяти
function filterAvailable(items, employeeChatId, role) {
  const good = [];
  const errors = [];
  const taken = new Map(); // день -> номер рядка файлу

  for (const item of items) {
    const busyDay = firstUnavailableDay(item.startDate, item.endDate, employeeChatId, role);
    if (busyDay !== null) {
      errors.push(`Рядок ${item.lineNumber}: ${toDisplay(busyDay)} недоступний (зайнятий або вже минув)`);
      continue;
    }

    let overlapLine = null;
    for (let d = fromISO(item.startDate); toISO(d) <= item.endDate; d = addDays(d, 1)) {
      if (taken.has(toISO(d))) {
        overlapLine = taken.get(toISO(d));
        break;
      }
    }
    if (overlapLine !== null) {
      errors.push(`Рядок ${item.lineNumber}: період перетинається з рядком ${overlapLine}`);
      continue;
    }

    for (let d = fromISO(item.startDate); toISO(d) <= item.endDate; d = addDays(d, 1)) {
      taken.set(toISO(d), item.lineNumber);
    }
    good.push(item);
  }
  return { good, errors };
}

module.exports = { dayStatus, reachableDays, firstUnavailableDay, filterAvailable };