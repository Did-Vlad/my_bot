// Сторінка /dashboard і картинка /chart.png. Доступ лише з токеном: /dashboard?token=ВАШ_ТОКЕН
// «Датчик» нашої сутності - роль, «показання» - заявка на відпустку яка тривалість у днях.
let http = require('http');
let config = require('./config');
let storage = require('./storage');
let stats = require('./utils/stats');
let chart = require('./utils/chart');
let format = require('./utils/format');

let PERIOD_HOURS = 720;  // за який період показуємо зведення й графіки (30 діб)
let MAX_HOURS = 720; // більше за цей час в адресі графіка заборонено
let TABLE_ROWS = 10; // скільки останніх заявок у таблиці

// Робить текст безпечним для вставки в HTML: ім'я, роль і причину вводить користувач, їм не можна вірити
function escapeHtml(text) {
  let result = String(text);
  result = result.split('&').join('&amp;'); // & — першим, інакше зіпсуються інші заміни
  result = result.split('<').join('&lt;');
  result = result.split('>').join('&gt;');
  result = result.split('"').join('&quot;');
  result = result.split("'").join('&#39;');
  return result;
}

// Стан заявки -> колір картки й слово для людини
function statusOf(request) {
  if (request.status === 'approved') {
    return { css: 'ok', text: 'погоджено' };
  }
  if (request.status === 'pending') {
    return { css: 'low', text: 'очікує рішення' };
  }
  if (request.status === 'thinking') {
    return { css: 'low', text: 'на розгляді' };
  }
  return { css: 'stale', text: 'відхилено' };
}

function timeText(ms) {
  return new Date(ms).toLocaleTimeString('uk-UA', { timeZone: 'Europe/Kiev', hour12: false });
}

function dateTimeText(iso) {
  return new Date(iso).toLocaleString('uk-UA', { timeZone: 'Europe/Kiev', hour12: false });
}

function timeOf(request) {
  return new Date(request.createdAt).getTime();
}

// Найновіша заявка кожної ролі
function latestByRole(requests) {
  let latest = Object.create(null);
  for (let request of requests) {
    let current = latest[request.role];
    if (current === undefined || timeOf(request) > timeOf(current)) {
      latest[request.role] = request;
    }
  }
  return latest;
}

function groupByRole(requests) {
  let groups = Object.create(null);
  for (let request of requests) {
    if (groups[request.role] === undefined) {
      groups[request.role] = [];
    }
    groups[request.role].push(request);
  }
  return groups;
}

// Заявки за останні годин, без відхилених; нові зверху-старі знизу
function recentRequests(hours) {
  let list = storage.listRequestsLastHours(hours).filter(function (r) { return r.status !== 'declined'; });
  return list.sort(function (a, b) { return timeOf(b) - timeOf(a); });
}

// Картка ролі: остання заявка, її тривалість і стан
function buildCard(role, request) {
  let status = statusOf(request);
  let css = status.css;
  let note = status.text;
  let days = stats.requestDays(request);
  if (css !== 'stale' && days > config.ALERT_MAX) {
    css = 'high';
    note = note + ' · тривала відпустка';
  }
  return '<div class="card ' + css + '">'
    + '<div class="name">' + escapeHtml(role) + '</div>'
    + '<div class="value">' + days + ' дн.</div>'
    + '<div class="note">' + escapeHtml(note) + ' · ' + escapeHtml(format.formatAgo(request.createdAt)) + '</div>'
    + '</div>';
}

let STYLE = 'body{font-family:system-ui,Arial,sans-serif;margin:16px;background:#f4f7fa;color:#13293d}'
  + 'h1{margin:0 0 4px}h2{margin:24px 0 8px}.small{color:#5b6b7a;font-size:13px}'
  + '.cards{display:flex;flex-wrap:wrap;gap:12px}'
  + '.card{min-width:170px;padding:12px 16px;border-radius:10px;color:#fff}'
  + '.card .name{font-size:14px;opacity:.9}.card .value{font-size:32px;font-weight:700}.card .note{font-size:12px;opacity:.9}'
  + '.ok{background:#2ea05a}.low{background:#1c7293}.high{background:#c83c3c}.stale{background:#8a949e}'
  + 'table{border-collapse:collapse;background:#fff}th,td{border:1px solid #d5dde5;padding:6px 10px;text-align:left}'
  + 'th{background:#e8eef4}img{max-width:100%;border:1px solid #d5dde5;border-radius:6px;background:#fff}'
  + '.charts{display:flex;flex-wrap:wrap;gap:16px}'
  + '@media(max-width:600px){.cards{flex-direction:column}.card{min-width:0}}';

