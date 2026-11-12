const { toDisplay } = require('./dates');
const { calcStats, groupByRole } = require('./stats');
const SAVE_FAILED_TEXT = 'Не вдалося зберегти дані. Спробуй пізніше.';

// "2027-07-15" + "2027-07-28" -> "15.07.2027 — 28.07.2027"
function formatPeriod(request) {
  return `${toDisplay(request.startDate)} — ${toDisplay(request.endDate)}`;
}

// Текст заявки для HR-менеджера
function formatHrMessage(request) {
  return (
    `Нова заявка №${request.id} на відпустку\n` +
    `Співробітник: ${request.name}\n` +
    `Роль: ${request.role}\n` +
    `Період: ${formatPeriod(request)}\n` +
    `Причина: ${request.reason}`
  );
}

// Лаб. 12: скільки часу минуло від моменту iso
function formatAgo(iso) {
  const minutes = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (minutes < 1) {
    return 'щойно';
  }
  if (minutes < 60) {
    return `${minutes} хв тому`;
  }
  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    return `${hours} год тому`;
  }
  return `${Math.floor(hours / 24)} дн тому`;
}

const STATUS_SHORT = { pending: 'очікує', thinking: 'на розгляді', approved: 'погоджено', declined: 'відхилено' };

// Один рядок заявки. withName - для HR (показуємо, чия заявка)
function formatRequestLine(request, withName) {
  const who = withName ? `${request.name}, ` : '';
  return `№${request.id}: ${who}${formatPeriod(request)} (${request.reason}) — ` +
    `${STATUS_SHORT[request.status]}, ${formatAgo(request.createdAt)}`;
}

// Лаб. 12: звіт за період, не більше 10 рядків
function formatPeriodReport(title, items, withName = false) {
  if (items.length === 0) {
    return `${title}: заявок немає.`;
  }
  let text = `${title}: ${items.length}`;
  const limit = 10;
  for (let i = 0; i < items.length && i < limit; i++) {
    text += '\n' + formatRequestLine(items[i], withName);
  }
  if (items.length > limit) {
    text += `\n… і ще ${items.length - limit}`;
  }
  return text;
}

// Лаб. 13: звіт зі статистикою тривалості відпусток: усього і по ролях
function formatStatsReport(title, requests) {
  const total = calcStats(requests);
  if (total === null) {
    return `${title}: заявок немає.`;
  }
  let text = `${title}\nЗаявок: ${total.count}. Дні відпустки: мін ${total.min}, макс ${total.max}, ` +
    `середнє ${total.avg.toFixed(1)}`;

  const groups = groupByRole(requests);
  text += '\n\nПо ролях:';
  for (const role of Object.keys(groups)) {
    const s = calcStats(groups[role]);
    text += `\n${role}: ${s.count} заявок, мін ${s.min}, макс ${s.max}, середнє ${s.avg.toFixed(1)}`;
  }
  return text;
}

// Лаб. 11: звіт про імпорт, не більше 5 помилок
function formatImportReport(addedCount, errors) {
  let text = `Імпортовано записів: ${addedCount}`;
  if (errors.length > 0) {
    text += `\nПропущено рядків: ${errors.length}`;
    const limit = 5;
    for (let i = 0; i < errors.length && i < limit; i++) {
      text += `\n• ${errors[i]}`;
    }
    if (errors.length > limit) {
      text += `\n… і ще ${errors.length - limit}`;
    }
  }
  return text;
}

// Помилки показуємо за порядком рядків у файлі
function sortErrors(errors) {
  const lineOf = (text) => {
    const match = /^Рядок (\d+)/.exec(text);
    return match ? Number(match[1]) : 0;
  };
  return [...errors].sort((a, b) => lineOf(a) - lineOf(b));
}

// ---------- Лаб. 16: курс валют і відпускні ----------
// Курс однієї валюти: "Долар США (USD): 41.2345 грн"
function formatRate(r) {
  let text = r.name + ' (' + r.code + '): ' + r.rate.toFixed(4) + ' грн\nКурс на ' + r.date;
  if (r.stale) {
    text = text + "\nУвага: немає зв'язку, показано збережений курс, він може бути неактуальним.";
  }
  return text;
}

// Відпускні за заявкою: у USD завжди, у гривнях лише якщо є курс
function formatPay(request, pay, rate) {
  let text =
    'Заявка №' + request.id + ': ' + formatPeriod(request) + ' (' + pay.days + ' дн)\n' +
    'Роль: ' + request.role + ', зарплата ' + pay.salaryUsd + ' USD/міс (≈ ' + pay.dailyUsd.toFixed(2) + ' USD/день)\n' +
    'Відпускні: ≈ ' + pay.totalUsd.toFixed(2) + ' USD';
  if (rate === null) {
    text = text + '\nКурс недоступний, суму в гривнях не розраховано.';
  } else {
    text = text + '\n≈ ' + (pay.totalUsd * rate.rate).toFixed(2) + ' грн (курс ' + rate.rate + ' на ' + rate.date + ')';
    if (rate.stale) {
      text = text + '\nУвага: курс може бути неактуальним.';
    }
  }
  return text;
}

module.exports = {
  SAVE_FAILED_TEXT, formatPeriod, formatHrMessage, formatImportReport, sortErrors,
  formatAgo, formatRequestLine, formatPeriodReport, formatStatsReport,
  formatRate, formatPay,
};