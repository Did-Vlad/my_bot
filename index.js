const { Telegraf, Markup } = require('telegraf');
const bot = new Telegraf('8823090643:AAFuwMeswOXrc6IiFf2MMw0JsUUQjB4zMPM');

const HR_CHAT_ID = 0; // сюди chat id другого акаунту (дізнаєшся через /my_id)

const userStates = new Map(); // стан діалогу: userID -> {step: ..., дані}
const vacationRequests = new Map(); // id заявки -> дані заявки
const profiles = new Map(); //UserID ->{firstName, lastName, role} 
let requestCounter = 1;

const STATUS_LABELS = {
    pending: 'Очікуйте на рішення',
    approved: 'Заявку погоджено', 
    declined: 'Заявку відхилено',
};

//Доступні ролі 
const roles = ['Розробник', 'Тестувальник','PM', 'DevOps', 'HR-Менеджер'];

// вираз для перевірки формату дати (ДД.ММ.РРРР)
const DATE_REGEX = /^\d{2}\.\d{2}\.\d{4}$/;

//Вираз для імені/призвіща, 2-30 символів
const Name_Regex = /^[A-Za-zА-Яа-яІіЇїЄєҐґ'’-]{2,30}$/;

// Кнопкове меню
const mainMenu = Markup.keyboard([
    ['Подати заявку', 'Мої заявки'],
    ['Моє KPI', 'Допомога'],
]).resize();

// Спільні функції для команд і кнопок
function startVacation(ctx) {
    userStates.set(ctx.from.id, { step: 'ask_start', employeeChatId: ctx.chat.id });
    ctx.reply('З якої дати відпустка? (формат ДД.ММ.РРРР, напр. 20.10.2026)');
}

// якщо даних про співробітника ще немає
if (!profile){
    userStates.set(ctx.from.id, { step: 'ask_start', employeeChatId: ctx.chat.id });
    ctx.reply('Перед подачею заявки, введи своє ім\'я та прізвище\nВведи своє ім\'я:');
    return;
}

function showMyRequests(ctx) {
    const mine = [...vacationRequests.entries()]
        .filter(([, r]) => r.employeeChatId === ctx.chat.id);

    if (mine.length === 0) {
        ctx.reply('У тебе ще немає заявок. Подай її через команду /vacation.');
        return;
    }
    const lines = mine.map(([id, r]) =>
        `№${id}: ${r.start} — ${r.end} (${r.reason}) — ${STATUS_LABELS[r.status]}`
    );
    ctx.reply('Твої заявки:\n\n' + lines.join('\n'));
}

// Логіка оцінки для /review і кнопки "Моє KPI"
function evaluateReview(kpi, experience) {
if ((kpi >= 90) && (experience >= 12)) {
    return `KPI ${kpi}% і стаж ${experience} міс. відповідають вимогам.\n` +
               'Рекомендація: розглянути підвищення до Senior-рівня.';

} else if (kpi >= 90) {
    return `KPI ${kpi}% високий, але стаж ${experience} міс. менший за 12.\n` +
               'Рекомендація: повторна атестація, коли стаж сягне року.';

} else if (experience >= 12) {
    return `Стаж ${experience} міс. достатній, але KPI ${kpi}% нижчий за 90%.\n` +
               'Рекомендація: підвищити результативність до наступної атестації.';
    
} else if (kpi >= 70) {
    return `KPI ${kpi}%: у межах норми компанії. Підвищення поки не розглядається.`;
    
} else if (kpi >= 40) {
    return `KPI ${kpi}%: нижче норми. Потрібен додатковий моніторинг.`;

} else {
        return `KPI ${kpi}%: критично низький. Потрібна розмова з HR-менеджером.`;
    }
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
        '/help - ця підказка\n\n' +
        'Кнопка "Моє KPI" - те саме, що /review, але покроково'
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
        '/help - ця підказка\n\n' +
        'Кнопка "Моє KPI" - те саме, що /review, але покроково'
    );
});

// Команди
bot.command('vacation', startVacation);
bot.command('my_requests', showMyRequests);

//зміна інформації про себе
bot.command('update_profile', (ctx) => {
    userStates.set(ctx.from.id, { step: 'ask_first_name',
    profileOnly: true,
    employeeChatId: ctx.chat.id });

});
ctx.reply ('Оновлення даних. Введи своє ім\'я:');
    

// Вихід з діалогу у будь-який момент
bot.command('cancel', (ctx) => {
    userStates.delete(ctx.from.id);
    ctx.reply('Діалог скасовано.');
});

// Допоміжна: дізнатись свій chat id
bot.command('my_id', (ctx) => {
    ctx.reply(`Твій chat id: ${ctx.chat.id}`);
});

// Команда атестації співробітника (для HRM-системи)
bot.command('review', (ctx) => {
    const parts = ctx.message.text.split(' ');
    const kpi = parseFloat(parts[1]);        // KPI у відсотках
    const experience = parseFloat(parts[2]); // стаж у місяцях

    // Обробка помилок вводу
    if (isNaN(kpi) || isNaN(experience)) {
        ctx.reply('Помилка вводу! Введіть команду у форматі:\n/review <kpi_%> <стаж місяців>\nПриклад: /review 85 12');
        return;
    }
    ctx.reply(evaluateReview(kpi, experience));
});

