const { Markup } = require('telegraf');
const { MONTHS_AHEAD } = require('../config');
const { userStates } = require('../state');       // ЗМІНЕНО: без profiles
const { getUser } = require('../storage');         // ЗМІНЕНО: профіль тепер зі сховища
const { dayStatus, reachableDays } = require('../utils/availability');
const {
  MONTH_NAMES, MONTH_SHORT, pad, toDisplay, daysInMonth, monthWindow,
} = require('../utils/dates');

const WEEKDAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Нд'];
const LEGEND = 'Позначки: "×" - зайнято, "-" - вже минуло.';

const blank = () => Markup.button.callback(' ', 'noop');

function chunk(items, size) {
  const rows = [];
  for (let i = 0; i < items.length; i += size) rows.push(items.slice(i, i + size));
  return rows;
}

function monthHasFreeDay(year, month, isFree) {
  for (let d = 1; d <= daysInMonth(year, month); d++) {
    if (isFree(`${year}-${pad(month)}-${pad(d)}`)) return true;
  }
  return false;
}

// Картки-місяці, по 3 в ряд
function monthsKeyboard(months, prefix, isFree) {
  const currentYear = new Date().getFullYear();
  const buttons = months.map(({ year, month }) => {
    const label = MONTH_SHORT[month - 1] + (year === currentYear ? '' : ` ${year}`);
    return monthHasFreeDay(year, month, isFree)
      ? Markup.button.callback(label, `${prefix}:${year}-${pad(month)}`)
      : Markup.button.callback(`× ${label}`, 'busy');
  });
  return Markup.inlineKeyboard(chunk(buttons, 3));
}

// Сітка днів місяця, вільні дні клікабельні
function daysKeyboard(year, month, prefix, isFree, isPast, startISO, backData) {
  const rows = [WEEKDAYS.map((d) => Markup.button.callback(d, 'noop'))];
  const offset = (new Date(year, month - 1, 1).getDay() + 6) % 7;
  let row = Array.from({ length: offset }, blank);

  for (let d = 1; d <= daysInMonth(year, month); d++) {
    const iso = `${year}-${pad(month)}-${pad(d)}`;
    if (isFree(iso)) {
      row.push(Markup.button.callback(iso === startISO ? `[${d}]` : String(d), `${prefix}:${iso}`));
    } else if (isPast(iso)) {
      row.push(Markup.button.callback('-', 'noop'));
    } else {
      row.push(Markup.button.callback('×', 'busy'));
    }
    if (row.length === 7) {
      rows.push(row);
      row = [];
    }
  }
  if (row.length) {
    while (row.length < 7) row.push(blank());
    rows.push(row);
  }
  rows.push([Markup.button.callback('Назад до місяців', backData)]);
  return Markup.inlineKeyboard(rows);
}

// Кроки діалогу календаря
function horizonISO() {
  const months = monthWindow(MONTHS_AHEAD);
  const last = months[months.length - 1];
  return `${last.year}-${pad(last.month)}-${pad(daysInMonth(last.year, last.month))}`;
}

function startMonthsView(chatId, role) {
  const isFree = (iso) => dayStatus(iso, chatId, role) === 'free';
  return {
    text: 'Крок 1 з 2. Обери місяць початку відпустки:',
    keyboard: monthsKeyboard(monthWindow(MONTHS_AHEAD), 'sm', isFree),
  };
}

function startDaysView(year, month, chatId, role) {
  const isFree = (iso) => dayStatus(iso, chatId, role) === 'free';
  const isPast = (iso) => dayStatus(iso, chatId, role) === 'past';
  return {
    text: `${MONTH_NAMES[month - 1]} ${year}. Обери день початку.\n${LEGEND}`,
    keyboard: daysKeyboard(year, month, 'sd', isFree, isPast, null, 'bk:s'),
  };
}

function endMonthsView(startISO, reachable) {
  const [sy, sm] = startISO.split('-').map(Number);
  const months = monthWindow(MONTHS_AHEAD).filter(
    ({ year, month }) => year * 12 + month >= sy * 12 + sm
  );
  return {
    text: `Крок 2 з 2. Початок: ${toDisplay(startISO)}.\nОбери місяць закінчення відпустки:`,
    keyboard: monthsKeyboard(months, 'em', (iso) => reachable.has(iso)),
  };
}

function endDaysView(year, month, startISO, reachable) {
  const isFree = (iso) => reachable.has(iso);
  const isPast = (iso) => iso < startISO;
  return {
    text: `Початок: ${toDisplay(startISO)}. ${MONTH_NAMES[month - 1]} ${year}: обери день закінчення.\n${LEGEND}`,
    keyboard: daysKeyboard(year, month, 'ed', isFree, isPast, startISO, 'bk:e'),
  };
}

// Оновити повідомлення з календарем (try/catch: Telegram кидає помилку, якщо текст не змінився)
async function render(ctx, view) {
  try {
    await ctx.editMessageText(view.text, view.keyboard);
  } catch (error) {
    console.error('Не вдалося оновити календар:', error.message);
  }
}

