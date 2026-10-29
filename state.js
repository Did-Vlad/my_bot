// Тимчасовий стан бота (живе, поки працює процес).
// Профілі користувачів зберігаються у файлі: див. storage.js
const userStates = new Map();       // стан діалогу: userID -> {step, дані}
const vacationRequests = new Map(); // id заявки -> дані заявки

let requestCounter = 1;

function nextRequestId() {
  return requestCounter++;
}

module.exports = { userStates, vacationRequests, nextRequestId };