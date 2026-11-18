const { BUTTONS, mainMenu, decisionButtons, deleteButton, confirmDeleteButtons } = require('../keyboards');
const config = require('../config');
const { BOT_COMMANDS, HR_CHAT_ID, IMPORT_FILE, ROLES, base_currency } = config;
const { startCalendar } = require('./calendar');
const broadcaster = require('../broadcast');
const alerts = require('../alerts');
const { userStates } = require('../state');
const {getUser, getRequest, deleteRequest, listRequests, addManyRequests,listRequestsLastHours, listRequestsByDay, listPendingOlderThan,
addSubscriber, removeSubscriber, isSubscribed, listSubscribers, addReminder, listReminders,
} = require('../storage');
const { parseNumber, parseJson, isInRange, parseHours, parseCount, isValidDate } = require('../utils/validators');
const { evaluateReview } = require('../utils/review');
const csv = require('../utils/csv');
const { filterAvailable } = require('../utils/availability');
const { topValues, requestDays } = require('../utils/stats');
const { yearStat, formatyearStat} = reqire('../utils/monthly');
const chart = require('./utils/chart');
const { rateFor } = require('../utils/minfin');   // Лаб. 16: курс валют
const { calcPay } = require('../utils/pay');      // Лаб. 16: відпускні
const { SAVE_FAILED_TEXT, formatPeriod, formatHrMessage, formatImportReport, sortErrors,formatPeriodReport, formatStatsReport, formatRate, formatPay,} = require('../utils/format');

const MAX_IMPORT = 20; // скільки заявок можна імпортувати за раз
const MAX_SHOWN_REQUESTS = 20;

const STATUS_LABELS = {
  pending: 'Очікуйте на рішення',
  thinking: 'Заявку взято на розгляд',
  approved: 'Заявку погоджено',
  declined: 'Заявку відхилено',
};

const HELP_TEXT =
  'Доступні команди:\n' +
  BOT_COMMANDS.map((c) => `/${c.command}\n${c.description}`).join('\n') +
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

const CANCELLABLE = ['pending', 'thinking']; // скасувати можна, поки немає остаточного рішення

function requestLine(r) {
  return `№${r.id}: ${formatPeriod(r)} (${r.reason}) — ${STATUS_LABELS[r.status]}`;
}

async function showMyRequests(ctx) {
  const mine = listRequests().filter((r) => r.telegramId === ctx.from.id);

  if (mine.length === 0) {
    await ctx.reply('У тебе ще немає заявок. Подай першу через /vacation.');
    return;
  }
  const shown = mine.slice(-MAX_SHOWN_REQUESTS);
  const lines = shown.map(requestLine);
  const head = mine.length > shown.length
    ? `Твої заявки (останні ${shown.length} з ${mine.length}):`
    : 'Твої заявки:';
  await ctx.reply(head + '\n\n' + lines.join('\n'));

  // Delete: під кожною ще не розглянутою заявкою кнопка «Скасувати заявку» (до 5 останніх)
  const open = shown.filter((r) => CANCELLABLE.includes(r.status)).slice(-5);
  for (const r of open) {
    await ctx.reply(requestLine(r), deleteButton(r.id));
  }
}

async function showHelp(ctx) {
  await ctx.reply(HELP_TEXT);
}

// ---------- Лаб. 11: команда /import ----------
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
    alerts.checkRequest(ctx, request); // Лаб. 15: аномалія (дуже довга відпустка) -> сповіщення підписникам alert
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

// ---------- Delete: співробітник скасовує свою ще не розглянуту заявку ----------
// Перевіряємо щоразу: заявка є, вона ЙОГО, і HR ще не прийняв остаточне рішення.
async function checkOwnOpenRequest(ctx) {
  const id = parseInt(ctx.match[1], 10);
  const req = getRequest(id);
  if (!req || req.telegramId !== ctx.from.id) {
    await ctx.answerCbQuery('Заявку не знайдено');
    return null;
  }
  if (!CANCELLABLE.includes(req.status)) {
    await ctx.answerCbQuery('Заявку вже розглянуто, скасувати не можна', { show_alert: true });
    return null;
  }
  return req;
}

