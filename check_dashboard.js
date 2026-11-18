// Перевірка дашборда без браузера: node check_dashboard.js
// Дані підміняємо тестовими (справжній data.json не чіпаємо), сервер піднімаємо на вільному порту.
let http = require('http');
let config = require('./config');
let storage = require('./storage');
let dashboard = require('./dashboard');

let TOKEN = 'testtoken1234567890abcdef12345678';
let now = Date.now();
function hoursAgo(h) {
  return new Date(now - h * 60 * 60 * 1000).toISOString();
}
function req(id, role, name, status, start, end, h) {
  return { id: id, telegramId: id, name: name, role: role, status: status, reason: 'відпочинок',
    startDate: start, endDate: end, createdAt: hoursAgo(h) };
}
let data = [
  req(1, 'DevOps', 'Іван', 'approved', '2027-07-05', '2027-07-18', 50),
  req(2, 'DevOps', 'Олена', 'pending', '2027-08-01', '2027-08-30', 20),   // 30 днів: вище межі
  req(3, 'DevOps', 'Марко', 'declined', '2027-09-01', '2027-09-05', 60),
  req(4, 'PM', '<b>x</b>', 'thinking', '2027-07-01', '2027-07-07', 5),
  req(5, 'constructor', 'Тест', 'approved', '2027-10-01', '2027-10-10', 3),
  req(6, 'constructor', 'Тест2', 'approved', '2027-11-01', '2027-11-05', 2),
];
storage.listRequests = function () { return data; };
storage.listRequestsLastHours = function (hours) {
  return data.filter(function (r) { return now - new Date(r.createdAt).getTime() <= hours * 3600 * 1000; });
};
config.DASHBOARD_TOKEN = TOKEN;
config.DASHBOARD_REFRESH_S = 5;
config.ALERT_MIN = 3;
config.ALERT_MAX = 21;

let passed = 0;
let failed = 0;
function check(text, ok) {
  if (ok) {
    passed++;
    console.log('  OK   ' + text);
  } else {
    failed++;
    console.log('  FAIL ' + text);
  }
}

async function main() {
  let server = http.createServer(function (rq, rs) {
    if (!dashboard.handle(rq, rs)) {
      rs.writeHead(404);
      rs.end('не знайдено');
    }
  });
  await new Promise(function (resolve) { server.listen(0, '127.0.0.1', resolve); });
  let base = 'http://127.0.0.1:' + server.address().port;

  console.log('Доступ:');
  let r = await fetch(base + '/dashboard');
  check('без токена → 401', r.status === 401);
  r = await fetch(base + '/dashboard?token=wrong');
  check('неправильний токен → 401', r.status === 401);
  r = await fetch(base + '/chart.png?role=DevOps');
  check('картинка без токена → 401', r.status === 401);
  r = await fetch(base + '/dashboard?token=' + TOKEN, { method: 'POST' });
  check('POST → 405', r.status === 405);

  console.log('Сторінка:');
  r = await fetch(base + '/dashboard?token=' + TOKEN);
  let html = await r.text();
  check('з токеном → 200', r.status === 200);
  check('тип text/html', (r.headers.get('content-type') || '').indexOf('text/html') === 0);
  check('заголовок Cache-Control: no-store', r.headers.get('cache-control') === 'no-store');
  check('заголовок Referrer-Policy: no-referrer', r.headers.get('referrer-policy') === 'no-referrer');
  check('є автооновлення (meta refresh)', html.indexOf('http-equiv="refresh"') !== -1);
  check('є картка ролі DevOps', html.indexOf('<div class="name">DevOps</div>') !== -1);
  check('остання заявка DevOps (30 дн.) помічена як тривала', html.indexOf('card high') !== -1 && html.indexOf('30 дн.') !== -1);
  check('є зведення (Середнє)', html.indexOf('Середнє') !== -1);
  check('є <img> графіка з токеном', html.indexOf('<img src="/chart.png?token=' + TOKEN) !== -1);
  check('для ролі з однією заявкою немає <img>', html.indexOf('role=PM') === -1);
  check('ім\'я з тегом екрановане', html.indexOf('&lt;b&gt;x&lt;/b&gt;') !== -1 && html.indexOf('<b>x</b>') === -1);
  check('роль constructor не ламає сторінку', html.indexOf('<div class="name">constructor</div>') !== -1);
  check('є таблиця останніх заявок', html.indexOf('Останні заявки') !== -1);

  console.log('Графік:');
  r = await fetch(base + '/chart.png?token=' + TOKEN + '&role=DevOps&hours=720');
  let bytes = Buffer.from(await r.arrayBuffer());
  check('графік → 200 image/png', r.status === 200 && (r.headers.get('content-type') || '') === 'image/png');
  check('підпис PNG', bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a');
  r = await fetch(base + '/chart.png?token=' + TOKEN + '&role=DevOps&hours=abc');
  check('hours=abc → 400', r.status === 400);
  r = await fetch(base + '/chart.png?token=' + TOKEN + '&role=DevOps&hours=9999');
  check('hours=9999 → 400', r.status === 400);
  r = await fetch(base + '/chart.png?token=' + TOKEN + '&hours=6');
  check('без role → 400', r.status === 400);
  r = await fetch(base + '/chart.png?token=' + TOKEN + '&role=PM&hours=720');
  check('одна заявка → 404', r.status === 404);
  r = await fetch(base + '/nothing');
  check('невідомий шлях → 404', r.status === 404);

  console.log('Без токена в налаштуваннях:');
  config.DASHBOARD_TOKEN = '';
  r = await fetch(base + '/dashboard?token=');
  check('дашборд вимкнено → 404', r.status === 404);

  server.close();
  console.log('Пройдено: ' + passed + ', помилок: ' + failed);
  if (failed > 0) {
    process.exit(1);
  }
}

main();