// Календар працює тільки під час діалогу з кроком pick_*; кнопки зі старих повідомлень відхиляємо
async function getSession(ctx) {
  const state = userStates.get(ctx.from.id);
  const profile = getUser(ctx.from.id); // ЗМІНЕНО: з файлу даних, має поле role
  if (!state || !profile || !String(state.step).startsWith('pick_')) {
    await ctx.answerCbQuery('Сесія застаріла. Почни заново через «Подати заявку»', { show_alert: true });
    return null;
  }
  return { state, profile };
}

// Точка входу в календар: її викликають /calendar, /vacation, кнопка «Подати заявку»
// і крок збереження профілю в dialog.js
async function startCalendar(ctx, profile) {
  userStates.set(ctx.from.id, { step: 'pick_start', employeeChatId: ctx.chat.id });
  const view = startMonthsView(ctx.chat.id, profile.role);
  await ctx.reply(view.text, view.keyboard);
}

function registerCalendar(bot) {
  bot.command('calendar', async (ctx) => {
    const profile = getUser(ctx.from.id); // ЗМІНЕНО
    if (!profile) {
      await ctx.reply('Спочатку зареєструйся: /register, потім повтори /calendar.'); // ЗМІНЕНО
      return;
    }
    await startCalendar(ctx, profile);
  });

  bot.action('noop', (ctx) => ctx.answerCbQuery());
  bot.action('busy', (ctx) =>
    ctx.answerCbQuery('Недоступно: день зайнятий або вже минув', { show_alert: true })
  );

  // Обрано місяць початку -> дні місяця
  bot.action(/^sm:(\d{4})-(\d{2})$/, async (ctx) => {
    const session = await getSession(ctx);
    if (!session) return;
    const { state, profile } = session;
    state.step = 'pick_start';
    await ctx.answerCbQuery();
    await render(
      ctx,
      startDaysView(Number(ctx.match[1]), Number(ctx.match[2]), state.employeeChatId, profile.role)
    );
  });

  // Обрано день початку -> місяці закінчення
  bot.action(/^sd:(\d{4}-\d{2}-\d{2})$/, async (ctx) => {
    const session = await getSession(ctx);
    if (!session) return;
    const { state, profile } = session;
    const iso = ctx.match[1];
    if (dayStatus(iso, state.employeeChatId, profile.role) !== 'free') {
      await ctx.answerCbQuery('Цей день уже недоступний', { show_alert: true });
      return;
    }
    state.startISO = iso;
    state.step = 'pick_end';
    const reachable = reachableDays(iso, state.employeeChatId, profile.role, horizonISO());
    await ctx.answerCbQuery();
    await render(ctx, endMonthsView(iso, reachable));
  });

  // Обрано місяць закінчення -> дні місяця
  bot.action(/^em:(\d{4})-(\d{2})$/, async (ctx) => {
    const session = await getSession(ctx);
    if (!session) return;
    const { state, profile } = session;
    if (!state.startISO) {
      await ctx.answerCbQuery('Спочатку обери день початку', { show_alert: true });
      return;
    }
    const reachable = reachableDays(state.startISO, state.employeeChatId, profile.role, horizonISO());
    await ctx.answerCbQuery();
    await render(
      ctx,
      endDaysView(Number(ctx.match[1]), Number(ctx.match[2]), state.startISO, reachable)
    );
  });

  // Обрано день закінчення -> далі (причина, підтвердження) у handlers/dialog.js
  bot.action(/^ed:(\d{4}-\d{2}-\d{2})$/, async (ctx) => {
    const session = await getSession(ctx);
    if (!session) return;
    const { state, profile } = session;
    const iso = ctx.match[1];
    const reachable = state.startISO
      ? reachableDays(state.startISO, state.employeeChatId, profile.role, horizonISO())
      : new Set();
    if (!reachable.has(iso)) {
      await ctx.answerCbQuery('Цей день недоступний', { show_alert: true });
      return;
    }
    state.endISO = iso;
    state.start = toDisplay(state.startISO);
    state.end = toDisplay(iso);
    state.step = 'ask_reason';
    await ctx.answerCbQuery();
    await render(ctx, { text: `Відпустка: ${state.start} — ${state.end}` });
    await ctx.reply('Вкажи причину відпустки:');
  });

  // Назад до місяців початку
  bot.action('bk:s', async (ctx) => {
    const session = await getSession(ctx);
    if (!session) return;
    const { state, profile } = session;
    state.step = 'pick_start';
    state.startISO = null;
    await ctx.answerCbQuery();
    await render(ctx, startMonthsView(state.employeeChatId, profile.role));
  });

  // Назад до місяців закінчення
  bot.action('bk:e', async (ctx) => {
    const session = await getSession(ctx);
    if (!session) return;
    const { state, profile } = session;
    if (!state.startISO) {
      await ctx.answerCbQuery('Спочатку обери день початку', { show_alert: true });
      return;
    }
    const reachable = reachableDays(state.startISO, state.employeeChatId, profile.role, horizonISO());
    await ctx.answerCbQuery();
    await render(ctx, endMonthsView(state.startISO, reachable));
  });
}

module.exports = registerCalendar;
module.exports.startCalendar = startCalendar;