function registerCancel(bot) {
  // 1) «Скасувати заявку» -> запитуємо підтвердження
  bot.action(/^del_(\d+)$/, async (ctx) => {
    const req = await checkOwnOpenRequest(ctx);
    if (!req) return;
    await ctx.answerCbQuery();
    await ctx.editMessageText(
      `Скасувати заявку №${req.id} (${formatPeriod(req)})? Її буде видалено.`,
      confirmDeleteButtons(req.id)
    );
  });

  // 2) «Так, видалити»
  bot.action(/^delyes_(\d+)$/, async (ctx) => {
    const req = await checkOwnOpenRequest(ctx);
    if (!req) return;
    try {
      deleteRequest(req.id);
    } catch (error) {
      console.error('Не вдалося скасувати заявку:', error.message);
      await ctx.answerCbQuery(SAVE_FAILED_TEXT, { show_alert: true });
      return;
    }
    await ctx.answerCbQuery();
    await ctx.editMessageText(`Заявку №${req.id} (${formatPeriod(req)}) скасовано.`);

    // HR отримує повідомлення, щоб не розглядати вже неактуальну заявку
    try {
      await ctx.telegram.sendMessage(
        HR_CHAT_ID,
        `Співробітник ${req.name} скасував заявку №${req.id} (${formatPeriod(req)}).`
      );
    } catch (error) {
      console.error('Не вдалося повідомити HR про скасування:', error.message);
    }
  });

  // 3) «Ні» -> повертаємо звичайний вигляд заявки
  bot.action(/^delno_(\d+)$/, async (ctx) => {
    const req = await checkOwnOpenRequest(ctx);
    if (!req) return;
    await ctx.answerCbQuery();
    await ctx.editMessageText(requestLine(req), deleteButton(req.id));
  });
}

// ---------- Лаб. 12: команди про час ----------
// Ідея 1: HR бачить усі заявки, співробітник - тільки свої
function visibleTo(ctx, items) {
  if (ctx.from.id === HR_CHAT_ID) {
    return { items, withName: true };
  }
  return { items: items.filter((r) => r.telegramId === ctx.from.id), withName: false };
}

// /time. Явний timeZone, не getHours()
async function showTime(ctx) {
  const now = new Date();
  const kyiv = now.toLocaleString('uk-UA', { timeZone: 'Europe/Kiev' });
  await ctx.reply(`Зараз у Києві: ${kyiv}\nUTC (так час зберігається у файлі): ${now.toISOString()}`);
}

// /last N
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

// /day ДД.ММ.РРРР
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

// ---------- Лаб. 13: /report і /top ----------
// Для звітів відхилені заявки не рахуємо. Співробітник бачить лише свої, HR - усі.
function reportBase(ctx) {
  const all = listRequests().filter((r) => r.status !== 'declined');
  return ctx.from.id === HR_CHAT_ID ? all : all.filter((r) => r.telegramId === ctx.from.id);
}

// Слова імені без урахування регістру й порядку: «Діденко Владислав» = «владислав діденко»
function nameKey(text) {
  return text.toLowerCase().split(/\s+/).filter(Boolean).sort().join(' ');
}

// /report                   - усі (HR) або свої (співробітник)
// /report DevOps            - тільки за роллю (HR)
// /report Діденко Владислав - тільки за повним ПІБ (HR)
async function showReport(ctx) {
  const filter = ctx.message.text.split(' ').slice(1).join(' ').trim();
  const isHr = ctx.from.id === HR_CHAT_ID;
  let items = reportBase(ctx);
  let title = isHr ? 'Звіт по всіх заявках (без відхилених)' : 'Звіт по твоїх заявках (без відхилених)';

  if (filter !== '') {
    if (!isHr) {
      await ctx.reply('Фільтри за роллю і ПІБ доступні тільки HR-менеджеру.');
      return;
    }
    const role = ROLES.find((r) => r.toLowerCase() === filter.toLowerCase());
    if (role) {
      items = items.filter((r) => r.role === role);
      title = `Звіт за роллю «${role}» (без відхилених)`;
    } else if (filter.split(/\s+/).length >= 2) {
      items = items.filter((r) => nameKey(r.name) === nameKey(filter));
      title = `Звіт за співробітником «${filter}» (без відхилених)`;
    } else {
      await ctx.reply(`Вкажи роль (${ROLES.join(', ')}) або повне ПІБ: /report Діденко Владислав`);
      return;
    }
  }
  await ctx.reply(formatStatsReport(title, items));
}

// /top [N]: N найдовших відпусток (без відхилених)
async function showTop(ctx) {
  const count = parseCount(ctx.message.text.split(' ')[1]);
  if (count === null) {
    await ctx.reply('Формат: /top <N>, наприклад /top 3 (ціле від 1 до 10). Без числа - 3.');
    return;
  }
  const items = topValues(reportBase(ctx), count);
  if (items.length === 0) {
    await ctx.reply('Заявок немає.');
    return;
  }
  const withName = ctx.from.id === HR_CHAT_ID;
  const lines = items.map((r, i) => {
    const who = withName ? `${r.name}, ` : '';
    return `${i + 1}. ${who}${formatPeriod(r)}, ${requestDays(r)} дн (${r.reason})`;
  });
  await ctx.reply(`Найдовші відпустки (топ ${items.length}):\n` + lines.join('\n'));
}

