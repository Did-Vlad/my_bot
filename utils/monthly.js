// показники взяття відпусток по місяцях для команди /stat (лише читання, без Telegram).
// Рахються погоджені заявки; дні в очікуванні (очікує + на розгляді) показуються окремо.
const DAY_MS = 24 * 60 * 60 * 1000;
const MONTH_NAMES = ['січень', 'лютий', 'березень', 'квітень', 'травень', 'червень',
  'липень', 'серпень', 'вересень', 'жовтень', 'листопад', 'грудень'];
const BLOCKS = ['▁', '▂', '▃', '▄', '▅', '▆', '▇', '█'];

// 'YYYY-MM-DD' -> мс (північ за UTC), як у utils/stats.js
function isoToMs(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

// Скільки днів заявки припадає на кожен місяць року: масив із 12 чисел
function daysByMonth(requests, year) {
  const months = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  for (const r of requests) {
    for (let m = 0; m < 12; m++) {
      const from = Math.max(isoToMs(r.startDate), Date.UTC(year, m, 1));
      const to = Math.min(isoToMs(r.endDate), Date.UTC(year, m + 1, 0)); // 0-й день = останній день місяця m
      if (to >= from) {
        months[m] += Math.round((to - from) / DAY_MS) + 1;
      }
    }
  }
  return months;
}

function sparkline(values) {
  let min = Math.min(...values);
  let max = Math.max(...values);
  let text = '';
  for (const value of values) {
    let level = 0;   // усі нулі -> найнижчий рівень, а не «середній»: відпусток немає
    if (max > min) {
      level = Math.round((value - min) / (max - min) * 7);
    } else if (max > 0) {
      level = 3;
    }
    text += BLOCKS[level];
  }
  return text;
}

// Діаграма з підписами місяців 1–12: колонка = 3 символи, щоб 10–12 не з'їжджали
function monthChart(months) {
  const bars = sparkline(months);
  let top = '';
  let bottom = '';
  let i = 0;
  for (const bar of bars) {
    top += ' ' + bar + ' ';
    bottom += String(i + 1).padStart(2, ' ') + ' ';
    i++;
  }
  return top + '\n' + bottom;
}

// Зведення по заявках. { startDate, endDate, status, role, ... }
function yearStat(requests, year) {
  const approved = requests.filter((r) => r.status === 'approved');
  const waiting = requests.filter((r) => r.status === 'pending' || r.status === 'thinking');
  const months = daysByMonth(approved, year);
  const total = months.reduce((a, b) => a + b, 0);

  let peak = -1;
  for (let m = 0; m < 12; m++) {
    if (months[m] > 0 && (peak === -1 || months[m] > months[peak])) {
      peak = m;
    }
  }
  const people = new Set();
  const roles = {};
  let longest = 0;
  for (const r of approved) {
    const days = daysByMonth([r], year).reduce((a, b) => a + b, 0);
    if (days === 0) {
      continue;  // заявка не стосується цього року
    }
    people.add(r.telegramId);
    roles[r.role] = (roles[r.role] || 0) + days;
    if (days > longest) {
      longest = days;
    }
  }
  const requestsCount = approved.filter((r) => daysByMonth([r], year).some((d) => d > 0)).length;
  const waitingDays = daysByMonth(waiting, year).reduce((a, b) => a + b, 0);
  return { year, months, total, peak, longest, people: people.size, roles, requestsCount, waitingDays };
}

function escapeHtml(text) {
  return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function formatYearStat(s) {
  if (s.total === 0 && s.waitingDays === 0) {
    return `Відпустки за ${s.year} рік: заявок немає.`;
  }
  let text = `Відпустки за ${s.year} рік (погоджені)\n`;
  text += `Заявок: ${s.requestsCount} · днів відпустки: ${s.total}\n`;
  if (s.people > 0) {
    text += `Співробітників: ${s.people} · у середньому ${(s.total / s.people).toFixed(1)} дн. на людину\n`;
    text += `Найдовша відпустка: ${s.longest} дн.\n`;
  }
  if (s.peak >= 0) {
    text += `Пік: ${MONTH_NAMES[s.peak]} (${s.months[s.peak]} дн.)\n`;
  }
  const roleNames = Object.keys(s.roles);
  if (roleNames.length > 1) {
    text += 'По ролях: ' + roleNames.map((role) => `${role} — ${s.roles[role]} дн.`).join(', ') + '\n';
  }
  if (s.waitingDays > 0) {
    text += `Ще чекають рішення: ${s.waitingDays} дн.\n`;
  }
  return escapeHtml(text) + '\n<pre>' + monthChart(s.months) + '</pre>\nМісяці 1–12, висота стовпчика — дні відпустки.';
}

module.exports = { daysByMonth, sparkline, monthChart, yearStat, formatYearStat };