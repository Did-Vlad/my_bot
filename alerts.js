const config = require('./config');
const broadcaster = require('./broadcast');

const day_ms = 24 * 60 * 60 * 1000;

function periodDays(request) {
    const start = new Date(request.startDate);
    const end = new Date(request.endDate);
    return Math.round((end - start) / day_ms) + 1; 
}

function checkRequest(bot, request) {
    const days = periodDays(request);
    
    // Якщо тривалість у межах норм — нічого не робимо
    if (days >= config.ALERT_MIN && days <= config.ALERT_MAX) {
        return; 
    }

    // Якщо значення поза межами (аномалія) — формуємо текст і розсилаємо підписникам теми 'alert'
    let text = `ALERT! Аномалія: Заявка від ${request.name} (${request.role}) на ${days} днів.\nПричина: ${request.reason}\nДопустимо: від ${config.ALERT_MIN} до ${config.ALERT_MAX} днів.`;

    broadcaster.broadcast(bot, 'alert', text).catch(function (error) {
        console.error('Сповіщення про аномалію:', error.message);
    });
}

module.exports = { checkRequest, broadcaster };