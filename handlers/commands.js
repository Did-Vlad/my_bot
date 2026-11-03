const { BUTTONS, mainMenu, decisionButtons } = require('../keyboards');
const { BOT_COMMANDS, HR_CHAT_ID, IMPORT_FILE } = require('../config');
const { startCalendar } = require('./calendar');
const { userStates } = require('../state');
const { getUser, listRequests, addManyRequests } = require('../storage');
const { parseNumber, parseJson, isInRange } = require('../utils/validators');
const { evaluateReview } = require('../utils/review');
const csv = require('../utils/csv');
const { filterAvailable } = require('../utils/availability');
const {
  SAVE_FAILED_TEXT, formatPeriod, formatHrMessage, formatImportReport, sortErrors,
} = require('../utils/format');

const MAX_IMPORT = 20; // скільки заявок можна імпортувати за раз
const MAX_SHOWN_REQUESTS = 20;

const STATUS_LABELS = {
  pending: 'Очікуйте на рішення',
  approved: 'Заявку погоджено',
  declined: 'Заявку відхилено',
};

const HELP_TEXT =
  'Доступні команди:\n' +
  BOT_COMMANDS.map((c) => `/${c.command} - ${c.description}`).join('\n') +
  '\n\nКнопка "Моє KPI" - те саме, що /review, але покроково';

async function startVacation(ctx) {
  const user = getUser(ctx.from.id);

  if (!user) {
    userStates.set(ctx.from.id, { step: 'ask_first_name', employeeChatId: ctx.chat.id });
    await ctx.reply("Перед подачею заявки потрібно представитись.\nВведи своє ім'я:");
    return;
  }

  await ctx.reply(`${user.name} (${user.role}).`);
  await startCalendar(ctx, user);
}

async function showMyRequests(ctx) {
  const mine = listRequests().filter((r) => r.telegramId === ctx.from.id);

  if (mine.length === 0) {
    await ctx.reply('У тебе ще немає заявок. Подай першу через /vacation.');
    return;
  }
  const shown = mine.slice(-MAX_SHOWN_REQUESTS);
  const lines = shown.map((r) =>
    `№${r.id}: ${formatPeriod(r)} (${r.reason}) — ${STATUS_LABELS[r.status]}`
  );
  const head = mine.length > shown.length
    ? `Твої заявки (останні ${shown.length} з ${mine.length}):`
    : 'Твої заявки:';
  await ctx.reply(head + '\n\n' + lines.join('\n'));
}

async function showHelp(ctx) {
  await ctx.reply(HELP_TEXT);
}

// ---------- ЛАБ. 11: команда /import (скриншот №2) ----------
async function importRequests(ctx) {
  const user = getUser(ctx.from.id);
  if (!user) {
    await ctx.reply('Спочатку зареєструйся: /register, потім повтори /import.');
    return;
  }

  // 1) читаємо файл
  let text;
  try {
    text = csv.readCsvFile(IMPORT_FILE);
  } catch (error) {
    console.error('import (читання файлу):', error.message);
    await ctx.reply('Не вдалося прочитати файл імпорту.');
    return;
  }
  if (text === null) {
    await ctx.reply('Файл імпорту не знайдено. Покладіть файл requests.csv у папку import і повторіть /import.');
    return;
  }

  // 2) перевіряємо формат рядків, потім вільні дні
  const parsed = csv.requestsFromCsv(text);
  const checked = filterAvailable(parsed.good, ctx.from.id, user.role);
  const errors = sortErrors([...parsed.errors, ...checked.errors]);

  if (checked.good.length === 0) {
    await ctx.reply(formatImportReport(0, errors) + '\nУ файлі немає жодного коректного рядка.');
    return;
  }
  if (checked.good.length > MAX_IMPORT) {
    await ctx.reply(`Забагато заявок: ${checked.good.length}. За один раз можна імпортувати не більше ${MAX_IMPORT}.`);
    return;
  }

  // 3) зберігаємо всі разом (або все, або нічого)
  let created;
  try {
    created = addManyRequests(ctx.from.id, checked.good);
  } catch (error) {
    console.error('import (збереження):', error.message);
    await ctx.reply(SAVE_FAILED_TEXT);
    return;
  }

  // 4) повідомляємо HR про кожну заявку
  let hrFailed = 0;
  for (const request of created) {
    try {
      await ctx.telegram.sendMessage(HR_CHAT_ID, formatHrMessage(request), decisionButtons(request.id));
    } catch (error) {
      console.error('import (повідомлення HR):', error.message);
      hrFailed++;
    }
  }

  let report = formatImportReport(created.length, errors);
  if (hrFailed > 0) {
    report += `\nHR не вдалося повідомити про заявок: ${hrFailed}. Вони збережені зі статусом «очікує».`;
  }
  await ctx.reply(report);
}

module.exports = (bot) => {
  bot.start(async (ctx) => {
    await ctx.reply('Вітаю! Це бот обліку IT-компанії. Обери дію:', mainMenu);
  });

  bot.command('help', showHelp);
  bot.hears(BUTTONS.help, showHelp);
  bot.command('vacation', startVacation);
  bot.hears(BUTTONS.apply, startVacation);
  bot.command('my_requests', showMyRequests);
  bot.hears(BUTTONS.myRequests, showMyRequests);
  bot.command('import', importRequests);

  bot.command(['register', 'update_profile'], async (ctx) => {
    userStates.set(ctx.from.id, {
      step: 'ask_first_name',
      profileOnly: true,
      employeeChatId: ctx.chat.id,
    });
    await ctx.reply("Реєстрація / оновлення даних. Введи своє ім'я:");
  });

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

  bot.command('cancel', async (ctx) => {
    userStates.delete(ctx.from.id);
    await ctx.reply('Діалог скасовано.', mainMenu);
  });

  bot.command('my_id', async (ctx) => {
    await ctx.reply(`Твій chat id: ${ctx.chat.id}`);
  });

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

  bot.hears(BUTTONS.kpi, async (ctx) => {
    userStates.set(ctx.from.id, { step: 'ask_kpi' });
    await ctx.reply('Введи свій KPI у відсотках (напр. 85):');
  });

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