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

const userStates = new Map();
//Команда запуску діалогу 
bot.command('registered', (ctx) =>{
    userStates.set (ctx.from.id, {step: 'ask_title'});
    ctx.reply ('Що дивишся зараз ?')
});

//Вихід у будь-який момент
bot.command('cancel', (ctx) =>{
    userStates.delete(ctx.from.id);
    ctx.reply('Діалог скасовано');
});

//Команда для отримання chat id користувача
bot.command('my_id', (ctx) =>{
    ctx.reply(`Твій chat id: ${ctx.chat.id}`);
});


bot.on('text', (ctx) =>{
    const state = userStates.get(ctx.from.id);

    if (!state){
        ctx.reply('Не розпзнав команду, напишіть /help');
    return;
    }
    //користувач обирає, що записати: фільм чи серіал
    if (state.step === 'ask_title') {
    state.title = ctx.message.text;
    state.step = 'ask_type';
    ctx.reply('Це фільм чи серіал?');
    return;
    }
    //якщо фільм:
    if (state.step === 'ask_type'){
        const answer = ctx.message.text.toLowerCase().trim();
        const isFilm = answer === 'фільм' || answer === 'film' || answer === '/film';
    if (isFilm) {
        state.type = 'film';
        state.step =' ask_time';
        ctx.reply('На якому часі зупинився?');
    }else{
        state.type = 'series';
        state.step = 'ask_season';
        ctx.reply('На якому сезоні?');
    }
    if (answer === 'фільм'){
        state.type = 'film';
        state.step = 'ask_time';
        ctx.reply('На якому часі зупинився');
    } else {
        //якщо серіал :
        state.type = 'series';
        state.step = 'ask_season';
        ctx.reply('На якому сезоні?');
    }
    return;

    }
//якщо серіал, крок 1 - сезон: :
    if (state.step === 'ask_season') {
        state.season = ctx.message.text;
        state.step = 'ask_episode';
        ctx.reply('На якій серії?');
    return;
    }
//якщо серіал, крок 2 -серія:
    if (state.step === 'ask_episode') {
        state.episode = ctx.message.text;
        state.step = 'ask_time';
        ctx.reply('На якому часі зупинився');
    return;
    }
    
    if (state.step === 'ask_time'){
        state.time = ctx.message.text;
        userStates.delete (ctx.from.id);
    }
//повідомлення про збереження станів перегляду
    if (state.step === 'film') {
        ctx.reply(`Записав: ${state.title} — зупинився на ${state.time}. Готово!`); 
     } else{
        ctx.reply (`Записав: ${state.title}, - ${state.season} сезон,  ${state.episode} серія - ${state.time}. Готово!`); 
    }
});

bot.launch();