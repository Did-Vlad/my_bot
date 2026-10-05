# WatchTrack Bot

BOT_TOKEN = 8745533068:AAEk-CGTGVBt9fYmRXDeBYhYeFpAlcoioA8

Telegram-бот на Node.js (Telegraf) для обліку перегляду фільмів/серіалів і нагадувань про Гран-прі F1.

## Встановлення

```bash
git clone https://github.com/твій-нік/watchtrack-bot.git
cd watchtrack-bot
npm install
```
Створи файл `.env` і додай токен бота (отримати у [@BotFather](https://t.me/BotFather)):

## Запуск

```bash
node bot.js
```

## Команди

| Команда | Опис |
|---|---|
| `/start` | Привітання + кнопкове меню |
| `/topfilm` | Топ фільмів/серіалів за місяць |
| `/my_watch` | Поточний прогрес перегляду |
| `/status` | Поточний стан |
| `/help` | Список усіх команд |

Основні команди продубльовані кнопками в меню.

## Стек
- [Telegraf](https://telegraf.js.org/) — Telegram Bot API
- [dotenv](https://www.npmjs.com/package/dotenv) — змінні середовища
