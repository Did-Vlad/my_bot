const { toDisplay } = require('./dates');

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

module.exports = { SAVE_FAILED_TEXT, formatPeriod, formatHrMessage, formatImportReport, sortErrors };