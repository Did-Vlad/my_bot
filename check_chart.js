// Точки - умовні заявки на відпустку:
// час подання і тривалість у днях фіксовані, щоб результат був однаковий.
let fs = require('fs');
let path = require('path');
let chart = require('./utils/chart');

let seed = 42; // простий генератор з зерном: числа завжди однакові
function random() { 
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
}

let start = Date.parse('2026-11-05T08:00:00.000Z');
let points = [];
for (let step = 0; step < 72; step++) {
  let wave = Math.sin(step / 72 * Math.PI * 2) * 6; // повільна «хвиля»
  let value = 14 + wave + (random() - 0.5) * 6;
  if (step === 30) {
    value = 28;  // аномалія довгої відпустки
  }
  points.push({ time: start + step * 5 * 60 * 1000, value: value });
}

let image = chart.chartToPng(points, { min: 3, max: 21 });
let file = path.join(__dirname, 'chart_check.png');
fs.writeFileSync(file, image);

let signatureHex = [];
for (let i = 0; i < 8; i++) {
  signatureHex.push(image[i].toString(16).padStart(2, '0'));
}
console.log('Точок на графіку:', points.length);
console.log('Підпис PNG:', signatureHex.join(' '));
console.log('Розмір зображення:', image.readUInt32BE(16) + '×' + image.readUInt32BE(20), 'пікселів');
console.log('Файл записано:', file);
console.log('Міні-діаграма:', chart.sparkline(chart.downsample(points, 30).map(function (p) { return p.value; })));