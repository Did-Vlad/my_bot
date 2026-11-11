// scheduler.js: планувальник (Лаб. 14). Нагадування /remind і щоденний звіт о 08:00 за Києвом.
const { HR_CHAT_ID } = require('./config');
const storage = require('./storage');
const { formatPeriodReport } = require('./utils/format');

const CHECK_EVERY_MS = 30 * 1000; // як часто перевіряємо, чи пора щось надіслати
const DAILY_TIME = '08:00';       // час щоденного звіту за Києвом

function kyivDay(date) {
  return date.toLocaleDateString('uk-UA', { timeZone: 'Europe/Kiev' });
}

function kyivTime(date) {
  return date.toLocaleTimeString('uk-UA', {
    timeZone: 'Europe/Kiev', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  });
}

// Звіт треба надіслати, якщо вже 08:00 або пізніше і СЬОГОДНІ його ще не надсилали.
// Так звіт не задвоїться й не загубиться, якщо бот був вимкнений рівно о 08:00.
function shouldSendDaily(now, lastReportDate) {
  return kyivTime(now) >= DAILY_TIME && kyivDay(now) !== lastReportDate;
}

// Надсилає всі нагадування, час яких настав. Повертає, скільки надіслано.
async function sendDueReminders(telegram, now = new Date()) {
  let sent = 0;
  for (const reminder of storage.listDueReminders(now.getTime())) {
    try {
      await telegram.sendMessage(reminder.chatId, `Нагадування: ${reminder.text}`);
      sent++;
    } catch (error) {
      console.error('Не вдалося надіслати нагадування:', error.message);
    }
    try {
      storage.deleteReminder(reminder.id); // видаляємо в будь-якому разі, щоб не слати вічно
    } catch (error) {
      console.error('Не вдалося видалити нагадування:', error.message);
    }
  }
  return sent;
}

// Надсилає щоденний звіт підписникам. Повертає, скільки повідомлень надіслано.
async function sendDailyReport(telegram, now = new Date()) {
  if (!shouldSendDaily(now, storage.getLastReportDate())) {
    return 0;
  }
  const day = kyivDay(now);
  storage.setLastReportDate(day); // спершу позначаємо дату, щоб не було дубля

  const fresh = storage.listRequestsLastHours(24);
  const pending = storage.listPendingOlderThan(0);
  let sent = 0;

  for (const sub of storage.listSubscribers()) {
    const isHr = sub.userId === HR_CHAT_ID;
    const mine = (r) => isHr || r.telegramId === sub.userId;
    const text =
      `Щоденний звіт за ${day}\nБез рішення: ${pending.filter(mine).length}\n\n` +
      formatPeriodReport('Нові заявки за 24 год', fresh.filter(mine), isHr);
    try {
      await telegram.sendMessage(sub.chatId, text);
      sent++;
    } catch (error) {
      console.error('Не вдалося надіслати звіт:', error.message);
    }
    for (const userId of storage.listSubscribers('News')) {
      const isHr = userId === HR_CHAT_ID;
      const mine = (r) => isHr || r.telegramId === userId;
      const text = `Щоденний звіт за ${day}\nБез рішення: ${pending.filter(mine).length}\n\n` +
        formatPeriodReport('Нові заявки за 24 год', fresh.filter(mine), isHr);
        try {
          await telegram.sendMessage(userId, text);
          sent++;
        } catch(error){
          console.error('Не вдалось надіслати звіт:', error.message);
          if (error.code === 403) {
            try {
              storage.removeSubscriber('report', userId);
            } catch (removeError){
              console.error('Не вдалось відписати:', removeErrorr.message);
            }
          }
        }
    }
  }
  return sent;
}

// Запуск: перевірка раз на 30 секунд. Прапорець busy не дає перевіркам накладатися.
function startScheduler(bot) {
  let busy = false;
  async function tick() {
    if (busy) return;
    busy = true;
    try {
      await sendDueReminders(bot.telegram);
      await sendDailyReport(bot.telegram);
    } catch (error) {
      console.error('Планувальник:', error.message);
    } finally {
      busy = false;
    }
  }
  tick();
  return setInterval(tick, CHECK_EVERY_MS);
}

module.exports = { startScheduler, shouldSendDaily, sendDueReminders, sendDailyReport };