const NAME_REGEX = /^[A-Za-zА-Яа-яІіЇїЄєҐґ'’-]{2,30}$/;
const NUMBER_REGEX = /^-?\d+([.,]\d+)?$/;
const DATE_REGEX = /^\d{2}\.\d{2}\.\d{4}$/;

// Число або null (не NaN): зручно перевіряти value === null
function parseNumber(text) {
  const clean = String(text ?? '').trim();
  if (!NUMBER_REGEX.test(clean)) return null;
  return parseFloat(clean.replace(',', '.'));
}

function isNonEmpty(text) {
  return typeof text === 'string' && text.trim().length > 0;
}

function isInRange(value, min, max) {
  return value !== null && value >= min && value <= max;
}

function isValidName(text) {
  return NAME_REGEX.test(String(text ?? '').trim());
}

// Дата ДД.ММ.РРРР -> Date або null (31.02.2026 не пройде: такої дати не існує)
function parseDate(text) {
  if (!DATE_REGEX.test(text)) return null;
  const [d, m, y] = text.split('.').map(Number);
  const date = new Date(y, m - 1, d);
  const exists = date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d;
  return exists ? date : null;
}

// Лаб. 12: скільки годин ввів користувач. Без числа - 24 години, помилка - null
function parseHours(text) {
  if (text === undefined) {
    return 24;
  }
  const value = parseNumber(text);
  if (value === null || value <= 0 || value > 720) {
    return null; // не число, не додатне, або більше 30 діб
  }
  return value;
}

//скільки записів показати в /top. Без числа - 3; ціле від 1 до 10, інакше null
function parseCount(text) {
  if (text === undefined) {
    return 3;
  }
  const value = parseNumber(text);
  if (value === null || !Number.isInteger(value) || value < 1 || value > 10) {
    return null;
  }
  return value;
}

// дата ДД.ММ.РРРР, яка існує в календарі
function isValidDate(text) {
  return typeof text === 'string' && parseDate(text) !== null;
}

// try/catch охоплює лише одну ризиковану операцію
function parseJson(text) {
  try {
    return JSON.parse(text);
  } catch (error) {
    console.log('parseJson:', error.message);
    return null;
  }
}

module.exports = { parseNumber, isNonEmpty, isInRange, isValidName, parseDate, parseHours, parseCount, isValidDate, parseJson };