// Будує всю HTML-сторінку. Ця функція нічого не читає з мережі: лише дані з storage - її легко перевіряти.
function buildPage(token, nowMs) {
  let all = storage.listRequests();
  let latest = latestByRole(all);
  let roles = [];
  for (let role in latest) {
    roles.push(role);
  }
  roles.sort();

  let refresh = config.DASHBOARD_REFRESH_S || 5;
  let html = '<!DOCTYPE html><html lang="uk"><head><meta charset="utf-8">'
    + '<meta name="viewport" content="width=device-width, initial-scale=1">'
    + '<meta http-equiv="refresh" content="' + refresh + '">'   // браузер сам перезавантажує сторінку
    + '<title>Дашборд відпусток</title><style>' + STYLE + '</style></head><body>';

  html = html + '<h1>Дашборд відпусток</h1>';
  html = html + '<div class="small">Оновлено о ' + timeText(nowMs) + ' · сторінка оновлюється кожні '
    + refresh + ' с';
  if (config.ALERT_MAX !== undefined) {
    html = html + ' · довга відпустка: понад ' + escapeHtml(config.ALERT_MAX) + ' дн.';
  }
  html = html + '</div>';

  if (roles.length === 0) {
    html = html + '<p>Заявок ще немає. Подайте першу через /vacation у Telegram.</p></body></html>';
    return html;
  }

  // 1. Картки останніх заявок кожної ролі
  html = html + '<h2>Зараз</h2><div class="cards">';
  for (let role of roles) {
    html = html + buildCard(role, latest[role]);
  }
  html = html + '</div>';

  // 2. Зведення за період
  let recent = recentRequests(PERIOD_HOURS);
  let groups = groupByRole(recent);
  html = html + '<h2>Зведення за ' + PERIOD_HOURS + ' год</h2>'
    + '<table><tr><th>Роль</th><th>Заявок</th><th>Мін, дн.</th><th>Середнє, дн.</th><th>Макс, дн.</th></tr>';
  for (let role of roles) {
    let summary = stats.calcStats(groups[role] || []);
    if (summary === null) {
      html = html + '<tr><td>' + escapeHtml(role) + '</td><td colspan="4">немає даних</td></tr>';
    } else {
      html = html + '<tr><td>' + escapeHtml(role) + '</td><td>' + summary.count + '</td><td>' + summary.min
        + '</td><td>' + summary.avg.toFixed(1) + '</td><td>' + summary.max + '</td></tr>';
    }
  }
  html = html + '</table>';

  // 3. Графіки
  html = html + '<h2>Графіки за ' + PERIOD_HOURS + ' год</h2><div class="charts">';
  for (let role of roles) {
    if ((groups[role] || []).length < 2) {
      html = html + '<div><b>' + escapeHtml(role) + '</b><br><span class="small">для графіка потрібно щонайменше 2 заявки</span></div>';
      continue;
    }
    let src = '/chart.png?token=' + encodeURIComponent(token) + '&role=' + encodeURIComponent(role)
      + '&hours=' + PERIOD_HOURS;
    html = html + '<div><b>' + escapeHtml(role) + '</b><br><img src="' + escapeHtml(src)
      + '" alt="графік ' + escapeHtml(role) + '"></div>';
  }
  html = html + '</div>';

  // 4. Останні заявки
  html = html + '<h2>Останні заявки</h2><table><tr><th>Подано</th><th>Співробітник</th><th>Роль</th>'
    + '<th>Період</th><th>Днів</th><th>Статус</th></tr>';
  let lastAll = all.slice().sort(function (a, b) { return timeOf(b) - timeOf(a); });
  for (let i = 0; i < lastAll.length && i < TABLE_ROWS; i++) {
    let r = lastAll[i];
    html = html + '<tr><td>' + escapeHtml(dateTimeText(r.createdAt)) + '</td><td>' + escapeHtml(r.name)
      + '</td><td>' + escapeHtml(r.role) + '</td><td>' + escapeHtml(format.formatPeriod(r))
      + '</td><td>' + stats.requestDays(r) + '</td><td>' + escapeHtml(statusOf(r).text) + '</td></tr>';
  }
  html = html + '</table></body></html>';
  return html;
}

