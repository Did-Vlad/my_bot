const { HR_CHAT_ID, ROLES } = require('../config');
const { mainMenu, rolesMenu, decisionButtons } = require('../keyboards');
const { userStates } = require('../state');
const { saveUser, addRequest, deleteRequest } = require('../storage');
const { parseNumber, isNonEmpty, isInRange, isValidName } = require('../utils/validators');
const { evaluateReview } = require('../utils/review');
const { SAVE_FAILED_TEXT, formatHrMessage } = require('../utils/format');
const alerts = require('../alerts');
const { startCalendar } = require('./calendar');

const MAX_REASON_LENGTH = 200;

module.exports = (bot) => {
  // Загальний текстовий оsбробник: кроки діалогів.
  // Дати обираються кнопками календаря (handlers/calendar.js), тут їх немає.
  bot.on('text', async (ctx) => {
    const state = userStates.get(ctx.from.id);

    if (sent){
      alerts.checkRequest(bot, requst); //Якщо дуже довга відпустка (>20 днів), то всім хто підписаний на alert приходить сповіщеня
      await ctx.reply('Заявка №${requst.id} відправлено HR-менеджеру на розгляд. Очікуйте на рішення.')
    }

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

      // Запис у файл: saveUser повертає true/false, сама помилку не кидає
      const name = `${state.lastName} ${state.firstName}`;
      const ok = saveUser(ctx.from.id, name, text);

      if (!ok) {
        userStates.delete(ctx.from.id);
        await ctx.reply(SAVE_FAILED_TEXT, mainMenu);
        return;
      }

      // Якщо це лише реєстрація / оновлення профілю, на цьому все
      if (state.profileOnly) {
        userStates.delete(ctx.from.id);
        await ctx.reply(`Зареєстровано: ${name}, ${text}.`, mainMenu);
        return;
      }

      // Інакше продовжуємо подачу заявки: відкриваємо календар
      await ctx.reply(`Зареєстровано: ${name}, ${text}.`, mainMenu);
      await startCalendar(ctx, {
        firstName: state.firstName,
        lastName: state.lastName,
        role: text,
      });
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

    // Поки користувач вибирає дати в календарі, текст не приймаємо
    if (String(state.step).startsWith('pick_')) {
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
        // 1) Зберігаємо заявку у файл (ім'я й роль storage бере зі збереженого користувача)
        let request;
        try {
          request = addRequest(ctx.from.id, {
            startDate: state.startISO,
            endDate: state.endISO,
            reason: state.reason,
          });
        } catch (error) {
          console.error('Не вдалося зберегти заявку:', error.message);
          userStates.delete(ctx.from.id);
          await ctx.reply(SAVE_FAILED_TEXT);
          return;
        }

        // 2) Відправляємо HR ОДНЕ повідомлення.
        // Ризик: неправильний HR_CHAT_ID або HR не натискав /start
        let sent = false;
        try {
          await ctx.telegram.sendMessage(HR_CHAT_ID, formatHrMessage(request), decisionButtons(request.id));
          sent = true;
        } catch (error) {
          console.error('Не вдалося відправити заявку HR:', error.message);
        }

        if (sent) {
          await ctx.reply(`Заявку №${request.id} відправлено HR-менеджеру. Очікуй на рішення.`);
        } else {
          // HR не отримав заявку: прибираємо її, щоб користувач міг подати ще раз
          try {
            deleteRequest(request.id);
          } catch (error) {
            console.error('Не вдалося прибрати заявку:', error.message);
          }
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