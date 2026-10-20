const { HR_CHAT_ID } = require('../config');
const { vacationRequests } = require('../state');

// Кнопки HR під заявкою: погодити / відхилити заявку на відпустку. Доступні тільки для HR.
async function handleDecision(ctx, newStatus, word) {
  // Рішення приймає тільки HR !!!
  if (ctx.from.id !== HR_CHAT_ID) {
    await ctx.answerCbQuery('Ця дія доступна тільки HR-менеджеру');
    return;
  }
  const id = parseInt(ctx.match[1], 10);
  const req = vacationRequests.get(id);
  if (!req) {
    await ctx.answerCbQuery('Заявку не знайдено');
    return;
  }

  req.status = newStatus;
  await ctx.answerCbQuery();
  await ctx.editMessageText(`${word}: №${id}, ${req.fullName}, ${req.start} — ${req.end}`);

  try {
    await ctx.telegram.sendMessage(
      req.employeeChatId,
      `Твою заявку №${id} на відпустку (${req.start} — ${req.end}) ${word.toLowerCase()}.`
    );
  } catch (error) {
    console.log('Не вдалося повідомити співробітника:', error.message);
    await ctx.reply('Рішення збережено, але співробітнику не вдалося надіслати повідомлення.');
  }
}

module.exports = (bot) => {
  bot.action(/^approve_(\d+)$/, (ctx) => handleDecision(ctx, 'approved', 'Погоджено'));
  bot.action(/^think_(\d+)$/, (ctx) => handleDecision(ctx, 'thinking', 'На розгляді'));
  bot.action(/^decline_(\d+)$/, (ctx) => handleDecision(ctx, 'declined', 'Відхилено'));
};