let http = require('http');
let config = require('./config');
let storage = require('./storage');
let alerts = require('./alerts');
let dashboard = require('./dashboard'); // 1. Підключаємо модуль дашборду

let MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000; // показання старіше за 7 діб не приймаємо
let MAX_FUTURE_MS = 5 * 60 * 1000;  // допускаємо «з майбутнього» лише до 5 хвилин
let ALERT_RECENT_MS = 10 * 60 * 1000; // сповіщення про аномалію — лише для свіжих показань
let MAX_BODY = 10 * 1024;   // не більше 10 КБ

function sendJson(res, status, object) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(object));
}

// Тіло запиту приходить шматками: події data і end
function readBody(req) {
  return new Promise(function (resolve, reject) {
    let body = '';
    let tooLarge = false;
    req.on('data', function (chunk) {
      if (tooLarge) {
        return;   // вже відмовили: решту ігноруємо
      }
      body = body + chunk;
      if (body.length > MAX_BODY) {
        tooLarge = true;
        reject(new Error('too large'));
      }
    });
    req.on('end', function () {
      resolve(body);
    });
    req.on('error', reject);
  });
}

// Час має бути РІВНО у форматі toISOString(): тоді всі прийняті часи мають один вигляд і порівнюються як текст
function isValidTime(text) {
  if (typeof text !== 'string') {
    return false;
  }
  let moment = new Date(text);
  if (isNaN(moment.getTime()) || moment.toISOString() !== text) {
    return false;
  }
  let age = Date.now() - moment.getTime();
  return age <= MAX_AGE_MS && age >= -MAX_FUTURE_MS;
}

async function handleRequest(bot, req, res) {
  // 2. Перевіряємо, чи це запит до дашборда (/dashboard або /chart.png)
  if (dashboard.handle(req, res)) {
    return;
  }

  if (req.url !== '/readings') {
    sendJson(res, 404, { ok: false, error: 'not found' });
    return;
  }
  if (req.method !== 'POST') {
    sendJson(res, 405, { ok: false, error: 'use POST' });
    return;
  }
  if (req.headers['x-api-key'] !== config.INGEST_KEY) {
    sendJson(res, 401, { ok: false, error: 'wrong key' });
    return;
  }

  let body;
  try {
    body = await readBody(req);
  } catch (error) {
    res.setHeader('Connection', 'close');
    sendJson(res, 413, { ok: false, error: 'body too large' });
    return;
  }

  let data;
  try {
    data = JSON.parse(body);
  } catch (error) {
    sendJson(res, 400, { ok: false, error: 'invalid json' });
    return;
  }
  if (data === null || typeof data !== 'object' || typeof data.sensor !== 'string' || data.sensor === '' || data.sensor.length > 30) {
    sendJson(res, 400, { ok: false, error: 'invalid sensor' });
    return;
  }
  if (typeof data.value !== 'number' || !Number.isFinite(data.value)) {
    sendJson(res, 400, { ok: false, error: 'invalid value' });
    return;
  }

  let record;
  try {
    record = storage.addReading(0, data.sensor, data.value);
  } catch (error) {
    console.error('ingest (збереження):', error.message);
    sendJson(res, 500, { ok: false, error: 'save failed' });
    return;
  }
  alerts.checkReading(bot, record);
  sendJson(res, 201, { ok: true, id: record.id });
}

function start(bot) {
  if (!config.INGEST_KEY) {
    console.log('INGEST_KEY не вказано в .env: приймання показань від датчиків вимкнено.');
    return null;
  }
  let server = http.createServer(function (req, res) {
    handleRequest(bot, req, res).catch(function (error) {
      console.error('ingest:', error.message);
      if (!res.headersSent) {
        sendJson(res, 500, { ok: false, error: 'server error' });
      }
    });
  });
  server.listen(config.INGEST_PORT, config.INGEST_HOST, function () {
    // 3. Виводимо адреси приймання показань і дашборда
    let base = 'http://' + config.INGEST_HOST + ':' + server.address().port;
    console.log('Приймання показань: ' + base + '/readings');
    if (config.DASHBOARD_TOKEN) {
      console.log('Дашборд: ' + base + '/dashboard?token=' + config.DASHBOARD_TOKEN);
    } else {
      console.log('DASHBOARD_TOKEN не вказано в .env: дашборд вимкнено.');
    }
  });
  return server;
}

module.exports = { start };