// Кнопки меню дублюють команди (текст має збігатись з підписом кнопки)
bot.hears('Подати заявку', startVacation);
bot.hears('Мої заявки', showMyRequests);

// Кнопка "Моє KPI" запускає діалог
bot.hears('Моє KPI', (ctx) => {
    userStates.set(ctx.from.id, { step: 'ask_kpi' });
    ctx.reply('Введи свій KPI у відсотках (напр. 85):');
});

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

// Загальний текстовий обробник: кроки діалогів (ЗАВЖДИ останній)
bot.on('text', async (ctx) => {
    const state = userStates.get(ctx.from.id);

    if (!state) {
        ctx.reply('Не розпізнав команду, напиши /help');
        return;
    }

    // try/catch для обробки помилок в кроках: будь-яка несподівана помилка НЕ "вбиває" бота
    try {
        // ім'я
        if (state.step === 'ask_first_name') {
            if (!Name_Regex.test(ctx.message.text.trim())) {
                await ctx.reply("Ім'я має містити лише літери (2-30 символів). Спробуй ще раз:");
                return;
            }
            state.firstname = ctx.message.text.trim();
            state.step = 'ask_last_name';
            await ctx.reply("Введи своє прізвище:");
            return;
        }

        // прізвище
        if (state.step === 'ask_last_name') {
            if (!Name_Regex.test(ctx.message.text.trim())) {
                await ctx.reply("Прізвище має містити лише літери (2-30 символів). Спробуй ще раз:");
                return;
            }
            state.lastname = ctx.message.text.trim();
            state.step = 'ask_role';
            await ctx.reply("Введи свою роль кнопкою нижче");
            return;
        }
    } catch (error) {
        console.error('Text handler error:', error);
        await ctx.reply('Сталася помилка. Спробуй ще раз.');
        return;
    }
    
        //роль
 if (state.step === 'ask_role') {
     if (!ROLES.includes(ctx.message.text)) {
      await ctx.reply('Обери роль однією з кнопок нижче.');
      return;
  }
    profiles.set(ctx.from.id, {
    firstName: state.firstName,
    lastName: state.lastName,
     role: ctx.message.text,
    });

 // Якщо це лише оновлення профілю, на цьому все
 if (state.profileOnly) {
    userStates.delete(ctx.from.id);
  await ctx.reply('Дані збережено.', mainMenu);
  return;
 }

   // Інакше продовжуємо подачу заявки
state.step = 'ask_start';
  await ctx.reply('Дані збережено. З якої дати відпустка? (формат ДД.ММ.РРРР, прикл. 20.10.2026)',
     mainMenu);
 return;
}
    // KPI
    if (state.step === 'ask_kpi') {
        const kpi = parseFloat(ctx.message.text.replace(',', '.'));
        if (isNaN(kpi) || kpi < 0 || kpi > 100) {
            ctx.reply('Введи KPI числом від 0 до 100, прикл. 85');
            return;
        }
        state.kpi = kpi;
        state.step = 'ask_experience';
        ctx.reply('Скільки місяців стажу? (напр. 12)');
        return;
    }

    // стаж і результат
    if (state.step === 'ask_experience') {
        const experience = parseFloat(ctx.message.text.replace(',', '.'));
        if (isNaN(experience) || experience < 0) {
            ctx.reply('Введи стаж числом місяців, прикл. 12');
            return;
        }
        userStates.delete(ctx.from.id);
        ctx.reply(evaluateReview(state.kpi, experience));
        return;
    }

    // дата початку
    if (state.step === 'ask_start') {
        if (!DATE_REGEX.test(ctx.message.text)) {
            ctx.reply('Невірний формат. Напиши дату як ДД.ММ.РРРР, прикл. 20.10.2026');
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
            ctx.reply('Невірний формат. Напиши дату як ДД.ММ.РРРР, прикл. 27.10.2026');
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

            let sent = false;
            try {
                await bot.telegram.sendMessage(
                    HR_CHAT_ID,
                    `Нова заявка №${id} на відпустку:\n${state.start} — ${state.end}\nПричина: ${state.reason}`,
                    Markup.inlineKeyboard([
                        Markup.button.callback('Погодити', `approve_${id}`),
                        Markup.button.callback('Відхилити', `decline_${id}`),
                    ])
                );
                sent = true;
            } catch (error) {
                console.error('Невдалось відправити HR:', error);
            }
            if (sent) {
                ctx.reply(`Заявку №${id} відправлено HR-менеджеру. Очікуй на рішення.`);
            } else {
                vacationRequests.delete(id);
                ctx.reply('Не вдалося відправити HR. Перевір HR_CHAT_ID і що HR натискав /start у боті.');
            }
        } else if (answer === 'ні') {
            ctx.reply('Заявку скасовано.');
        } else {
            ctx.reply('Напиши «так» або «ні».');
            return;
        }

        userStates.delete(ctx.from.id);
        return;
    }

    async function newFunction() {
        state.step = 'ask_start';
        await ctx.reply(
            'Дані збережено. З якої дати відпустка? (формат ДД.ММ.РРРР, прикл. 20.10.2026)',
            mainMenu
        );
        return;
    }
});

bot.launch();
console.log('Бот працює');