function sendText(res, status, type, body) {
  res.writeHead(status, {
    'Content-Type': type,
    'Cache-Control': 'no-store',            // не зберігати сторінку в кеші браузера
    'Referrer-Policy': 'no-referrer',       // не розкривати адресу з токеном іншим сайтам
    'X-Content-Type-Options': 'nosniff',    // не вгадувати тип вмісту
  });
  res.end(body);
}

// Обробляє запити /dashboard і /chart.png. Повертає true, якщо запит наш (відповідь уже надіслано).
function handle(req, res) {
  let pathname = req.url.split('?')[0];
  if (pathname !== '/dashboard' && pathname !== '/chart.png') {
    return false;
  }
  if (!config.DASHBOARD_TOKEN) {
    return false;  //  дашборд вимкнено якщо токен не задано, для зовнішнього світу його «немає»
  }
  if (req.method !== 'GET') {
    sendText(res, 405, 'text/plain; charset=utf-8', 'Використовуйте GET');
    return true;
  }

  let query;
  try {
    query = new URL(req.url, 'http://localhost').searchParams;
  } catch (error) {
    sendText(res, 400, 'text/plain; charset=utf-8', 'Некоректна адреса');
    return true;
  }
  let token = query.get('token');
  if (token !== config.DASHBOARD_TOKEN) {
    sendText(res, 401, 'text/plain; charset=utf-8', 'Потрібен правильний токен: /dashboard?token=...');
    return true;
  }
  if (pathname === '/dashboard') {
    sendText(res, 200, 'text/html; charset=utf-8', buildPage(token, Date.now()));
    return true;
  }

  // /chart.png?role=...&hours=...
  let role = query.get('role');
  let hours = Number(query.get('hours') || PERIOD_HOURS);
  if (!role || !(hours >= 1 && hours <= MAX_HOURS)) {   // така перевірка відсіює й NaN
    sendText(res, 400, 'text/plain; charset=utf-8', 'Потрібні role і hours (від 1 до ' + MAX_HOURS + ')');
    return true;
  }
  let records = recentRequests(hours).reverse();// від старих до нових
  let points = [];
  for (let record of records) {
    if (record.role === role) {
      points.push({ time: timeOf(record), value: stats.requestDays(record) });
    }
  }
  if (points.length < 2) {
    sendText(res, 404, 'text/plain; charset=utf-8', 'Для графіка потрібно щонайменше 2 заявки');
    return true;
  }
  let image = chart.chartToPng(chart.downsample(points, 300), { min: config.ALERT_MIN, max: config.ALERT_MAX });
  sendText(res, 200, 'image/png', image);
  return true;
}

// Слухає тільки цей комп'ютер (127.0.0.1).
function start() {
  if (!config.DASHBOARD_TOKEN) {
    console.log('DASHBOARD_TOKEN не вказано в .env: дашборд вимкнено.');
    return null;
  }
  let port = config.DASHBOARD_PORT || 3000;
  let host = config.DASHBOARD_HOST || '127.0.0.1';
  let server = http.createServer(function (req, res) {
    if (!handle(req, res)) {
      sendText(res, 404, 'text/plain; charset=utf-8', 'не знайдено');
    }
  });
  server.on('error', function (error) {
    console.error('Дашборд не запустився:', error.message);
  });
  server.listen(port, host, function () {
    console.log('Дашборд: http://' + host + ':' + port + '/dashboard?token=' + config.DASHBOARD_TOKEN);
  });
  return server;
}

module.exports = { handle, start, buildPage, escapeHtml, statusOf };