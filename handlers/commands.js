const { BUTTONS, mainMenu } = require('../keyboards');
const { BOT_COMMANDS } = require('../config');
const { userStates, profiles, vacationRequests } = require('../state');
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
  '\n\n Кнопка "Моє KPI" - те саме, що /review, але покроково';

// Спільні функції для команди і кнопки
async function startVacation(ctx) {
  const profile = profiles.get(ctx.from.id);

  // Збриаємо данні про користувача, якщо ще немає, далі діалог продовжується в форматі
  //заповнення заявки на відпустку
  if (!profile) {
    userStates.set(ctx.from.id, { step: 'ask_first_name', employeeChatId: ctx.chat.id });
    await ctx.reply("Перед подачею заявки потрібно представитись.\nВведи своє ім'я:");
    return;
  }

  userStates.set(ctx.from.id, { step: 'ask_start', employeeChatId: ctx.chat.id });
  await ctx.reply(
    `${profile.lastName} ${profile.firstName} (${profile.role}).\n` +
    'З якої дати відпустка? (формат ДД.ММ.РРРР, прикл. 20.10.2026)'
  );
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

  // Зміна даних про себе
  bot.command('update_profile', async (ctx) => {
    userStates.set(ctx.from.id, {
      step: 'ask_first_name',
      profileOnly: true, // після ролі діалог завершується
      employeeChatId: ctx.chat.id,
    });
    await ctx.reply("Оновлення даних. Введи своє ім'я:");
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