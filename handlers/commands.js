const { BUTTONS, mainMenu } = require('../keyboards');
const { BOT_COMMANDS } = require('../config');
const { startCalendar } = require('./calendar');
const { userStates, vacationRequests } = require('../state');
const { getUser } = require('../storage');
const { parseNumber, parseJson, isInRange } = require('../utils/validators');
const { evaluateReview } = require('../utils/review');

const STATUS_LABELS = {
  pending: 'Очікуйте на рішення',
  approved: 'Заявку погоджено',
  declined: 'Заявку відхилено',
};

// Текст /help збирається зі списку команд з config.js
const HELP_TEXT =
  'Доступні команди:\n' +
  BOT_COMMANDS.map((c) => `/${c.command} - ${c.description}`).join('\n') +
  '\n\nКнопка "Моє KPI" - те саме, що /review, але покроково';

// Спільна функція для команди /vacation і кнопки «Подати заявку»
async function startVacation(ctx) {
  const user = getUser(ctx.from.id);

  // Якщо користувача ще немає у файлі даних, спершу реєструємо його (кроки в handlers/dialog.js).
  // Після вибору ролі діалог сам відкриє календар.
  if (!user) {
    userStates.set(ctx.from.id, { step: 'ask_first_name', employeeChatId: ctx.chat.id });
    await ctx.reply("Перед подачею заявки потрібно представитись.\nВведи своє ім'я:");
    return;
  }

  await ctx.reply(`${user.name} (${user.role}).`);
  await startCalendar(ctx, user);
}

async function showMyRequests(ctx) {
  const mine = [...vacationRequests.entries()]
    .filter(([, r]) => r.employeeChatId === ctx.chat.id);

  if (mine.length === 0) {
    await ctx.reply('У тебе ще немає заявок. Подай першу через /vacation.');
    return;
  }
  const lines = mine.map(([id, r]) =>
    `№${id}: ${r.start} — ${r.end} (${r.reason}) — ${STATUS_LABELS[r.status]}`
  );
  await ctx.reply('Твої заявки:\n\n' + lines.join('\n'));
}

async function showHelp(ctx) {
  await ctx.reply(HELP_TEXT);
}

module.exports = (bot) => {
  bot.start(async (ctx) => {
    await ctx.reply('Вітаю! Це бот обліку IT-компанії. Обери дію:', mainMenu);
  });

  // Довідка і заявки: команда і кнопка викликають одну й ту саму функцію
  bot.command('help', showHelp);
  bot.hears(BUTTONS.help, showHelp);
  bot.command('vacation', startVacation);
  bot.hears(BUTTONS.apply, startVacation);
  bot.command('my_requests', showMyRequests);
  bot.hears(BUTTONS.myRequests, showMyRequests);

  // Реєстрація і зміна даних про себе (один діалог на дві команди)
  bot.command(['register', 'update_profile'], async (ctx) => {
    userStates.set(ctx.from.id, {
      step: 'ask_first_name',
      profileOnly: true, // після ролі діалог завершується
      employeeChatId: ctx.chat.id,
    });
    await ctx.reply("Реєстрація / оновлення даних. Введи своє ім'я:");
  });

  // /me читає зі сховища (файл data/data.json), тому працює і після перезапуску бота
  bot.command('me', async (ctx) => {
    const user = getUser(ctx.from.id);
    if (user === null) {
      await ctx.reply('Ти ще не зареєстрований. Напиши /register');
      return;
    }
    const since = new Date(user.createdAt)
      .toLocaleString('uk-UA', { timeZone: 'Europe/Kiev' });
    await ctx.reply(`Ти — ${user.name}, роль: ${user.role}.\nЗареєстровано: ${since}`);
  });

  // Вихід з діалогу у будь-який момент
  bot.command('cancel', async (ctx) => {
    userStates.delete(ctx.from.id);
    await ctx.reply('Діалог скасовано.', mainMenu);
  });

  bot.command('my_id', async (ctx) => {
    await ctx.reply(`Твій chat id: ${ctx.chat.id}`);
  });

  // Атестація: /review <KPI %> <стаж місяців>
  bot.command('review', async (ctx) => {
    const parts = ctx.message.text.trim().split(/\s+/);
    const kpi = parseNumber(parts[1]);
    const experience = parseNumber(parts[2]);

    if (!isInRange(kpi, 0, 100) || !isInRange(experience, 0, Infinity)) {
      await ctx.reply(
        'Помилка вводу! Введіть команду у форматі:\n/review <kpi_%> <стаж місяців>\n' +
        'KPI від 0 до 100, стаж не менше 0.\nПриклад: /review 85 12'
      );
      return;
    }
    await ctx.reply(evaluateReview(kpi, experience));
  });

  // Кнопка "Моє KPI" запускає покроковий діалог (кроки в handlers/dialog.js)
  bot.hears(BUTTONS.kpi, async (ctx) => {
    userStates.set(ctx.from.id, { step: 'ask_kpi' });
    await ctx.reply('Введи свій KPI у відсотках (напр. 85):');
  });

  // /data: розбір JSON. try/catch схований у parseJson, тут лише перевірка на null
  bot.command('data', async (ctx) => {
    const text = ctx.message.text.split(' ').slice(1).join(' ');
    const data = parseJson(text);

    if (data === null) {
      await ctx.reply('Не вдалося розпізнати JSON. Приклад: /data {"kpi": 85, "experience": 12}');
      return;
    }
    await ctx.reply(`Отримав: ${JSON.stringify(data)}`);
  });
};