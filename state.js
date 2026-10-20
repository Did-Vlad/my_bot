// Увесь спільний стан бота. new Map() створюється тут, решта файлів імпортують.
const userStates = new Map();// стан діалогу: userID -> {step, дані}
const profiles = new Map();// userID -> {firstName, lastName, role}
const vacationRequests = new Map();// id заявки -> дані заявки

let requestCounter = 1;

function nextRequestId() {
  return requestCounter++;
}

module.exports = { userStates, profiles, vacationRequests, nextRequestId };