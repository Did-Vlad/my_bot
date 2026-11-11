// Сповіщення про аномалії: alert_min...alert_max days
const config = require('./config');
const broadcaster = require('./broadcast');

const day_ms = 24 * 60 * 60 * 1000;

// кількість днів у період відпустки обидві крайні дати включно
function periodDays(request) {
    const start = new Date(request.startDate);
    const end = new Date(request.endDate);
    return Math.round((end - start) / day_ms) + 1; 
}

function checkRequest(bot, request) {
    const days = periodDays(request);
    
    // Якщо кількість днів у межах норми — нічого не робимо
    if (days >= config.ALERT_MIN && days <= config.ALERT_MAX) {
        return; 
    }

    // Якщо це аномалія (занадто мало або занадто багато днів)
    let text = `ALERT! Аномалія: Заявка від ${request.name} (${request.role}) на ${days} днів.\nПричина: ${request.reason}\nДопустимо: від ${config.ALERT_MIN} до ${config.ALERT_MAX} днів.`;

    // Запускаємо розсилку у фоні для підписників теми 'alert'
    broadcaster.broadcast(bot, 'alert', text).catch(function (error) {
        console.error('Сповіщення про аномалію:', error.message);
    });
}

module.exports = { checkRequest, broadcaster };