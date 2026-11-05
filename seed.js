// seed.js: тестові дані (Лаб. 12/13).
// Зупини бота перед запуском: бот тримає дані в пам'яті.
const storage = require('./storage');
storage.loadData();

function hoursAgo(hours) {
  return new Date(Date.now() - hours * 60 * 60 * 1000).toISOString();
}

// Спершу перевіряємо аргумент, щоб не додавати нічого, якщо він хибний
const userId = Number(process.argv[2]);
if (userId && !storage.getUser(userId)) {
  console.log('Цього користувача немає у data.json. Спершу зроби /register у боті.');
  process.exit(1);
}

// Ідентифікатори 900001+ вигадані, повідомлення цим людям не надсилаються.
const FIRST_TEST_ID = 900001;
if (storage.getUser(FIRST_TEST_ID)) {
  console.log('Тестові співробітники вже додані раніше, пропускаю.');
} else {
  const people = [
    { id: 900001, name: 'Шевченко Тарас', role: 'Розробник' },
    { id: 900002, name: 'Українка Леся', role: 'Розробник' },
    { id: 900003, name: 'Франко Іван', role: 'DevOps' },
    { id: 900004, name: 'Коцюбинський Михайло', role: 'Тестувальник' },
  ];
  for (const p of people) {
    storage.saveUser(p.id, p.name, p.role);
  }

  storage.addManyRequests(900001, [
    { reason: 'Seed: літо', startDate: '2029-07-01', endDate: '2029-07-14', createdAt: hoursAgo(30) },   // 14 днів
    { reason: 'Seed: зима', startDate: '2029-12-24', endDate: '2029-12-28', createdAt: hoursAgo(10) },   // 5 днів
  ]);
  storage.addManyRequests(900002, [
    { reason: 'Seed: канікули', startDate: '2029-08-01', endDate: '2029-08-21', createdAt: hoursAgo(50) }, // 21 день
  ]);
  storage.addManyRequests(900003, [
    { reason: 'Seed: короткий', startDate: '2029-03-05', endDate: '2029-03-06', createdAt: hoursAgo(4) },  // 2 дні
    { reason: 'Seed: довгий', startDate: '2029-09-01', endDate: '2029-09-30', createdAt: hoursAgo(70) },   // 30 днів
  ]);
  storage.addManyRequests(900004, [
    { reason: 'Seed: тиждень', startDate: '2029-05-10', endDate: '2029-05-16', createdAt: hoursAgo(2) },   // 7 днів
  ]);
  console.log('Додано тестових співробітників: 4, заявок: 6.');
}

// ---- Лаб. 12: заявки різного віку для твого акаунта (якщо вказано ID) ----
if (userId) {
  storage.addManyRequests(userId, [
    { reason: 'Тест 72 год', startDate: '2028-01-10', endDate: '2028-01-12', createdAt: hoursAgo(72) },
    { reason: 'Тест 48 год', startDate: '2028-02-10', endDate: '2028-02-12', createdAt: hoursAgo(48) },
    { reason: 'Тест 25 год', startDate: '2028-03-10', endDate: '2028-03-12', createdAt: hoursAgo(25) },
    { reason: 'Тест 23 год', startDate: '2028-04-10', endDate: '2028-04-12', createdAt: hoursAgo(23) },
    { reason: 'Тест 5 год', startDate: '2028-05-10', endDate: '2028-05-12', createdAt: hoursAgo(5) },
    { reason: 'Тест 1 год', startDate: '2028-06-10', endDate: '2028-06-12', createdAt: hoursAgo(1) },
  ]);
  console.log('Додано 6 тестових заявок для тебе: 72, 48, 25, 23, 5 і 1 година тому.');
}