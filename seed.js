// seed.js: тестові заявки різного віку (Лаб. 12). Запуск: node seed.js <твій Telegram ID>
const storage = require('./storage');
storage.loadData();

const userId = Number(process.argv[2]);
if (!userId) {
  console.log('Вкажи свій Telegram ID: node seed.js 123456789 (його покаже /my_id)');
  process.exit(1);
}
if (!storage.getUser(userId)) {
  console.log('Цього користувача немає у data.json. Спершу зроби /register у боті.');
  process.exit(1);
}

function hoursAgo(hours) {
  return new Date(Date.now() - hours * 60 * 60 * 1000).toISOString();
}

// Дати відпусток різні й далекі, щоб не заважати календарю
storage.addManyRequests(userId, [
  { reason: 'Тест 72 h', startDate: '2028-01-10', endDate: '2028-01-12', createdAt: hoursAgo(72) },
  { reason: 'Тест 48 h', startDate: '2028-02-10', endDate: '2028-02-12', createdAt: hoursAgo(48) },
  { reason: 'Тест 25 h', startDate: '2028-03-10', endDate: '2028-03-12', createdAt: hoursAgo(25) },
  { reason: 'Тест 23 h', startDate: '2028-04-10', endDate: '2028-04-12', createdAt: hoursAgo(23) },
  { reason: 'Тест 5 h', startDate: '2028-05-10', endDate: '2028-05-12', createdAt: hoursAgo(5) },
  { reason: 'Тест 1 h', startDate: '2028-06-10', endDate: '2028-06-12', createdAt: hoursAgo(1) },
]);
console.log('Додано 6 тестових заявок: 72, 48, 25, 23, 5 і 1 година тому.');