// «Датчик» нашої сутності - роль. Без ролі беремо роль найновішої заявки.
// Заявки впорядковуємо від старих до нових.
function pointsFor(ctx, hours, role) {
  const records = visibleTo(ctx, listRequestsLastHours(hours)).items
    .filter((r) => r.status !== 'declined')
    .sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
  if (role === '' && records.length > 0) {
    role = records[records.length - 1].role;
  }
  const points = [];
  for (const r of records) {
    if (r.role.toLowerCase() === role.toLowerCase()) {
      points.push({ time: new Date(r.createdAt).getTime(), value: requestDays(r) });
    }
  }
  return { role, points };
}

// /trend <години> <роль>: текстова діаграма тривалості відпусток
async function showTrend(ctx) {
  const parts = ctx.message.text.split(' ');
  const hours = parseHours(parts[1]);
  if (hours === null) {
    await ctx.reply('Формат: /trend <години> <роль>, наприклад /trend 720 DevOps (від 0 до 720 годин).');
    return;
  }
  const found = pointsFor(ctx, hours, parts.slice(2).join(' ').trim());
  if (found.points.length < 2) {
    await ctx.reply('Для діаграми потрібно щонайменше 2 заявки цієї ролі за цей період.');
    return;
  }
  const groups = chart.downsample(found.points, 30);
  const values = groups.map((p) => p.value);
  const all = found.points.map((p) => p.value);
  await ctx.reply(`${found.role} (за ${hours} год, заявок: ${found.points.length})\n`
    + chart.sparkline(values) + '\n'
    + `мін ${Math.min(...all).toFixed(1)} · макс ${Math.max(...all).toFixed(1)} дн.`);
}

// /chart <години> <роль>: графік-картинка
async function showChart(ctx) {
  const parts = ctx.message.text.split(' ');
  const hours = parseHours(parts[1]);
  if (hours === null) {
    await ctx.reply('Формат: /chart <години> <роль>, наприклад /chart 720 DevOps (від 0 до 720 годин).');
    return;
  }
  const found = pointsFor(ctx, hours, parts.slice(2).join(' ').trim());
  if (found.points.length < 2) {
    await ctx.reply('Для графіка потрібно щонайменше 2 заявки цієї ролі за цей період.');
    return;
  }
  const points = chart.downsample(found.points, 300);
  const image = chart.chartToPng(points, { min: config.ALERT_MIN, max: config.ALERT_MAX });
  try {
    await ctx.replyWithPhoto({ source: image }, {
      caption: `${found.role} · за ${hours} год · заявок: ${found.points.length}`
        + '\nПо вертикалі - тривалість відпустки (дні), по горизонталі - час подання заявки.'
        + '\nЗелений маркер - мінімум, червоний - максимум; помаранчевий пунктир - межі норми.',
    });
  } catch (error) {
    console.error('chart:', error.message);
    await ctx.reply('Не вдалося надіслати графік. Спробуй пізніше.');
  }
}

///stat - показники взяття відпусток по місяцях
// Співробітник бачить свої заявки, HR - усі
async function showStat(ctx) {
  const arg = ctx.message.text.split(' ')[1];
  const year = arg === undefined ? new Date().getFullYear() : Number(arg);
  if (!Number.isInteger(year) || year < 2000 || year > 2100) {
    await ctx.reply('Формат: /stat <рік>, наприклад /stat 2026. Без числа - поточний рік.');
    return;
  }
  const all = listRequests();
  const items = ctx.from.id === HR_CHAT_ID ? all : all.filter((r) => r.telegramId === ctx.from.id);
  await ctx.reply(formatYearStat(yearStat(items, year)), { parse_mode: 'HTML' });
}

//курс валют і відпускні
async function showRate(ctx) {
  const arg = ctx.message.text.split(' ')[1];
  const code = arg === undefined ? base_currency : arg;
  if (!/^[A-Za-z]{3}$/.test(code)) {
    await ctx.reply('Формат: /rate <код валюти з 3 літер>, наприклад /rate USD або /rate EUR');
    return;
  }

  let rate;
  try {
    rate = await rateFor(code);
  } catch (error) {
    console.error('rate:', error.message);
    await ctx.reply('Не вдалося отримати курс Minfin. Спробуй пізніше.');
    return;
  }
  if (rate === null) {
    await ctx.reply('Minfin не знає валюти «' + code.toUpperCase() + '».');
    return;
  }
  await ctx.reply(formatRate(rate));
}

