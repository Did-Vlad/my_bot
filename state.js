// Увесь спільний стан бота. new Map() створюється тут, решта файлів імпортують.
const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, 'data');
const PROFILES_FILE = path.join(DATA_DIR, 'profiles.json');

// Читає профілі з файлу при старті бота
function loadProfiles() {
  try {
    const raw = fs.readFileSync(PROFILES_FILE, 'utf8');
    const entries = Object.entries(JSON.parse(raw));
    return new Map(entries.map(([id, profile]) => [Number(id), profile]));
  } catch (error) {
    if (error.code !== 'ENOENT') {
      console.error('Не вдалося прочитати профілі:', error.message);
    }
    return new Map(); // файлу ще немає: це нормально
  }
}

// Записує всі профілі у файл (викликати після profiles.set)
function saveProfiles() {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(PROFILES_FILE, JSON.stringify(Object.fromEntries(profiles), null, 2));
  } catch (error) {
    console.error('Не вдалося зберегти профілі:', error.message);
  }
}

const userStates = new Map(); // стан діалогу: userID -> {step, дані}
const profiles = loadProfiles(); // userID -> {firstName, lastName, role}, переживає перезапуск
const vacationRequests = new Map(); // id заявки -> дані заявки

let requestCounter = 1;

function nextRequestId() {
  return requestCounter++;
}

module.exports = { userStates, profiles, vacationRequests, nextRequestId, saveProfiles };