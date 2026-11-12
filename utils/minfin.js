// Курс валют (відкритий API НБУ, ключ не потрібен). Потрібен Node.js 18+ (глобальний fetch).
const { MINF_URL, https_timeout_ms, rate_cache_ms } = require('../config');

// Кеш курсів: код валюти -> { code, name, rate, date, savedAt }
const cache = new Map();

// 1) тайм-аут, щоб бот не чекав вічно;
// 2) власна перевірка response.ok (404 і 500 для fetch не є помилкою);
// 3) await перед response.json().
async function getJson(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(https_timeout_ms) });
  if (!response.ok) {
    throw new Error('HTTP ' + response.status);
  }
  return await response.json();
}

// Курс однієї валюти до гривні.
//  - повертає null, якщо такої валюти немає
//  - кидає помилку, якщо немає мережі або відповідь дивна і в кеші нічого немає
async function rateFor(code) {
  const key = String(code).toUpperCase();

  // свіжий кеш (до rate_cache_ms)
  const cached = cache.get(key);
  if (cached && Date.now() - cached.savedAt < rate_cache_ms) {
    return { code: cached.code, name: cached.name, rate: cached.rate, date: cached.date, stale: false };
  }

  let data;
  try {
    data = await getJson(MINF_URL + '?valcode=' + encodeURIComponent(key) + '&json');
  } catch (error) {
    // мережі немає: віддаємо старий курс з позначкою stale, а якщо його немає, кидаємо помилку далі
    if (cached) {
      return { code: cached.code, name: cached.name, rate: cached.rate, date: cached.date, stale: true };
    }
    throw error;
  }

  if (!Array.isArray(data)) {
    throw new Error('Несподівана відповідь Minfin');
  }
  if (data.length === 0) {
    return null; // такої валюти немає
  }

  const item = data[0];
  if (typeof item.rate !== 'number' || typeof item.cc !== 'string' || typeof item.exchangedate !== 'string') {
    throw new Error('Несподівана відповідь Minfin');
  }

  const fresh = { code: item.cc, name: item.txt || item.cc, rate: item.rate, date: item.exchangedate, savedAt: Date.now() };
  cache.set(key, fresh);
  return { code: fresh.code, name: fresh.name, rate: fresh.rate, date: fresh.date, stale: false };
}

// Для тестів: скинути кеш
function clearRateCache() {
  cache.clear();
}

module.exports = { getJson, rateFor, clearRateCache };