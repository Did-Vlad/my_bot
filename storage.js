const fs = require('fs');
const path = require('path');
const { DATA_FILE, TOPICS } = require('./config');

// users - користувачі (ключ - Telegram ID), requests - заявки (ключ - id заявки)
// lastRequestId - останній виданий номер (нумерація переживає перезапуск)
// subscriptions - підписники на теми, reminders - нагадування,
// lastReminderId - номер останнього нагадування, lastReportDate - дата останнього звіту (ДД.ММ.РРРР)
// readings - показання датчиків (симулятора), lastReadingId - останній виданий номер показання
const MAX_READINGS = 1000; // скільки останніх показань тримаємо у файлі (щоб data.json не розростався)

const EMPTY_DATA = () => {
  return {
    users: {},
    requests: {},
    lastRequestId: 0,
    subscriptions: {},
    reminders: {},
    lastReminderId: 0,
    lastReportDate: null,
    readings: [],
    lastReadingId: 0,
  };
};

let data = EMPTY_DATA();

function normalizeSubscriptions(d) {
  const subs = {};
  for (const topic of Object.keys(TOPICS)) {
    const list = d.subscriptions && Array.isArray(d.subscriptions[topic]) ? d.subscriptions[topic] : [];
    subs[topic] = list.slice();
  }
  if (d.subscribers) {
    const oldIds = Array.isArray(d.subscribers) ? d.subscribers : Object.values(d.subscribers).map((s) => s.userId);
    for (const userId of oldIds) {
      // старий формат: усіх колишніх підписників переносимо в тему report (без дублікатів)
      if (subs.report && !subs.report.includes(userId)) {
        subs.report.push(userId);
      }
    }
  }
  d.subscriptions = subs;
  delete d.subscribers;
  if (!Array.isArray(d.readings)) {
    d.readings = [];
  }
  return d;
}

data = normalizeSubscriptions(EMPTY_DATA());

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
    data = normalizeSubscriptions({ ...EMPTY_DATA(), ...parsed });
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

function copySubscribtion() {
  const copy = {};
  for (const topic of Object.keys(data.subscriptions)) {
    copy[topic] = data.subscriptions[topic].slice();
  }
  return copy;
}

