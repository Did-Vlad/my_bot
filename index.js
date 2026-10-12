const { Telegraf, Markup } = require('telegraf');
const bot = new Telegraf('ТВІЙ_ТОКЕН');

const HR_CHAT_ID = 0; // сюди chat id другого акаунту (дізнаєшся через /my_id)

const userStates = new Map(); // стан діалогу: userID -> {step: ..., дані}
const vacationRequests = new Map(); // id заявки -> дані заявки
let requestCounter = 1;

const STATUS_LABELS = {
    pending: 'Очікуйте на рішення',
    approved: 'Заявку погоджено',
    declined: 'Заявку відхилено',
};

// вираз для перевірки формату дати (ДД.ММ.РРРР)
const DATE_REGEX = /^\d{2}\.\d{2}\.\d{4}$/;

// Кнопкове меню
const mainMenu = Markup.keyboard([
    ['Подати заявку', 'Мої заявки'],
    ['Допомога'],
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

// /start + меню
bot.start((ctx) => {
    ctx.reply('Вітаю! Це бот обліку відпусток IT-компанії. Обери дію:', mainMenu);
});

// Довідка: команда і кнопка
bot.command('help', (ctx) => {
    ctx.reply(
        'Доступні команди:\n' +
        '/vacation - подати заявку на відпустку\n' +
        '/my_requests - статус моїх заявок\n' +
        '/review <kpi_%> <стаж місяців> - атестація співробітника\n' +
        '/cancel - скасувати поточний діалог\n' +
        '/my_id - показати мій chat id\n' +
        '/help - ця підказка'
    );
});

bot.hears('Допомога', (ctx) => {
    ctx.reply(
        'Доступні команди:\n' +
        '/vacation - подати заявку на відпустку\n' +
        '/my_requests - статус моїх заявок\n' +
        '/review <kpi_%> <стаж місяців> - атестація співробітника\n' +
        '/cancel - скасувати поточний діалог\n' +
        '/my_id - показати мій chat id\n' +
        '/help - ця підказка'
    );
});

// Команди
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

// Кнопки меню дублюють команди (текст має збігатись з підписом кнопки)
bot.hears('Подати заявку', startVacation);
bot.hears('Мої заявки', showMyRequests);

// Кнопки HR: погодити / відхилити
function handleDecision(ctx, newStatus, word) {
    // Рішення може приймати тільки користувач з правами HR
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
    ctx.editMessageText(`${word}: №${id}, ${req.start} — ${req.end}`);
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
    const kpi = parseFloat(parts[1]);        // 1. Приймає число KPI у відсотках
    const experience = parseFloat(parts[2]); // Додатковий показник: стаж у місяцях

    // 4. Обробка помилок вводу
    if (isNaN(kpi) || isNaN(experience)) {
        ctx.reply('Помилка вводу! Введіть команду у форматі:\n/review <kpi_%> <стаж місяців>\nПриклад: /review 85 12');
        return;
    }

    // 3. Комбінована умова: обидва показники високі
    if ((kpi >= 90) && (experience >= 12)) {
        ctx.reply(
            `KPI ${kpi}% і стаж ${experience} міс. відповідають вимогам.\n` +
            'Рекомендація: розглянути підвищення до Senior-рівня.'
        );
    // Тільки один з двох показників високий
    } else if (kpi >= 90) {
        ctx.reply(
            `KPI ${kpi}% високий, але стаж ${experience} міс. менший за 12.\n` +
            'Рекомендація: повторна атестація, коли стаж сягне року.'
        );
    } else if (experience >= 12) {
        ctx.reply(
            `Стаж ${experience} міс. достатній, але KPI ${kpi}% нижчий за 90%.\n` +
            'Рекомендація: підвищити результативність до наступної атестації.'
        );
    // 2. if / else if: далі оцінка лише за KPI
    } else if (kpi >= 70) {
        ctx.reply(`KPI ${kpi}%: у межах норми компанії. Підвищення поки не розглядається.`);
    } else if (kpi >= 40) {
        ctx.reply(`KPI ${kpi}%: нижче норми. Потрібен додатковий моніторинг.`);
    } else {
        ctx.reply(`KPI ${kpi}%: критично низький. Потрібна розмова з HR-менеджером.`);
    }
});

// 5. Загальний текстовий обробник: кроки діалогу (ЗАВЖДИ останній)
bot.on('text', (ctx) => {
    const state = userStates.get(ctx.from.id);

    if (!state) {
        ctx.reply('Не розпізнав команду, напиши /help');
        return;
    }

    // дата початку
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

    // дата кінця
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

    // причина відпустки чи відгулу
    if (state.step === 'ask_reason') {
        state.reason = ctx.message.text;
        state.step = 'confirm';
        ctx.reply(
            `Перевір заявку:\n${state.start} — ${state.end}\nПричина: ${state.reason}\n\nВсе вірно? (так/ні)`
        );
        return;
    }

    // підтвердження і відправка HR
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
                    Markup.button.callback('Погодити', `approve_${id}`),
                    Markup.button.callback('Відхилити', `decline_${id}`),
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