// /pay <номер заявки>: орієнтовні відпускні. Співробітник бачить свої заявки, HR - будь-які
async function showPay(ctx) {
  const id = Number(ctx.message.text.split(' ')[1]);
  if (!Number.isInteger(id) || id < 1) {
    await ctx.reply('Формат: /pay <номер заявки>, наприклад /pay 17');
    return;
  }

  const request = getRequest(id);
  if (!request || (request.telegramId !== ctx.from.id && ctx.from.id !== HR_CHAT_ID)) {
    await ctx.reply('Заявку №' + id + ' не знайдено.');
    return;
  }

  const pay = calcPay(request);
  if (pay === null) {
    await ctx.reply('Для ролі «' + request.role + '» не задано зарплату (salary_usd у config.js).');
    return;
  }

  // Мережа потрібна лише для гривень: без неї суму в доларах усе одно покажемо
  let rate = null;
  try {
    rate = await rateFor('USD');
  } catch (error) {
    console.error('pay (курс):', error.message);
  }
  await ctx.reply(formatPay(request, pay, rate));
}

// ---------- Лаб. 15: /daily, /remind, /reminders ----------
const MAX_REMIND_MINUTES = 7 * 24 * 60; // не далі ніж на тиждень
const MAX_REMIND_TEXT = 200;

// /daily - увімкнути чи вимкнути щоденний звіт о 08:00 (або /daily on, /daily off)
async function showDaily(ctx) {
  const arg = (ctx.message.text.split(' ')[1] || '').toLowerCase();
  const subscribed = isSubscribed('report', ctx.from.id);
  const wantOn = arg === 'on' ? true : arg === 'off' ? false : !subscribed;
  try {
    if (wantOn) {
      addSubscriber('report', ctx.from.id);
    } else {
      removeSubscriber('report', ctx.from.id);
    }
  } catch (error) {
    console.error('daily:', error.message);
    await ctx.reply(SAVE_FAILED_TEXT);
    return;
  }
  await ctx.reply(wantOn
    ? 'Щоденний звіт увімкнено: щодня о 08:00 за Києвом.'
    : 'Щоденний звіт вимкнено.');
}

// /remind <хвилини> <текст>
async function showRemind(ctx) {
  const parts = ctx.message.text.split(' ');
  const minutes = Number(parts[1]);
  const text = parts.slice(2).join(' ').trim();

  if (!Number.isInteger(minutes) || minutes < 1 || minutes > MAX_REMIND_MINUTES
      || text === '' || text.length > MAX_REMIND_TEXT) {
    await ctx.reply(
      'Формат: /remind <хвилини> <текст>, наприклад /remind 30 подзвонити HR.\n' +
      `Хвилини: ціле від 1 до ${MAX_REMIND_MINUTES}, текст до ${MAX_REMIND_TEXT} символів.`
    );
    return;
  }

  const dueAt = new Date(Date.now() + minutes * 60 * 1000);
  let reminder;
  try {
    reminder = addReminder(ctx.from.id, ctx.chat.id, text, dueAt.toISOString());
  } catch (error) {
    console.error('remind:', error.message);
    await ctx.reply(SAVE_FAILED_TEXT);
    return;
  }
  const when = dueAt.toLocaleString('uk-UA', { timeZone: 'Europe/Kiev' });
  await ctx.reply(`Нагадування №${reminder.id} створено. Нагадаю о ${when}: ${text}`);
}

// /reminders - мої активні нагадування
async function showReminders(ctx) {
  const mine = listReminders(ctx.from.id);
  if (mine.length === 0) {
    await ctx.reply('Активних нагадувань немає. Створи: /remind 30 текст');
    return;
  }
  const lines = mine.map((r) => {
    const when = new Date(r.dueAt).toLocaleString('uk-UA', { timeZone: 'Europe/Kiev' });
    return `№${r.id}: ${when} — ${r.text}`;
  });
  await ctx.reply('Твої нагадування:\n' + lines.join('\n'));
}

// ---------- Лаб. 15: id, підписки, /broadcast ----------
// Тема з тексту команди: друге слово, без пробілів і з малих літер.
// Увага: toLowerCase() викликається З ДУЖКАМИ, інакше це функція, а не текст.
function readTopic(ctx) {
  return (ctx.message.text.split(' ')[1] || '').trim().toLowerCase();
}

