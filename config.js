require('dotenv').config();

const BOT_TOKEN = process.env.BOT_TOKEN;
const HR_CHAT_ID = Number(process.env.HR_CHAT_ID);

if (!BOT_TOKEN) {
  console.error('Не знайдено BOT_TOKEN у файлі .env');
  process.exit(1);
}

// На скільки місяців уперед показувати календар відпусток
const MONTHS_AHEAD = 12;

const ROLES = ['Розробник', 'Тестувальник', 'PM', 'DevOps', 'HR-Менеджер'];

const BOT_COMMANDS = [
  { command: 'start', description: 'Почати роботу' },
  { command: 'vacation', description: 'Подати заявку на відпустку' },
  { command: 'calendar', description: 'Календар відпусток' },
  { command: 'my_requests', description: 'Статус моїх заявок' },
  { command: 'update_profile', description: 'Оновити профіль' },
  { command: 'review', description: 'Атестація співробітника' },
  { command: 'cancel', description: 'Скасувати поточний діалог' },
  { command: 'help', description: 'Допомога' },
];

module.exports = { BOT_TOKEN, BOT_COMMANDS, HR_CHAT_ID, ROLES, MONTHS_AHEAD };