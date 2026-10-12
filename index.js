const { Telegraf, Markup} = require('telegraf');
const bot = new Telegraf('8745533068:AAEk-CGTGVBt9fYmRXDeBYhYeFpAlcoioA8');

const userStates = new Map(); // стан діалогу для кожного користувача: userID -> {step: ...., дані}
const vacationRequests = new Map(); //id запиту на відпустку  ->  дані запиту
let requestCounter = 1;

const STATUS_LABELS = {
    peding: 'Очікуйте на рішення',
    approved: 'Заявку погодженно',
    declined: 'Заявку відхилено',
};

 //вираз для перевірки формату дати (YYYY-MM-DD)
const date_regex = /^\d{4}-\d{2}-\d{2}$/;

//Кнопкове меню.
const mainMenu = Markup.keyboard([
    ['Подати заявку', 'Мої заявки'],
    ['❓ Допомога'],
]).resize();

// Спільні функції (для команд і кнопок)
function startVacation(ctx) {
    userStates.set(ctx.from.id, { step: 'ask_start', employeeChatId: ctx.chat.id });
    ctx.reply('З якої дати відпустка? (формат ДД.ММ.РРРР, напр. 20.10.2026)');
}

function showMyRequests(ctx) {
    const mine = [...vacationRequests.entries()]
        .filter(([, r]) => r.employeeChatId === ctx.chat.id);

    if (mine.length === 0) {
        ctx.reply('У тебе ще немає заявок. Подай першу через /vacation.');
        return;
    }
    const lines = mine.map(([id, r]) =>
        `№${id}: ${r.start} — ${r.end} (${r.reason}) — ${STATUS_LABELS[r.status]}`
    );
    ctx.reply('Твої заявки:\n\n' + lines.join('\n'));
}

bot.hears('❓ Допомога', (ctx) => {
    ctx.reply(
        'Доступні команди:\n' +
        '/vacation - подати заявку на відпустку\n' +
        '/my_requests - статус моїх заявок\n' +
        '/cancel - скасувати поточний діалог\n' +
        '/my_id - показати мій chat id\n' +
        '/help -  підказка'
    );
});

// /start + меню
bot.start((ctx) => {
    ctx.reply('Вітаю! Це бот обліку відпусток IT-компанії. Обери дію:', mainMenu);
});

//Команди
bot.command('help', showHelp);
bot.command('vacation', startVacation);
bot.command('my_requests', showMyRequests);

// Вихід з діалогу у будь-який момент
bot.command('cancel', (ctx) => {
    userStates.delete(ctx.from.id);
    ctx.reply('Діалог скасовано.');
});

// Допоміжна: дізнатись свій chat id
bot.command('my_id', (ctx) => {
    ctx.reply(`Твій chat id: ${ctx.chat.id}`);
});

// 3. Кнопки меню дублюють команди
bot.hears(' Подати заявку', startVacation);
bot.hears(' Мої заявки', showMyRequests);
bot.hears(' Допомога', showHelp);

// 4. Кнопки HR: погодити / відхилити 
function handleDecision(ctx, newStatus, icon, word) {

    // Рішення може приймати тільки користувач з правами HR-а
    if (ctx.from.id !== HR_CHAT_ID) {
        ctx.answerCbQuery('Ця дія доступна тільки HR-менеджеру');
        return;
    }
    const id = parseInt(ctx.match[1], 10);
    const req = vacationRequests.get(id);
    if (!req) {
        ctx.answerCbQuery('Заявку не знайдено');
        return;
    }
    req.status = newStatus;
    ctx.answerCbQuery();
    ctx.editMessageText(`${icon} ${word}: №${id}, ${req.start} — ${req.end}`);
    bot.telegram.sendMessage(
        req.employeeChatId,
        `Твою заявку №${id} на відпустку (${req.start} — ${req.end}) ${word.toLowerCase()}.`
    );
}

bot.action(/^approve_(\d+)$/, (ctx) => handleDecision(ctx, 'approved', 'Погоджено'));
bot.action(/^decline_(\d+)$/, (ctx) => handleDecision(ctx, 'declined', 'Відхилено'));
// Комплексна команда атестації співробітника (для HRM-системи)

