// Датчики, які імітуємо: ролі з, значення - тривалість відпустки в заявці (днів)
let SENSORS = [
    { name: 'Розробник', base: 10, amplitude: 4, noise: 1 },
    { name: 'Тестувальник', base: 9, amplitude: 3, noise: 1 },
    { name: 'DevOps', base: 8, amplitude: 3, noise: 1 },
  ];
  
  let PERIOD = 12;           // тактів в одному «році» (один такт = один «місяць»)
  let ANOMALY_CHANCE = 0.03; // ймовірність аномалії на одному такті (3 %)
  let ANOMALY_SIZE = 12;     // на скільки днів стрибає значення при аномалії
  
  function makeRandom(seed) {
    let state = seed;
    return function () {
      state = (state * 1664525 + 1013904223) % 4294967296;
      return state / 4294967296;   // число від 0 (включно) до 1 (не включно)
    };
  }
  
  function generateValue(sensor, step, random) {
    let wave = sensor.amplitude * Math.sin(step / PERIOD * 2 * Math.PI);
    let noise = (random() - 0.5) * 2 * sensor.noise;
    let value = sensor.base + wave + noise;
    if (random() < ANOMALY_CHANCE) {
      let direction = 1;
      if (random() < 0.5) {
        direction = -1;
      }
      value = value + direction * ANOMALY_SIZE;
    }
    value = Math.round(value);   // відпустка — ціла кількість днів
    if (value < 0) {
      value = 0;                 // від'ємних днів не буває
    }
    return value;
  }
  
  module.exports = { SENSORS, PERIOD, ANOMALY_CHANCE, ANOMALY_SIZE, makeRandom, generateValue };