const { Telegraf } = require('telegraf');
const { BOT_TOKEN, BOT_COMMANDS } = require('./config');
const registerCommands = require('./handlers/commands');
const registerHr = require('./handlers/hr');
const registerCalendar = require('./handlers/calendar');
const registerDialog = require('./handlers/dialog');

const bot = new Telegraf(BOT_TOKEN);

registerCommands(bot);
registerHr(bot);
registerCalendar(bot);
registerDialog(bot);

// Остання сітка: помилки всередині обробників
bot.catch((err, ctx) => {
  console.log(`Помилка для ${ctx.updateType}:`, err);
  ctx.reply('Ой, щось пішло не так. Спробуй ще раз.').catch((error) => {
    console.log('Не вдалося надіслати повідомлення про помилку:', error.message);
  });
});

// Запуск бота теж ризикована операція (неправильний токен -> 401)
async function main() {
  try {
    await bot.telegram.setMyCommands(BOT_COMMANDS); // меню "/" у Telegram
    await bot.launch(() => console.log('Бот запущено'));
  } catch (error) {
    console.error('Не вдалося запустити бота:', error.message);
    process.exit(1);
  }
}

main();