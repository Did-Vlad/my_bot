// check_scheduler.js: перевірка планувальника без бота й без очікування.
// Запуск при ЗУПИНЕНОМУ боті: node check_scheduler.js
const assert = require('assert');
const storage = require('./storage');
const scheduler = require('./scheduler');

storage.loadData();

//Правило щоденного звіту (у листопаді Київ = UTC+2)
assert.strictEqual(scheduler.shouldSendDaily(new Date('2026-11-05T05:00:00Z'), null), false);          // 07:00
assert.strictEqual(scheduler.shouldSendDaily(new Date('2026-11-05T06:00:00Z'), null), true);           // 08:00
assert.strictEqual(scheduler.shouldSendDaily(new Date('2026-11-05T09:00:00Z'), '05.11.2026'), false);  // вже надсилали
assert.strictEqual(scheduler.shouldSendDaily(new Date('2026-11-06T06:00:00Z'), '05.11.2026'), true);   // наступна доба
console.log('1. Правило звіту о 08:00: ок');

//Фальшивий Telegram збирає повідомлення замість відправки
const messages = [];
const fakeTelegram = {
  sendMessage: async (chatId, text) => { messages.push({ chatId, text }); },
};

async function main() {
  const TEST_USER = 8865996399;

  //Нагадування, час якого минув, надсилається й зникає
  const past = new Date(Date.now() - 60 * 1000).toISOString();
  storage.addReminder(TEST_USER, TEST_USER, 'перевірка', past);
  const sent = await scheduler.sendDueReminders(fakeTelegram);
  assert.strictEqual(sent, 1);
  assert.ok(messages[0].text.includes('перевірка'));
  assert.strictEqual(storage.listReminders(TEST_USER).length, 0);
  console.log('2. Нагадування надіслано й видалено: ок');

  //Нагадування в майбутньому не надсилається
  const future = new Date(Date.now() + 60 * 60 * 1000).toISOString();
  const reminder = storage.addReminder(TEST_USER, TEST_USER, 'пізніше', future);
  const sentLater = await scheduler.sendDueReminders(fakeTelegram);
  assert.strictEqual(sentLater, 0);
  storage.deleteReminder(reminder.id); // прибираємо за собою
  console.log('3. Майбутнє нагадування не надіслано: ок');

  //    Справжнє повідомлення від бота. Вам треба один раз натиснути /start у боті.
  const realId = Number(process.argv[2]);
  if (realId) {
    const { Telegraf } = require('telegraf');
    const { BOT_TOKEN } = require('./config');
    const realTelegram = new Telegraf(BOT_TOKEN).telegram; // лише відправка, без launch()
    storage.addReminder(realId, realId, 'Це нагадування надіслав планувальник (check_scheduler)', past);
    const realSent = await scheduler.sendDueReminders(realTelegram);
    assert.strictEqual(realSent, 1);
    console.log('4. Справжнє нагадування надіслано, перевір Telegram: ок');
  }

  console.log('Усі перевірки пройшли.');
}

main().catch((error) => {
  console.error('Перевірка не пройшла:', error.message);
  process.exit(1);
});