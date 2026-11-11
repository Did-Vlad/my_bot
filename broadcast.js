// Безпечна розсилка підписникам теми
const config = require('./config');
const storage = require('./storage');

// Пауза чекає вказаний час, не блокуючи бота
function sleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

// Надсилає text усім підписникам теми. Збій одного не зупиняє розсилку іншим.
async function broadcast(bot, topic, text) {
  const ids = storage.listSubscribers(topic); // копія списку
  let delivered = 0;
  let failed = 0;

  for (const userId of ids) {
    try {
      await bot.telegram.sendMessage(userId, text);
      delivered = delivered + 1;
    } catch (error) {
      failed = failed + 1;
      console.error('Розсилка: не вдалося надіслати ' + userId + ':', error.message);
      if (error.code === 403) {
        // якщо користувач заблокував бота, то більше йому не пишемо
        try {
          storage.removeSubscriber(topic, userId);
        } catch (removeError) {
          console.error('Розсилка: не вдалося відписати ' + userId + ':', removeError.message);
        }
      }
    }
    await sleep(config.BROADCAST_PAUSE_MS); // Telegram: приблизно 30 повідомлень на секунду
  }
  return { delivered, failed };
}

module.exports = { broadcast, sleep };