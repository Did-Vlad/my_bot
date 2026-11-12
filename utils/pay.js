const { salary_usd, avg_days_in_month } = require('../config');

const DAY_MS = 24 * 60 * 60 * 1000;

// Скільки днів у періоді заявки включно з першим і останнім. 'YYYY-MM-DD' -> UTC, щоб літній час не заважав
function periodDays(request) {
  const [sy, sm, sd] = request.startDate.split('-').map(Number);
  const [ey, em, ed] = request.endDate.split('-').map(Number);
  return Math.round((Date.UTC(ey, em - 1, ed) - Date.UTC(sy, sm - 1, sd)) / DAY_MS) + 1;
}

// Відпускні в доларах: зарплата ролі / середня кількість днів у місяці * дні відпустки.
// Повертає null, якщо для ролі не задано зарплату.
function calcPay(request) {
  const salaryUsd = salary_usd[request.role];
  if (salaryUsd === undefined) {
    return null;
  }
  const days = periodDays(request);
  const dailyUsd = salaryUsd / avg_days_in_month;
  return { days, salaryUsd, dailyUsd, totalUsd: dailyUsd * days };
}

module.exports = { periodDays, calcPay };