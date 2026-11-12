const { Telegraf } = require('telegraf');
const { BOT_TOKEN, BOT_COMMANDS } = require('./config');
const registerCommands = require('./handlers/commands');
const registerHr = require('./handlers/hr');
const registerCalendar = require('./handlers/calendar');
const registerDialog = require('./handlers/dialog');
const { loadData } = require('./storage');
const { startScheduler } = require('./scheduler');
let ingest = require('./ingest')

if (!BOT_TOKEN) {
  console.error('BOT_TOKEN не задано. Перевір файл .env');
  process.exit(1);
}

const bot = new Telegraf(BOT_TOKEN);

registerCommands(bot);
registerHr(bot);
registerCalendar(bot);
registerDialog(bot);

// Остання сітка: помилки всередині обробників
bot.catch((err, ctx) => {
  console.error(`Помилка для ${ctx.updateType}:`, err);
  ctx.reply('Ой, щось пішло не так. Спробуй ще раз.').catch((error) => {
    console.error('Не вдалося надіслати повідомлення про помилку:', error.message);
  });
});

//таймер планувальника, щоб зупинити його разом із ботом
let schedulerTimer = null;

// Коректна зупинка по Ctrl+C
function shutdown(signal) {
  if (schedulerTimer) {
    clearInterval(schedulerTimer);
  }
  bot.stop(signal);
}
process.once('SIGINT', () => shutdown('SIGINT'));
process.once('SIGTERM', () => shutdown('SIGTERM'));

// Запуск бота (неправильний токен -> 401)
async function main() {
  try {
    loadData();
    await bot.telegram.setMyCommands(BOT_COMMANDS); // меню "/" у Telegram
    schedulerTimer = startScheduler(bot);           // Лаб. 14: до launch(), бо launch може не завершитись
    ingest.start(bot);
    await bot.launch(() => console.log('Бот запущено'));
  } catch (error) {
    console.error('Не вдалося запустити бота:', error);
    process.exit(1);
  }
}

main();