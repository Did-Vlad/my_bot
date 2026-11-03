const { HR_CHAT_ID } = require('../config');
const { getRequest, setRequestStatus } = require('../storage');
const { formatPeriod } = require('../utils/format');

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
  if (req.status !== 'pending') {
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

module.exports = (bot) => {
  bot.action(/^approve_(\d+)$/, (ctx) => handleDecision(ctx, 'approved', 'Погоджено'));
  bot.action(/^decline_(\d+)$/, (ctx) => handleDecision(ctx, 'declined', 'Відхилено'));
};