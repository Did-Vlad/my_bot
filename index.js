const { Telegraf, Markup} = require('telegraf');
const bot = new Telegraf('8745533068:AAEk-CGTGVBt9fYmRXDeBYhYeFpAlcoioA8');

//Кнопкове меню.
const mainMenu = Markup.keyboard([
    ['🎬 Найкраще за місяць', '📊 Статус'],
    ['❓ Допомога'],
]).resize();

//1. start - привітальне повідомлення яке зустрічає користувача + показ клавіатури.
bot.start((ctx) => {
    ctx.reply('Вітаю! Ласкаво прошу до Watcher, обери дію:', mainMenu);
});

//2. Progress - в майбутньому має виводити, прогрес перегляду
//фільма чи серіала, поки нічого не виводить так, як немає даних. 
bot.hears('📊 Статус', (ctx) => {
    ctx.reply('Поки що дані не підключені....');
});

//3. help - виводить достпупні команди з коротким описом їх.
bot.hears('❓ Допомога', (ctx) => {
    ctx.reply('Доступні команди:\n' +
    '/status - поточний стан\n' +
    '/topfilm - топ місяця\n' +
    '/f1 - календар GP F1\n'+
    '/my_watch - поточний прогрес\n' +
    '/help - ця підказка\n');
});

bot.command('help', (ctx) => {
    ctx.reply('Доступні команди:\n' +
    '/status - поточний стан\n' +
    '/topfilm - топ місяця\n' +
    '/f1 - календар GP F1\n'+
    '/my_watch - поточний прогрес\n' +
    '/help - ця підказка\n');
});

bot.command('my_watch', (ctx) => {
    ctx.reply('Тут буде прогрес перегляду фільму чи серіалу, та відстеження на якій серії ти зупинився')
});

bot.command('status', (ctx) => {
    ctx.reply('Поки що дані не підключені....');
}); 

bot.command('topfilm', (ctx) =>{
    ctx.reply('Тут буде топ фільмів/серіалів за місяць.');
});


bot.on('text', (ctx) =>{
    ctx.reply('Не розпізнав команду. Напишіть будь ласка /help, для більшої інформації!');
});

bot.launch();