// Перевірка розсилки й сповіщення без telegram.
const broadcast = require("./broadcast");
const alerts = require("./alerts");
const storage = require("./storage");

storage.loadData();

const received = [];
const alertTexts = [];

// Допоміжна функція затримки (якщо використовується у тестах)
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// "Несправжній бот" користувач 3 - заблокував бота, у 5 - помилка мережі
const fakeBot = {
    telegram: {
        sendMessage: async (userId, text) => {
            if (userId === 3) {
                const blocked = new Error('Forbidden: bot was bloked by user');
                blocked.code = 403;
                return Promise.reject(blocked);
            }
            if (userId === 5) {
                return Promise.reject(new Error('мережа недоступна'));
            }
            received.push(userId);
            if (String(text).startsWith('ALERT!:')) {
                alertTexts.push(text);
            }
            return Promise.resolve();
        }
    }
};

async function main() {
    // 1. Розсилка новин
    for (const userId of [1, 2, 3, 4, 5]) {
        storage.addSubscriber('News', userId);
    }
    
    const started = Date.now();
    const result = await broadcast.broadcast(fakeBot, 'News', 'ALERT!: тестова розсилка');
    const elapsed = Date.now() - started;
    
    console.log('Доставлено', result.delivered, '| помилок:', result.failed, '| час (мс):', elapsed);
    console.log('Результат розсилки:', result);
    console.log('Підписники після розсилки:', storage.listSubscribers('News'));
    console.log('Розсилка тривала не менше 200 мс:', elapsed >= 200);

    for (const userId of [1, 2, 3, 4, 5]) {
        storage.removeSubscriber('News', userId);
    }

    // 2. Сповіщення про аномалію
    received.length = 0;
    storage.addSubscriber('alert', 1);
    storage.addSubscriber('alert', 2);

    const base = { name: 'Олег Тестовий', role: 'Розробник', reason: 'Тест' };
    alerts.checkRequest(fakeBot, { ...base, startDate: '2030-07-01', endDate: '2030-07-30' }); // 30 днів: сповіщення
    alerts.checkRequest(fakeBot, { ...base, startDate: '2030-08-01', endDate: '2030-08-05' }); // 5 днів: тиша

    await sleep(400); // розсилка йде у фоні, трохи чекаємо

    console.log('Сповіщення про аномалію отримали:', received);
    console.log('Кількість сповіщень (очікується 2):', alertTexts.length);
    if (alertTexts[0]) {
        console.log('Текст сповіщення:\n' + alertTexts[0]);
    }

    storage.removeSubscriber('alert', 1);
    storage.removeSubscriber('alert', 2);
}

main();