// Тему перевіряємо циклом по словнику, а не через === undefined
function isTopic(name) {
  for (const topic in config.TOPICS) {
    if (topic === name) {
      return true;
    }
  }
  return false;
}

function topicsText() {
  let text = '';
  for (const topic in config.TOPICS) {
    text = text + '\n' + topic + ' — ' + config.TOPICS[topic];
  }
  return text;
}

async function showId(ctx) {
  await ctx.reply('Твій Telegram ID: ' + ctx.from.id);
}

async function showSubscribe(ctx) {
  const topic = readTopic(ctx);
  if (!isTopic(topic)) {
    await ctx.reply('Формат: /subscribe <тема>. Теми:' + topicsText());
    return;
  }
  try {
    addSubscriber(topic, ctx.from.id);
    await ctx.reply('Підписано: ' + config.TOPICS[topic] + '.');
  } catch (error) {
    console.error('subscribe:', error.message);
    await ctx.reply(SAVE_FAILED_TEXT);
  }
}

async function showUnsubscribe(ctx) {
  const topic = readTopic(ctx);
  if (!isTopic(topic)) {
    await ctx.reply('Формат: /unsubscribe <тема>. Теми:' + topicsText());
    return;
  }
  try {
    removeSubscriber(topic, ctx.from.id);
    await ctx.reply('Відписано: ' + config.TOPICS[topic] + '.');
  } catch (error) {
    console.error('unsubscribe:', error.message);
    await ctx.reply(SAVE_FAILED_TEXT);
  }
}

async function showSubscriptions(ctx) {
  let text = 'Твої підписки:';
  for (const topic in config.TOPICS) {
    const mark = isSubscribed(topic, ctx.from.id) ? '✔' : '✖';
    text = text + '\n' + mark + ' ' + topic + ' — ' + config.TOPICS[topic];
  }
  await ctx.reply(text);
}

// /broadcast <текст>: лише адміністратор, розсилка підписникам теми news
function registerBroadcast(bot) {
  bot.command('broadcast', async (ctx) => {
    if (ctx.from.id !== config.ADMIN_ID) {
      await ctx.reply('Ця команда лише для адміністратора.');
      return;
    }

    const text = ctx.message.text.split(' ').slice(1).join(' ').trim();
    if (text === '' || text.length > 1000) {
      await ctx.reply('Формат: /broadcast <текст> (до 1000 символів).');
      return;
    }

    const total = listSubscribers('news').length;
    await ctx.reply('Розсилку запущено. Підписників теми news: ' + total);

    const result = await broadcaster.broadcast(bot, 'news', '📢 ' + text); // чекаємо завершення
    await ctx.reply('Розсилку завершено. Доставлено: ' + result.delivered + ', помилок: ' + result.failed);
  });
}

module.exports = (bot) => {
  registerCancel(bot);
  registerBroadcast(bot);

  bot.start(async (ctx) => {
    await ctx.reply('Вітаю! Це бот обліку IT-компанії. Обери дію:', mainMenu);
  });

  bot.command('help', showHelp);
  bot.command('stat', showStat);
  bot.command('trend', showTrend);
  bot.command('chart', showChart);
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
  bot.command('report', showReport);
  bot.command('top', showTop);
  bot.command('rate', showRate);   // Лаб. 16
  bot.command('pay', showPay);     // Лаб. 16
  bot.command('daily', showDaily);
  bot.command('remind', showRemind);
  bot.command('reminders', showReminders);
  bot.command('id', showId);
  bot.command('subscribe', showSubscribe);
  bot.command('unsubscribe', showUnsubscribe);
  bot.command('subscriptions', showSubscriptions);
  bot.command(['register', 'update_profile'], async (ctx) => {
    userStates.set(ctx.from.id, {
      step: 'ask_first_name',
      profileOnly: true,
      employeeChatId: ctx.chat.id,
    });
    await ctx.reply("Реєстрація / оновлення даних. Введи своє ім'я:");
  });
  bot.command('live', (ctx) => {
    let latest = storage.latestBySensor();
    let text = '';
    let shown = 0;
    for (let name in latest) {
      if (shown >= 10) {
        break;
      }
      let record = latest[name];
      text = text + '\n' + name + ': ' + record.value + ' дн. (' + format.formatAgo(record.createdAt) + ')';
      shown = shown + 1;
    }
    if (text === '') {
      ctx.reply('Показань ще немає. Запусти симулятор: node simulator.js 2');
      return;
    }
    ctx.reply('Останні показання:' + text);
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