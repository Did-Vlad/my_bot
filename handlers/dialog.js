const { HR_CHAT_ID, ROLES } = require('../config');
const { mainMenu, rolesMenu, decisionButtons } = require('../keyboards');
const { userStates, profiles, vacationRequests, nextRequestId } = require('../state');
const { parseNumber, isNonEmpty, isInRange, isValidName, parseDate } = require('../utils/validators');
const { evaluateReview } = require('../utils/review');
const { toISO } = require('../utils/dates');

const MAX_REASON_LENGTH = 200;

module.exports = (bot) => {
  // Загальний текстовий обробник: кроки діалогів.
  bot.on('text', async (ctx) => {
    const state = userStates.get(ctx.from.id);

    if (!state) {
      await ctx.reply('Не розпізнав команду, напиши /help');
      return;
    }

    const text = ctx.message.text.trim();
    
    if (state.step === 'ask_first_name') {
      if (!isValidName(text)) {
        await ctx.reply("Ім'я має містити лише літери (2-30 символів). Спробуй ще раз:");
        return;
      }
      state.firstName = text;
      state.step = 'ask_last_name';
      await ctx.reply('Введи своє прізвище:');
      return;
    }

    if (state.step === 'ask_last_name') {
      if (!isValidName(text)) {
        await ctx.reply('Прізвище має містити лише літери (2-30 символів). Спробуй ще раз:');
        return;
      }
      state.lastName = text;
      state.step = 'ask_role';
      await ctx.reply('Обери свою роль кнопкою нижче:', rolesMenu);
      return;
    }

    if (state.step === 'ask_role') {
      if (!ROLES.includes(text)) {
        await ctx.reply('Обери роль однією з кнопок нижче.');
        return;
      }
      profiles.set(ctx.from.id, {
        firstName: state.firstName,
        lastName: state.lastName,
        role: text,
      });

      // Якщо це лише оновлення профілю, на цьому все
      if (state.profileOnly) {
        userStates.delete(ctx.from.id);
        await ctx.reply('Дані збережено.', mainMenu);
        return;
      }
      state.step = 'ask_start';
      await ctx.reply(
        'Дані збережено. З якої дати відпустка? (формат ДД.ММ.РРРР, напр. 20.10.2026)',
        mainMenu
      );
      return;
    }

 if (state.step === 'ask_kpi') {
const kpi = parseNumber(text);
if (!isInRange(kpi, 0, 100)) {
 await ctx.reply('Введи KPI числом від 0 до 100, напр. 85');
        return;
      }
      state.kpi = kpi;
      state.step = 'ask_experience';
      await ctx.reply('Скільки місяців стажу? (напр. 12)');
      return;
    }

    if (state.step === 'ask_experience') {
      const experience = parseNumber(text);
      if (!isInRange(experience, 0, Infinity)) {
        await ctx.reply('Введи стаж числом місяців, напр. 12');
        return;
      }
      userStates.delete(ctx.from.id);
      await ctx.reply(evaluateReview(state.kpi, experience));
      return;
    }

 if (state.step === 'ask_start') {
      const startDate = parseDate(text);
      if (!startDate) {
        await ctx.reply('Невірна дата. Напиши як ДД.ММ.РРРР, напр. 20.10.2026');
        return;
      }
      state.start = text;
      state.startDate = startDate;
      state.startISO = toISO(startDate);
      state.step = 'ask_end';
      await ctx.reply('По яку дату?');
      return;
    }

    if (state.step === 'ask_end') {
      const endDate = parseDate(text);
      if (!endDate) {
        await ctx.reply('Невірна дата. Напиши як ДД.ММ.РРРР, напр. 27.10.2026');
        return;
      }
      if (endDate < state.startDate) {
        await ctx.reply('Дата кінця не може бути раніше дати початку. Введи дату ще раз:');
        return;
      }
      state.end = text;
      state.endISO = toISO(endDate);
      state.step = 'ask_reason';
      await ctx.reply('Вкажи причину відпустки:');
      return;
    }

    // Дати обираються кнопками календаря
 if (state.step.startsWith('pick_')) {
  await ctx.reply('Обери дату кнопками під календарем або скасуй: /cancel');
     return;
    }

    if (state.step === 'ask_reason') {
      if (!isNonEmpty(text)) {
        await ctx.reply('Причина не може бути порожньою. Вкажи причину відпустки:');
        return;
      }
      if (text.length > MAX_REASON_LENGTH) {
        await ctx.reply(`Занадто довго (максимум ${MAX_REASON_LENGTH} символів). Скороти причину:`);
        return;
      }
      state.reason = text;
      state.step = 'confirm';
      await ctx.reply(
        `Перевір заявку:\n${state.start} — ${state.end}\nПричина: ${state.reason}\n\nВсе вірно? (так/ні)`
      );
      return;
    }

    if (state.step === 'confirm') {
      const answer = text.toLowerCase();

      if (answer === 'так') {
        const profile = profiles.get(ctx.from.id);
        const fullName = `${profile.lastName} ${profile.firstName}`;
        const id = nextRequestId();

        vacationRequests.set(id, {
          employeeChatId: state.employeeChatId,
          fullName,
          role: profile.role,
          start: state.start,
          end: state.end,
          startISO: state.startISO,
          endISO: state.endISO,
          reason: state.reason,
          status: 'pending',
        });

 let sent = false;
try {
await ctx.telegram.sendMessage(
    HR_CHAT_ID,
    `Нова заявка №${id} на відпустку\n` +
    `Співробітник: ${fullName}\n` +
    `Роль: ${profile.role}\n` +
    `Період: ${state.start} — ${state.end}\n` +
    `Причина: ${state.reason}`,
    decisionButtons(id));
sent = true;
        } catch (error) {
          console.log('Не вдалося відправити заявку HR:', error.message);
        }

        if (sent) {
          await ctx.reply(`Заявку №${id} відправлено HR-менеджеру. Очікуй на рішення.`);
        } else {
          vacationRequests.delete(id);
          await ctx.reply('Не вдалося відправити HR. Перевір HR_CHAT_ID і що HR натискав /start у боті.');
        }
      } else if (answer === 'ні') {
        await ctx.reply('Заявку скасовано.');
      } else {
        await ctx.reply('Напиши «так» або «ні».');
        return;
      }

      userStates.delete(ctx.from.id);
    }
  });
};