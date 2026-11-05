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

// Кнопки HR під новою заявкою
function decisionButtons(id) {
  return Markup.inlineKeyboard([
    Markup.button.callback('Погодити', `approve_${id}`),
    Markup.button.callback('На розгляді', `thinking_${id}`),
    Markup.button.callback('Відхилити', `decline_${id}`),
  ]);
}

// Кнопки HR після «На розгляді»: лишається остаточне рішення
function afterThinkingButtons(id) {
  return Markup.inlineKeyboard([
    Markup.button.callback('Погодити', `approve_${id}`),
    Markup.button.callback('Відхилити', `decline_${id}`),
  ]);
}

// Кнопки видалення заявки (Delete)
function deleteButton(id) {
  return Markup.inlineKeyboard([Markup.button.callback('Скасувати заявку', `del_${id}`)]);
}

function confirmDeleteButtons(id) {
  return Markup.inlineKeyboard([
    Markup.button.callback('Так, видалити', `delyes_${id}`),
    Markup.button.callback('Ні', `delno_${id}`),
  ]);
}

module.exports = {
  BUTTONS, mainMenu, rolesMenu, decisionButtons, afterThinkingButtons, deleteButton, confirmDeleteButtons,
};