bot.command('review', (ctx) => {
  const parts = ctx.message.text.split(' ');
  const kpi = parseFloat(parts[1]);       // 1. Приймає число KPI у відсотках
  const experience = parseFloat(parts[2]); // Додатковий показник стаж у місяцях

  // 4. Обробка помилок вводу
  if (isNaN(kpi) || isNaN(experience)) {
    ctx.reply('Помилка вводу! Введіть команду у форматі:\n/review <kpi_%> <стаж місяців>\n Приклад: /review 85 12');
    return;
  }

  // 3. Комбінована умова
  if ((kpi >= 90) && (experience >= 12)) {
    ctx.reply('Високий результат і стаж: кандидат повністю готовий до підвищення (Senior-рівень)!');
  } else if ((kpi >= 90) || (experience >= 12)) {
    ctx.reply(' Добре: є або високий KPI, або достатній стаж. Потребує доопрацювання інших критеріїв.');
  } 
  // 2. if / else if
  else if (kpi >= 70) {
    ctx.reply(' Стабільна робота, показник у межах норми компанії.');
  } else if (kpi >= 40) {
    ctx.reply(' Показник нижче норми, потрібен додатковий моніторинг.');
  } else {
    ctx.reply(' Критично низький показник! Терміновий розбір ситуації з HR-менеджером.');
  }
});

//  5. Загальний текстовий обробник: кроки діалогу
bot.on('text', (ctx) => {
    const state = userStates.get(ctx.from.id);

    if (!state) {
        ctx.reply('Не розпізнав команду, напиши /help');
        return;
    }

    //  дата початку
    if (state.step === 'ask_start') {
        if (!DATE_REGEX.test(ctx.message.text)) {
            ctx.reply('Невірний формат. Напиши дату як ДД.ММ.РРРР, напр. 20.10.2026');
            return;
        }
        state.start = ctx.message.text;
        state.step = 'ask_end';
        ctx.reply('По яку дату?');
        return;
    }

    //  дата кінця
    if (state.step === 'ask_end') {
        if (!DATE_REGEX.test(ctx.message.text)) {
            ctx.reply('Невірний формат. Напиши дату як ДД.ММ.РРРР, напр. 27.10.2026');
            return;
        }
        state.end = ctx.message.text;
        state.step = 'ask_reason';
        ctx.reply('Вкажи причину відпустки:');
        return;
    }

    // причина чому береться відпустка чи відгул
    if (state.step === 'ask_reason') {
        state.reason = ctx.message.text;
        state.step = 'confirm';
        ctx.reply(
            `Перевір заявку:\n${state.start} — ${state.end}\nПричина: ${state.reason}\n\nВсе вірно? (так/ні)`
        );
        return;
    }

    // Відповідь і відправка HR
    if (state.step === 'confirm') {
        const answer = ctx.message.text.toLowerCase().trim();

        if (answer === 'так') {
            const id = requestCounter++;
            vacationRequests.set(id, {
                employeeChatId: state.employeeChatId,
                start: state.start,
                end: state.end,
                reason: state.reason,
                status: 'pending',
            });

            bot.telegram.sendMessage(
                HR_CHAT_ID,
                `Нова заявка №${id} на відпустку:\n${state.start} — ${state.end}\nПричина: ${state.reason}`,
                Markup.inlineKeyboard([
                    Markup.button.callback(' Погодити', `approve_${id}`),
                    Markup.button.callback(' Відхилити', `decline_${id}`),
                ])
            ).then(() => {
                ctx.reply(`Заявку №${id} відправлено HR-менеджеру. Очікуй на рішення.`);
            }).catch(() => {
                vacationRequests.delete(id);
                ctx.reply('Не вдалося відправити HR. Перевір HR_CHAT_ID і що HR натискав /start у боті.');
            });
        } else if (answer === 'ні') {
            ctx.reply('Заявку скасовано.');
        } else {
            ctx.reply('Напиши «так» або «ні».');
            return; 
        }

        userStates.delete(ctx.from.id);
        return;
    }
});

bot.launch();
console.log('Бот запущено');