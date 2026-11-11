//Сповіщення про аномалії: alert_min...alert_max days
const config = require('./config');
const {fortPeriod} = require('./utils/format');
const broadcaster = require('./broadcast');

const day_ms = 24*60*60*1000;

//кількість днів у період відпустки обидві крайні дати включно
function periodDays(request){
    const start = new Date(request.startDate);
    const end = new Date(request.endDate);
    return Math.round((end - start)/day_ms) + 1 ; 
}

function checkRequest(request){
    const days = periodDays(request);
    if (days >= config.ALERT_MIN && days <= config.ALERT_MAX) {
     return true; //тільки в межех норм надається відпуска 
    }
}

module.exports = { checkRequest, broadcaster };