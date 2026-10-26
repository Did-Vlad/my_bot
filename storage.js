const fs = require('fs');
const path = require('path');
const { DATA_FILE } = require('./config');

// Увесь вміст файлу data.json живе тут, у пам'яті. Назовні змінну не віддаємо.
// requests - порожній розділ для заявок на відпустку (структура описана в звіті, Крок 8)
let data = { users: {}, requests: {} };

// ---------- Читання файлу при запуску ----------
// Кидає помилку, якщо файл пошкоджений: її ловить try/catch у main() (bot.js)
function loadData() {
  let text;
  try {
    text = fs.readFileSync(DATA_FILE, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') {
      return; // файлу ще немає: перший запуск, починаємо з порожніх даних
    }
    throw error; // EACCES та інше: не приховуємо
  }

  try {
    const parsed = JSON.parse(text);
    data = { users: {}, requests: {}, ...parsed }; // гарантуємо розділи users і requests
  } catch (error) {
    throw new Error(`Файл ${DATA_FILE} пошкоджений: ${error.message}`);
  }
}

// ---------- Безпечний запис: через тимчасовий файл ----------
function persist(next) {
  fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
  const tmp = DATA_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(next, null, 2), 'utf8');
  fs.renameSync(tmp, DATA_FILE); // файл завжди або старий, або новий, ніколи не "напівзаписаний"
}

// ---------- Зберегти користувача ----------
// true - збережено, false - не вдалося (причина в console.error)
function saveUser(telegramId, name, role) {
  const existing = data.users[telegramId];
  const user = {
    telegramId,
    name,
    role,
    createdAt: existing ? existing.createdAt : new Date().toISOString(), // дату реєстрації не змінюємо
  };
  const next = { ...data, users: { ...data.users, [telegramId]: user } };

  try {
    persist(next); // 1) спершу диск
    data = next;   // 2) потім пам'ять
    return true;
  } catch (error) {
    console.error('saveUser:', error.message);
    return false;
  }
}

// ---------- Знайти користувача ----------
// Просте читання з пам'яті: try/catch не потрібен
function getUser(telegramId) {
  return data.users[telegramId] || null;
}

module.exports = { loadData, saveUser, getUser };