// Зміни робимо над КОПІЄЮ: якщо запис не вдався, у пам'яті нічого не змінилось
function makeCopy() {
  return {
    ...data,
    users: { ...data.users },
    requests: { ...data.requests },
    subscriptions: copySubscribtion(),
    reminders: { ...data.reminders },
    readings: data.readings.slice(),
  };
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
  const next = { ...makeCopy(), users: { ...data.users, [telegramId]: user } };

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

//ЗАЯВКИ НА ВІДПУСТКУ
function maxRequestId(requests) {
  let max = 0;
  for (const key of Object.keys(requests)) {
    max = Math.max(max, Number(key) || 0);
  }
  return max;
}

// ЛАБ. 11: аналог addManyReadings. Або зберігаємо всі заявки, або жодної.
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

// Лаб. 12: вибірки за часом (лише читання з пам'яті)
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

// Ідея 2: заявки без рішення, що чекають довше за N годин (найстаріші першими)
function listPendingOlderThan(hours) {
  const toTime = Date.now() - hours * 60 * 60 * 1000;
  return listRequests().filter(
    (r) => r.status === 'pending' && new Date(r.createdAt).getTime() <= toTime
  );
}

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

//Лаб. 14: підписники, нагадування, дата останнього звіту
function isSubscribed(topic, userId) {
  return (data.subscriptions[topic] || []).includes(userId);
}

// Повертає КОПІЮ списку: розсилка перебирає копію, а видаляє з оригіналу
function listSubscribers(topic) {
  return (data.subscriptions[topic] || []).slice();
}

function addSubscriber(topic, userId) {
  const copy = makeCopy();
  if (!copy.subscriptions[topic]) {
    copy.subscriptions[topic] = [];
  }
  if (!copy.subscriptions[topic].includes(userId)) { // повторна підписка дубліката не створює
    copy.subscriptions[topic].push(userId);
  }
  saveChanges(copy);
}

function removeSubscriber(topic, userId) {
  const copy = makeCopy();
  const list = copy.subscriptions[topic] || [];
  const index = list.indexOf(userId);
  if (index !== -1) {
    list.splice(index, 1);
  }
  saveChanges(copy);
}

// dueAt - час спрацювання у форматі ISO
function addReminder(userId, chatId, text, dueAt) {
  const copy = makeCopy();
  copy.lastReminderId += 1;
  const reminder = {
    id: copy.lastReminderId,
    userId,
    chatId,
    text,
    dueAt,
    createdAt: new Date().toISOString(),
  };
  copy.reminders[reminder.id] = reminder;
  saveChanges(copy);
  return reminder;
}

function deleteReminder(id) {
  if (!data.reminders[id]) {
    return false;
  }
  const copy = makeCopy();
  delete copy.reminders[id];
  saveChanges(copy);
  return true;
}

// Нагадування користувача, найближчі першими
function listReminders(userId) {
  return Object.values(data.reminders)
    .filter((r) => r.userId === userId)
    .sort((a, b) => new Date(a.dueAt) - new Date(b.dueAt));
}

// Нагадування, час яких уже настав (nowMs - у мілісекундах)
function listDueReminders(nowMs) {
  return Object.values(data.reminders).filter((r) => new Date(r.dueAt).getTime() <= nowMs);
}

function getLastReportDate() {
  return data.lastReportDate;
}

function setLastReportDate(dayText) {
  const copy = makeCopy();
  copy.lastReportDate = dayText;
  saveChanges(copy);
}

// показання датчиків (симулятора)
// userId - хто надіслав (0 - зовнішнє джерело), sensor - назва датчика (у нас: роль),
// value - значення (у нас: днів відпустки). Кидає помилку, якщо запис не вдався.
function addReading(userId, sensor, value) {
  const copy = makeCopy();
  copy.lastReadingId += 1;
  const record = {
    id: copy.lastReadingId,
    userId,
    sensor,
    value,
    createdAt: new Date().toISOString(),
  };
  copy.readings.push(record);
  if (copy.readings.length > MAX_READINGS) {
    copy.readings = copy.readings.slice(copy.readings.length - MAX_READINGS); // старіші відкидаємо
  }
  saveChanges(copy);
  return record;
}

// Усі показання, нові зверху
function listReadings() {
  return data.readings.slice().reverse();
}

// Останнє показання кожного датчика: { 'DevOps': запис, ... }. Пізніший запис замінює ранній.
function latestBySensor() {
  const latest = {};
  for (const record of data.readings) {
    latest[record.sensor] = record;
  }
  return latest;
}
// показання з часом ВИМІРЮВАННЯ (time — рядок у форматі toISOString()).
// Вставляє запис на правильне місце за часом. Повертає null, якщо така пара «датчик + час» уже є (дублікат).
function addDeviceReading(sensor, value, time) {
  const copy = makeCopy();
  let index = copy.readings.length;
  while (index > 0 && copy.readings[index - 1].createdAt > time) {
    index = index - 1;
  }
  for (let i = index - 1; i >= 0 && copy.readings[i].createdAt === time; i--) {
    if (copy.readings[i].sensor === sensor) {
      return null;
    }
  }
  copy.lastReadingId = copy.lastReadingId + 1;
  const record = { id: copy.lastReadingId, userId: 0, sensor, value, createdAt: time };
  copy.readings.splice(index, 0, record);
  if (copy.readings.length > MAX_READINGS) {
    copy.readings = copy.readings.slice(copy.readings.length - MAX_READINGS); // старіші відкидаємо
  }
  saveChanges(copy);
  return record;
}

module.exports = {  addDeviceReading, loadData, saveUser, getUser, addRequest, addManyRequests, getRequest, listRequests, setRequestStatus, deleteRequest, listRequestsLastHours, listRequestsByDay, listPendingOlderThan, 
  addSubscriber, removeSubscriber, isSubscribed, listSubscribers, addReminder, deleteReminder, listReminders, listDueReminders, getLastReportDate, setLastReportDate, addReading, listReadings, latestBySensor };