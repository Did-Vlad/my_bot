const fs = require('fs');
const { parseDate, isNonEmpty } = require('./validators');
const { toISO } = require('./dates');

const MAX_REASON_LENGTH = 200;
const MAX_PERIOD_DAYS = 60;
const DAY_MS = 24 * 60 * 60 * 1000;

// Крок 1: читання файлу. Файлу немає - очікувана ситуація (null), інше не приховуємо
function readCsvFile(filePath) {
  try {
    return fs.readFileSync(filePath, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') {
      return null;
    }
    throw error;
  }
}

// Крок 2: один рядок -> клітинки
function splitLine(line, separator) {
  const cells = line.split(separator);
  const result = [];
  for (const cell of cells) {
    result.push(cell.trim());
  }
  return result;
}

// Крок 3: весь текст -> рядки таблиці
function parseCsv(text) {
  if (text.charCodeAt(0) === 0xFEFF) {
    text = text.slice(1); // прибираємо невидимий BOM
  }
  const lines = text.split('\n');

  // розділювач визначаємо за першим непорожнім рядком (заголовком)
  const header = lines.find((line) => line.trim() !== '') || '';
  const separator = header.includes(';') ? ';' : ',';

  const rows = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim(); // trim прибирає пробіли й \r
    if (line === '') {
      continue;
    }
    rows.push({ lineNumber: i + 1, cells: splitLine(line, separator) });
  }
  return rows;
}

// Крок 4: перевірка кожного рядка. Стовпці: reason, start, end (ДД.ММ.РРРР)
function requestsFromCsv(text) {
  const rows = parseCsv(text);
  const good = [];
  const errors = [];
  const todayISO = toISO(new Date());

  for (let i = 1; i < rows.length; i++) { // з 1: перший рядок - заголовок
    const row = rows[i];
    const n = row.lineNumber;

    if (row.cells.length !== 3) {
      errors.push(`Рядок ${n}: має бути три стовпці (причина, початок, кінець), а знайдено ${row.cells.length}`);
      continue;
    }

    const [reason, startText, endText] = row.cells;

    if (!isNonEmpty(reason) || reason.length > MAX_REASON_LENGTH) {
      errors.push(`Рядок ${n}: причина порожня або довша за ${MAX_REASON_LENGTH} символів`);
      continue;
    }

    const start = parseDate(startText);
    if (start === null) {
      errors.push(`Рядок ${n}: дата початку «${startText}» не існує або не у форматі ДД.ММ.РРРР`);
      continue;
    }
    const end = parseDate(endText);
    if (end === null) {
      errors.push(`Рядок ${n}: дата кінця «${endText}» не існує або не у форматі ДД.ММ.РРРР`);
      continue;
    }
    if (end < start) {
      errors.push(`Рядок ${n}: кінець раніше початку`);
      continue;
    }

    const startDate = toISO(start);
    const endDate = toISO(end);
    if (startDate < todayISO) {
      errors.push(`Рядок ${n}: початок ${startText} уже в минулому`);
      continue;
    }
    if (Math.round((end - start) / DAY_MS) + 1 > MAX_PERIOD_DAYS) {
      errors.push(`Рядок ${n}: період довший за ${MAX_PERIOD_DAYS} днів`);
      continue;
    }

    good.push({ lineNumber: n, reason, startDate, endDate });
  }
  return { good, errors };
}

module.exports = { readCsvFile, splitLine, parseCsv, requestsFromCsv };