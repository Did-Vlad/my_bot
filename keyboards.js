const { Markup } = require('telegraf');
const { ROLES } = require('./config');

const BUTTONS = {
  apply: 'Подати заявку',
  myRequests: 'Мої заявки',
  kpi: 'Моє KPI',
  help: 'Допомога',
};

const mainMenu = Markup.keyboard([
  [BUTTONS.apply, BUTTONS.myRequests],
  [BUTTONS.kpi, BUTTONS.help],
]).resize();

const rolesMenu = Markup.keyboard(ROLES.map((role) => [role])).oneTime().resize();

// Кнопки HR під заявкою
function decisionButtons(id) {
  return Markup.inlineKeyboard([
    Markup.button.callback('Погодити', `approve_${id}`),
    Markup.button.callback('На розгляді', `thinking_${id}`),
    Markup.button.callback('Відхилити', `decline_${id}`),
  ]);
}

module.exports = { BUTTONS, mainMenu, rolesMenu, decisionButtons };