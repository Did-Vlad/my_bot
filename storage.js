const fs = require('fs');
const path = require('path');
const { DATA_FILE } = require('./config');

// users - користувачі (ключ - Telegram ID), requests - заявки (ключ - id заявки)
// lastRequestId - останній виданий номер (нумерація переживає перезапуск)
let data = { users: {}, requests: {}, lastRequestId: 0 };

// Кидає помилку, якщо файл пошкоджений: її ловить try/catch у main() (bot.js)
function loadData() {
  let text;
  try {
    text = fs.readFileSync(DATA_FILE, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') {
      return; // перший запуск: файлу немає
    }
    throw error;
  }

  try {
    const parsed = JSON.parse(text);
    data = { users: {}, requests: {}, lastRequestId: 0, ...parsed };
  } catch (error) {
    throw new Error(`Файл ${DATA_FILE} пошкоджений: ${error.message}`);
  }
}

// Лаб. 9: безпечний запис через тимчасовий файл
function persist(next) {
  fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
  const tmp = DATA_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(next, null, 2), 'utf8');
  fs.renameSync(tmp, DATA_FILE);
}

// Зміни робимо над КОПІЄЮ: якщо запис не вдався, у пам'яті нічого не змінилось
function makeCopy() {
  return { ...data, users: { ...data.users }, requests: { ...data.requests } };
}

// Спершу диск, потім пам'ять. Кидає помилку, якщо запис не вдався.
function saveChanges(copy) {
  persist(copy);
  data = copy;
}

function saveUser(telegramId, name, role) {
  const existing = data.users[telegramId];
  const user = {
    telegramId,
    name,
    role,
    createdAt: existing ? existing.createdAt : new Date().toISOString(),
  };
  const next = { ...data, users: { ...data.users, [telegramId]: user } };

  try {
    saveChanges(next);
    return true;
  } catch (error) {
    console.error('saveUser:', error.message);
    return false;
  }
}

function getUser(telegramId) {
  return data.users[telegramId] || null;
}
//Заявки на відпустку
function maxRequestId(requests) {
  let max = 0;
  for (const key of Object.keys(requests)) {
    max = Math.max(max, Number(key) || 0);
  }
  return max;
}

//  аналог addManyReadings. Або зберігаємо всі заявки, або жодної.
// items: [{ startDate, endDate, reason, createdAt? }]
function addManyRequests(userId, items) {
  const user = data.users[userId];
  if (!user) {
    throw new Error(`Користувача ${userId} не знайдено`);
  }
  if (items.length === 0) {
    return [];
  }

  const copy = makeCopy();
  const created = [];
  for (const item of items) {
    copy.lastRequestId = Math.max(copy.lastRequestId, maxRequestId(copy.requests)) + 1;
    const request = {
      id: copy.lastRequestId,
      telegramId: user.telegramId,
      role: user.role,
      name: user.name,
      startDate: item.startDate,
      endDate: item.endDate,
      reason: item.reason,
      status: 'pending',
      createdAt: item.createdAt || new Date().toISOString(), // Лаб. 12: можна передати свій час (seed.js)
      decidedAt: null,
    };
    copy.requests[request.id] = request;
    created.push(request);
  }
  saveChanges(copy);
  return created;
}

function addRequest(userId, item) {
  return addManyRequests(userId, [item])[0];
}

function getRequest(id) {
  return data.requests[id] || null;
}

function listRequests() {
  return Object.values(data.requests).sort((a, b) => a.id - b.id);
}

function newestFirst() {
  return listRequests().reverse(); // нові зверху
}

// Заявки за останні N годин (від ЦЬОГО МОМЕНТУ). Година = 60 * 60 * 1000 мс
function listRequestsLastHours(hours) {
  const fromTime = Date.now() - hours * 60 * 60 * 1000;
  return newestFirst().filter((r) => new Date(r.createdAt).getTime() >= fromTime);
}

// Заявки за календарну добу за КИЇВСЬКИМ часом. dayText - 'ДД.ММ.РРРР'.
// Порівнюємо ТЕКСТ київської дати запису з текстом з команди.
function listRequestsByDay(dayText) {
  return newestFirst().filter((r) => {
    const day = new Date(r.createdAt).toLocaleDateString('uk-UA', { timeZone: 'Europe/Kiev' });
    return day === dayText;
  });
}

// заявки за частиною імені чи прізвища (без урахування регістру)
function listRequestsByName(query) {
  const needle = query.trim().toLowerCase();
  return newestFirst().filter((r) => r.name.toLowerCase().includes(needle));
}

// Заявки без рішення, які чекають довше за N годин (найстаріші першими)
function listPendingOlderThan(hours) {
  const toTime = Date.now() - hours * 60 * 60 * 1000;
  return listRequests().filter(
    (r) => (r.status === 'pending' || r.status === 'thinking') && new Date(r.createdAt).getTime() <= toTime
  );
}

// UPDATE: змінити статус. Повертає заявку або null.
function setRequestStatus(id, status) {
  const existing = data.requests[id];
  if (!existing) {
    return null;
  }
  const copy = makeCopy();
  copy.requests[id] = { ...existing, status, decidedAt: new Date().toISOString() };
  saveChanges(copy);
  return copy.requests[id];
}

function deleteRequest(id) {
  if (!data.requests[id]) {
    return false;
  }
  const copy = makeCopy();
  delete copy.requests[id];
  saveChanges(copy);
  return true;
}

module.exports = {
  loadData, saveUser, getUser,
  addRequest, addManyRequests, getRequest, listRequests, setRequestStatus, deleteRequest,
  listRequestsLastHours, listRequestsByDay, listPendingOlderThan, listRequestsByName,
};