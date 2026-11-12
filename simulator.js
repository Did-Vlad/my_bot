let config = require('./config');
let signal = require('./utils/signal');

// Тайм-аут: беремо HTTP_TIMEOUT_MS, а якщо його немає в config.js — https_timeout_ms
let TIMEOUT_MS = config.HTTP_TIMEOUT_MS || config.https_timeout_ms || 5000;

function sleep(ms) {
  return new Promise(function (resolve) {
    setTimeout(resolve, ms);
  });
}

async function sendReading(reading) {
  let response = await fetch(config.INGEST_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-api-key': config.INGEST_KEY },
    body: JSON.stringify(reading),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error('Бот відповів помилкою ' + response.status);
  }
  return await response.json();
}

// node simulator.js <інтервал, с> <кількість тактів, 0 — без кінця> <зерно, 0 — справжня випадковість>
async function main() {
  let seconds = Number(process.argv[2]) || 5;
  let ticks = Number(process.argv[3]) || 0;
  let seed = Number(process.argv[4]) || 0;
  let random = Math.random;
  if (seed !== 0) {
    random = signal.makeRandom(seed);
  }
  console.log('Симулятор запущено: інтервал ' + seconds + ' с. Зупинити — Ctrl+C.');
  let step = 0;
  while (ticks === 0 || step < ticks) {
    for (let sensor of signal.SENSORS) {
      let value = signal.generateValue(sensor, step, random);
      try {
        let answer = await sendReading({ sensor: sensor.name, value: value });
        console.log('#' + step, sensor.name, value, '→ збережено, id ' + answer.id);
      } catch (error) {
        console.error('#' + step, sensor.name, value, '→ не вдалося надіслати:', error.message);
      }
    }
    step = step + 1;
    await sleep(seconds * 1000);
  }
  console.log('Симулятор завершив роботу.');
}

main();