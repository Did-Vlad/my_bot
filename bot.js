const { Telegraf } = require('telegraf');
const { BOT_TOKEN, BOT_COMMANDS } = require('./config');
const registerCommands = require('./handlers/commands');
const registerHr = require('./handlers/hr');
const registerCalendar = require('./handlers/calendar');
const registerDialog = require('./handlers/dialog');
const { loadData } = require('./storage');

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

// Коректна зупинка по Ctrl+C
process.once('SIGINT', () => bot.stop('SIGINT'));
process.once('SIGTERM', () => bot.stop('SIGTERM'));

// Запуск бота (неправильний токен -> 401)
async function main() {
  try {
    loadData();
    await bot.telegram.setMyCommands(BOT_COMMANDS); // меню "/" у Telegram
    await bot.launch(() => console.log('Бот запущено'));
  } catch (error) {
    console.error('Не вдалося запустити бота:', error.message);
    process.exit(1);
  }
}

main();