const path = require('path');
require('dotenv').config();
const BOT_TOKEN = process.env.BOT_TOKEN;
const HR_CHAT_ID = Number(process.env.HR_CHAT_ID) || 0;
let DASHBOARD_TOKEN = process.env.DASHBOARD_TOKEN || '';
let DASHBOARD_REFRESH_S = 5;

if (!BOT_TOKEN) {
  console.error('Не знайдено BOT_TOKEN у файлі .env');
  process.exit(1);
}

if (!HR_CHAT_ID) {
  console.log('Увага: HR_CHAT_ID не задано в .env, заявки не буде кому відправити');
}

// Шлях до файлу даних: від папки проєкту, а не від папки запуску
const DATA_FILE = path.join(__dirname, 'data', 'data.json');

// Лаб. 11: файл, який читає команда /import
const IMPORT_FILE = path.join(__dirname, 'import', 'requests.csv');

// На скільки місяців уперед показувати календар відпусток
const MONTHS_AHEAD = 12;

// Скільки співробітників однієї ролі можуть бути у відпустці одночасно (для календаря)
const MAX_OFF_PER_ROLE = 1;

const ROLES = ['Розробник', 'Тестувальник', 'PM', 'DevOps', 'HR-Менеджер'];

// Меню команд Telegram (кнопка "/" біля поля вводу) і текст /help беруться звідси
const BOT_COMMANDS = [
  { command: 'start', description: 'Запуск бота' },
  { command: 'rate', description: 'Курс валют:/rate USD' },
  { command: 'pay', description: 'Орієнтовані відпускні за заявкою /pay' },
  { command: 'report', description: 'Звіт по відпустках: /report, /report DevOps, /report Діденко Владислав' },
  { command: 'top', description: 'Найдовші відпустки: /top 3' },
  { command: 'live', description: 'Останні показання датчиків' },
  { command: 'register', description: "Реєстрація: ім'я, прізвище, роль" },
  { command: 'stat', description: 'Показник взяття відпусток по місяцях: /stat[рік]' },
  { command: 'trend', description: 'Тестова діаграма відпусток: /trend <години>, <роль>' },
  { command: 'chart', description: 'Графік відпусток картинкою: /chart <години>, <роль>' },
  { command: 'me', description: 'Хто я: мої дані з файлу' },
  { command: 'vacation', description: 'Подати заявку на відпустку' },
  { command: 'calendar', description: 'Подати заявку, обравши дати в календарі' },
  { command: 'import', description: 'Імпорт відпусток із CSV-файлу' },
  { command: 'time', description: 'Поточний час: Київ і UTC' },
  { command: 'last', description: 'Заявки за останні N годин: /last 24' },
  { command: 'day', description: 'Заявки за добу: /day 13.10.2026' },
  { command: 'today', description: 'Заявки за сьогодні (за Києвом)' },
  { command: 'pending', description: 'Заявки без рішення понад N годин: /pending 24' },
  { command: 'daily', description: 'Щоденний звіт о 08:00 (увімк./вимк.)' },
  { command: 'remind', description: 'Нагадати через N хвилин: /remind 30 текст' },
  { command: 'reminders', description: 'Мої нагадування' },
  { command: 'my_requests', description: 'Статус моїх заявок' },
  { command: 'update_profile', description: "Змінити ім'я, прізвище та роль" },
  { command: 'review', description: 'Атестація: /review <KPI %> <стаж місяців>' },
  { command: 'data', description: 'Розбір JSON: /data {"kpi": 85, "experience": 12}' },
  { command: 'cancel', description: 'Скасувати поточний діалог' },
  { command: 'my_id', description: 'Показати мій chat id' },
  { command: 'subscribe', description: 'Підписатись на тему: /subscribe alert' },
  { command: 'unsubscribe', description: 'Відписатись від теми: /unsubscribe alert' },
  { command: 'subscriptions', description: ' Мої підписки' },
  { command: 'broadcast', description: 'Розсилка новин(лише адмінистратори!)' },
  { command: 'help', description: 'Список команд' },
];
const TOPICS = {
  report: 'щоденний звіт по відпустках',
  alert: 'сповіщення про аномалії (занадто довга відпустка)',
  news: 'новини від адміністратора',
};

const ALERT_MIN = 1;
const ALERT_MAX = 20; // Аномалія, якщо відпустка 1 <= && => 20 днів
const ADMIN_ID = Number(process.env.ADMIN_ID) || 0; // Адміністратор
const BROADCAST_PAUSE_MS = 50; // Пауза між розсилками в 50мс

// Курс Minfin
const MINF_URL = 'https://bank.gov.ua/NBUStatService/v1/statdirectory/exchange';
const base_currency = 'USD'; // Валюта за замовчуванням
const https_timeout_ms = 5000; // чекаємо відповідь від Minfin
const rate_cache_ms = 60 * 60 * 1000; // курс змінюється раз на добу, а кеш на годину

// Орієнтовні місячні зарплати в USD
const salary_usd = {
  'Розробник': 3000,
  'Тестувальник': 2000,
  'PM': 3500,
  'DevOps': 4500,
  'HR-Менеджер': 1800,
};

// Приймання показань від датчиків (симулятора) по HTTP
let INGEST_KEY = process.env.INGEST_KEY; // спільний «пароль» (файл .env)
let INGEST_PORT = Number(process.env.INGEST_PORT) || 3000; // порт HTTP-сервера бота
let INGEST_HOST = '127.0.0.1'; // слухаємо лише цей комп'ютер
let INGEST_URL = 'http://' + INGEST_HOST + ':' + INGEST_PORT + '/readings';
const avg_days_in_month = 30; // Середня кількість днів в місяці

module.exports = {
  BOT_TOKEN,
  DASHBOARD_TOKEN,
  DASHBOARD_REFRESH_S,
  HR_CHAT_ID,
  DATA_FILE,
  IMPORT_FILE,
  MONTHS_AHEAD,
  MAX_OFF_PER_ROLE,
  ROLES,
  BOT_COMMANDS,
  TOPICS,
  ALERT_MIN,
  ALERT_MAX,
  ADMIN_ID,
  BROADCAST_PAUSE_MS,
  MINF_URL,
  base_currency,
  https_timeout_ms,
  rate_cache_ms,
  salary_usd,
  avg_days_in_month,
  INGEST_KEY,
  INGEST_PORT,
  INGEST_HOST,
  INGEST_URL,
};