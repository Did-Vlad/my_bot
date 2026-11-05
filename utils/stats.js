// Підрахунки по заявках (лише читання, без Telegram і файлів). Лаб. 13
const DAY_MS = 24 * 60 * 60 * 1000;

// 'YYYY-MM-DD' -> число (мс від 1970, північ за UTC). UTC, щоб літній час не впливав на різницю днів
function isoToMs(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

// Скільки днів заявки припадає на рік year (включно з першим і останнім днем).
function daysInYear(request, year) {
  const from = Math.max(isoToMs(request.startDate), Date.UTC(year, 0, 1));
  const to = Math.min(isoToMs(request.endDate), Date.UTC(year, 11, 31));
  if (to < from) {
    return 0;
  }
  return Math.round((to - from) / DAY_MS) + 1;
}

// Підсумок по списку заявок за рік: погоджені дні, дні в очікуванні (очікує + на розгляді)
function vacationSummary(requests, year) {
  let approved = 0;
  let waiting = 0;
  for (const r of requests) {
    const days = daysInYear(r, year);
    if (r.status === 'approved') {
      approved += days;
    } else if (r.status === 'pending' || r.status === 'thinking') {
      waiting += days;
    } // відхилені не рахуємо
  }
  return { approved, waiting };
}

// «Значення» запису - тривалість відпустки в днях (аналог value з датчиків у слайдах).
function requestDays(request) {
  return Math.round((isoToMs(request.endDate) - isoToMs(request.startDate)) / DAY_MS) + 1;
}

// calcStats: зведення по списку записів: кількість, мінімум, максимум, середнє.
// Для порожнього списку повертає null.
function calcStats(requests) {
  if (requests.length === 0) {
    return null;
  }
  let min = requestDays(requests[0]);
  let max = min;
  let sum = 0;
  for (const r of requests) {
    const days = requestDays(r);
    if (days < min) min = days;
    if (days > max) max = days;
    sum += days;
  }
  return { count: requests.length, min, max, avg: sum / requests.length };
}

// groupByRole (аналог groupBySensor): { 'DevOps': [заявки], 'PM': [заявки] }
function groupByRole(requests) {
  const groups = {};
  for (const r of requests) {
    if (!groups[r.role]) {
      groups[r.role] = [];
    }
    groups[r.role].push(r);
  }
  return groups;
}

// topValues: n заявок з найбільшою тривалістю: знайти максимум, забрати з копії, повторити.
// Без sort: оригінальний список не змінюється.
function topValues(requests, n) {
  const rest = [...requests];
  const top = [];
  while (top.length < n && rest.length > 0) {
    let best = 0;
    for (let i = 1; i < rest.length; i++) {
      if (requestDays(rest[i]) > requestDays(rest[best])) {
        best = i;
      }
    }
    top.push(rest[best]);
    rest.splice(best, 1);
  }
  return top;
}

module.exports = { daysInYear, vacationSummary, requestDays, calcStats, groupByRole, topValues };