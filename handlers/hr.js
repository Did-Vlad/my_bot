const { HR_CHAT_ID } = require('../config');
const { getRequest, setRequestStatus } = require('../storage');
const { formatPeriod, formatHrMessage } = require('../utils/format');
const { afterThinkingButtons } = require('../keyboards');

// Заявка ще відкрита, поки HR не прийняв остаточне рішення
const OPEN_STATUSES = ['pending', 'thinking'];

// Погодити / Відхилити: остаточне рішення (можна і після «На розгляді»)
async function handleDecision(ctx, newStatus, word) {
  if (ctx.from.id !== HR_CHAT_ID) {
    await ctx.answerCbQuery('Ця дія доступна тільки HR-менеджеру');
    return;
  }
  const id = parseInt(ctx.match[1], 10);
  const req = getRequest(id);
  if (!req) {
    await ctx.answerCbQuery('Заявку не знайдено');
    return;
  }
  if (!OPEN_STATUSES.includes(req.status)) {
    await ctx.answerCbQuery('Рішення за цією заявкою вже прийнято');
    return;
  }

  try {
    setRequestStatus(id, newStatus);
  } catch (error) {
    console.error('Не вдалося зберегти рішення:', error.message);
    await ctx.answerCbQuery('Не вдалося зберегти рішення. Спробуй ще раз.');
    return;
  }

  await ctx.answerCbQuery();
  await ctx.editMessageText(`${word}: №${id}, ${req.name}, ${formatPeriod(req)}`);

  try {
    await ctx.telegram.sendMessage(
      req.telegramId,
      `Твою заявку №${id} на відпустку (${formatPeriod(req)}) ${word.toLowerCase()}.`
    );
  } catch (error) {
    console.error('Не вдалося повідомити співробітника:', error.message);
    await ctx.reply('Рішення збережено, але співробітнику не вдалося надіслати повідомлення.');
  }
}

// «На розгляді»: проміжний статус, співробітник отримує повідомлення, рішення ще попереду
async function handleThinking(ctx) {
  if (ctx.from.id !== HR_CHAT_ID) {
    await ctx.answerCbQuery('Ця дія доступна тільки HR-менеджеру');
    return;
  }
  const id = parseInt(ctx.match[1], 10);
  const req = getRequest(id);
  if (!req) {
    await ctx.answerCbQuery('Заявку не знайдено');
    return;
  }
  if (req.status !== 'pending') {
    await ctx.answerCbQuery('Заявка вже на розгляді або рішення прийнято');
    return;
  }

  let updated;
  try {
    updated = setRequestStatus(id, 'thinking');
  } catch (error) {
    console.error('Не вдалося зберегти статус:', error.message);
    await ctx.answerCbQuery('Не вдалося зберегти статус. Спробуй ще раз.');
    return;
  }

  await ctx.answerCbQuery();
  // Повідомлення HR лишається, але без кнопки «На розгляді»
  await ctx.editMessageText(`${formatHrMessage(updated)}\n\nСтатус: на розгляді`, afterThinkingButtons(id));

  try {
    await ctx.telegram.sendMessage(
      req.telegramId,
      `Твою заявку №${id} на відпустку (${formatPeriod(req)}) взято на розгляд. Остаточне рішення буде пізніше.`
    );
  } catch (error) {
    console.error('Не вдалося повідомити співробітника:', error.message);
    await ctx.reply('Статус збережено, але співробітнику не вдалося надіслати повідомлення.');
  }
}

module.exports = (bot) => {
  bot.action(/^approve_(\d+)$/, (ctx) => handleDecision(ctx, 'approved', 'Погоджено'));
  bot.action(/^decline_(\d+)$/, (ctx) => handleDecision(ctx, 'declined', 'Відхилено'));
  bot.action(/^thinking_(\d+)$/, handleThinking);
};