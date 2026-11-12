// Перевірка без Telegram: node check_nbu.js. Десять рядків результату.
const config = require('./config');
const { rateFor } = require('./utils/nbu');
const { calcPay } = require('./utils/pay');

async function attempt(title, action) {
  try {
    console.log(title + ': ' + (await action()));
  } catch (error) {
    console.log(title + ': ERROR (' + error.message + ')');
  }
}

(async () => {
  console.log('1. Node.js: ' + process.version + (Number(process.versions.node.split('.')[0]) >= 18 ? ' (ок)' : ' (потрібна 18 або вища)'));
  console.log('2. fetch: ' + (typeof fetch === 'function' ? 'є' : 'немає'));
  console.log('3. AbortSignal.timeout: ' + (typeof AbortSignal.timeout === 'function' ? 'є' : 'немає'));
  console.log('4. Налаштування: ' + [config.MINF_URL, config.base_currency, config.https_timeout_ms, config.rate_cache_ms, config.avg_days_in_month].every((v) => v !== undefined));  await attempt('5. USD', async () => { const r = await rateFor('USD'); return r.rate + ' грн на ' + r.date; });
  await attempt('6. EUR', async () => { const r = await rateFor('EUR'); return r.rate + ' грн на ' + r.date; });
  await attempt('7. Неіснуюча валюта ABC', async () => (await rateFor('ABC')) === null ? 'null (правильно)' : 'не null (помилка)');
  await attempt('8. Повторний USD (з кешу)', async () => { const t = Date.now(); const r = await rateFor('USD'); return (Date.now() - t) + ' мс, stale=' + r.stale; });
  const p = calcPay({ role: 'Розробник', startDate: '2027-07-01', endDate: '2027-07-14' });
  console.log('9. Відпускні Розробник, 14 днів: ' + (p === null ? 'ролі немає в SALARY_USD' : p.totalUsd.toFixed(2) + ' USD'));
  const missing = config.ROLES.filter((role) => config.SALARY_USD[role] === undefined);
  console.log('10. Ролі без зарплати в SALARY_USD: ' + JSON.stringify(missing));
})();