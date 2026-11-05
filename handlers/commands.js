const { BUTTONS, mainMenu, decisionButtons } = require('../keyboards');
const { BOT_COMMANDS, HR_CHAT_ID, IMPORT_FILE } = require('../config');
const { startCalendar } = require('./calendar');
const { userStates } = require('../state');
const {
  getUser, listRequests, addManyRequests,
  listRequestsLastHours, listRequestsByDay, listPendingOlderThan,
} = require('../storage');
const { parseNumber, parseJson, isInRange, parseHours, isValidDate } = require('../utils/validators');
const { evaluateReview } = require('../utils/review');
const csv = require('../utils/csv');
const { filterAvailable } = require('../utils/availability');
const {
  SAVE_FAILED_TEXT, formatPeriod, formatHrMessage, formatImportReport, sortErrors, formatPeriodReport,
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

// ---------- ЛАБ. 11: команда /import ----------
async function importRequests(ctx) {
  const user = getUser(ctx.from.id);
  if (!user) {
    await ctx.reply('Спочатку зареєструйся: /register, потім повтори /import.');
    return;
  }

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

  let created;
  try {
    created = addManyRequests(ctx.from.id, checked.good);
  } catch (error) {
    console.error('import (збереження):', error.message);
    await ctx.reply(SAVE_FAILED_TEXT);
    return;
  }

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

// ---------- Лаб. 12: команди про час ----------
// Ідея 1: HR бачить усі заявки, співробітник - тільки свої
function visibleTo(ctx, items) {
  if (ctx.from.id === HR_CHAT_ID) {
    return { items, withName: true };
  }
  return { items: items.filter((r) => r.telegramId === ctx.from.id), withName: false };
}

// Крок 1: /time. Явний timeZone, не getHours()
async function showTime(ctx) {
  const now = new Date();
  const kyiv = now.toLocaleString('uk-UA', { timeZone: 'Europe/Kiev' });
  await ctx.reply(`Зараз у Києві: ${kyiv}\nUTC (так час зберігається у файлі): ${now.toISOString()}`);
}

// Крок 5: /last N
async function showLast(ctx) {
  const parts = ctx.message.text.split(' ');
  const hours = parseHours(parts[1]);
  if (hours === null) {
    await ctx.reply('Формат: /last <години>, наприклад /last 24 (від 0 до 720). Без числа — за останні 24 години.');
    return;
  }
  const { items, withName } = visibleTo(ctx, listRequestsLastHours(hours));
  await ctx.reply(formatPeriodReport(`За останні ${hours} год`, items, withName));
}

// Крок 6: /day ДД.ММ.РРРР
async function showDay(ctx) {
  const parts = ctx.message.text.split(' ');
  const dayText = parts[1];
  if (!dayText || !isValidDate(dayText)) {
    await ctx.reply('Формат: /day ДД.ММ.РРРР, наприклад /day 13.10.2026');
    return;
  }
  const { items, withName } = visibleTo(ctx, listRequestsByDay(dayText));
  await ctx.reply(formatPeriodReport(`За ${dayText}`, items, withName));
}

// Додаткове завдання 4: /today
async function showToday(ctx) {
  const dayText = new Date().toLocaleDateString('uk-UA', { timeZone: 'Europe/Kiev' });
  const { items, withName } = visibleTo(ctx, listRequestsByDay(dayText));
  await ctx.reply(formatPeriodReport(`За сьогодні (${dayText})`, items, withName));
}

// Ідея 2: /pending N. Заявки без рішення понад N годин (за замовчуванням 24)
async function showPending(ctx) {
  const parts = ctx.message.text.split(' ');
  const hours = parseHours(parts[1]);
  if (hours === null) {
    await ctx.reply('Формат: /pending <години>, наприклад /pending 24 (від 0 до 720). Без числа — понад 24 години.');
    return;
  }
  const { items, withName } = visibleTo(ctx, listPendingOlderThan(hours));
  await ctx.reply(formatPeriodReport(`Без рішення понад ${hours} год`, items, withName));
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
  bot.command('time', showTime);
  bot.command('last', showLast);
  bot.command('day', showDay);
  bot.command('today', showToday);
  bot.command('pending', showPending);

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