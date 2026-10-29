const { BUTTONS, mainMenu, deleteButton, confirmDeleteButtons } = require('../keyboards');
const { BOT_COMMANDS, HR_CHAT_ID } = require('../config');
const { startCalendar } = require('./calendar');
const { userStates, vacationRequests } = require('../state');
const { getUser } = require('../storage');
const { parseNumber, parseJson, isInRange } = require('../utils/validators');
const { evaluateReview } = require('../utils/review');

const STATUS_LABELS = {
  pending: 'Очікуйте на рішення',
  thinking: 'На розгляді',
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
  const profile = getUser(ctx.from.id); // { telegramId, name, role, createdAt } або null

  // Якщо профілю ще немає, спершу збираємо дані (кроки в handlers/dialog.js).
  // Після вибору ролі діалог сам відкриє календар.
  if (!profile) {
    userStates.set(ctx.from.id, { step: 'ask_first_name', employeeChatId: ctx.chat.id });
    await ctx.reply("Перед подачею заявки потрібно представитись.\nВведи своє ім'я:");
    return;
  }

  await ctx.reply(`${profile.name} (${profile.role}).`);
  await startCalendar(ctx, profile);
}

// Read: кожна заявка окремим повідомленням з кнопкою «Скасувати заявку»
async function showMyRequests(ctx) {
  const mine = [...vacationRequests.entries()]
    .filter(([, r]) => r.employeeChatId === ctx.chat.id);

  if (mine.length === 0) {
    await ctx.reply('У тебе ще немає заявок. Подай першу через /vacation.');
    return;
  }
  for (const [id, r] of mine) {
    await ctx.reply(requestText(id, r), deleteButton(id));
  }
}

function requestText(id, r) {
  const status = STATUS_LABELS[r.status] || r.status;
  return `№${id}: ${r.start} — ${r.end}\nПричина: ${r.reason}\nСтатус: ${status}`;
}

// Заявку можна видаляти лише власнику
function findOwnRequest(ctx) {
  const id = Number(ctx.match[1]);
  const req = vacationRequests.get(id);
  if (!req || req.employeeChatId !== ctx.chat.id) return null;
  return { id, req };
}

// Delete: повідомляє HR, що заявку скасовано
async function notifyHr(bot, id, req) {
  const text = `Заявку №${id} скасовано співробітником ${req.fullName}\n${req.start} — ${req.end}`;
  try {
    if (req.hrMessageId) {
      await bot.telegram.editMessageText(HR_CHAT_ID, req.hrMessageId, undefined, text);
    } else {
      await bot.telegram.sendMessage(HR_CHAT_ID, text);
    }
  } catch (error) {
    console.error('Не вдалося повідомити HR про скасування:', error.message);
  }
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

  // Delete: крок 1, просимо підтвердження
  bot.action(/^del_(\d+)$/, async (ctx) => {
    const found = findOwnRequest(ctx);
    if (!found) {
      await ctx.answerCbQuery('Заявку не знайдено', { show_alert: true });
      return;
    }
    await ctx.answerCbQuery();
    await ctx.editMessageText(
      `Видалити заявку №${found.id} (${found.req.start} — ${found.req.end})?`,
      confirmDeleteButtons(found.id)
    );
  });

  // Delete: крок 2, підтверджено
  bot.action(/^delyes_(\d+)$/, async (ctx) => {
    const found = findOwnRequest(ctx);
    if (!found) {
      await ctx.answerCbQuery('Заявку не знайдено', { show_alert: true });
      return;
    }
    vacationRequests.delete(found.id);
    await ctx.answerCbQuery('Заявку видалено');
    await ctx.editMessageText(`Заявку №${found.id} видалено.`);
    await notifyHr(bot, found.id, found.req);
  });

  // Delete: скасовано, повертаємо заявку
  bot.action(/^delno_(\d+)$/, async (ctx) => {
    const found = findOwnRequest(ctx);
    if (!found) {
      await ctx.answerCbQuery('Заявку не знайдено', { show_alert: true });
      return;
    }
    await ctx.answerCbQuery();
    await ctx.editMessageText(requestText(found.id, found.req), deleteButton(found.id));
  });

  // Зміна даних про себе
  bot.command('update_profile', async (ctx) => {
    userStates.set(ctx.from.id, {
      step: 'ask_first_name',
      profileOnly: true, // після ролі діалог завершується
      employeeChatId: ctx.chat.id,
    });
    await ctx.reply("Оновлення даних. Введи своє ім'я:");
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