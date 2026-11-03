// Тимчасовий стан бота (живе, поки працює процес). new Map() створюється ТІЛЬКИ тут.
// Користувачі та заявки зберігаються у файлі: див. storage.js
const userStates = new Map(); // стан діалогу: userID -> {step, дані}

module.exports = { userStates };