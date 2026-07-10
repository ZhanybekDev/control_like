# Дизайн: команда `/comments` в Telegram-группе — тег не оставивших комментарий

**Дата:** 2026-07-10
**Статус:** утверждается
**Автор:** Claude Code

## Проблема

Есть Telegram-группа, где состоят все сотрудники (у каждого публичный `@username` в TG).
Бота добавляют в эту группу. Нужна команда, которая по ссылке на пост Instagram
**отмечает (пингует) тех сотрудников, кто не оставил комментарий** под постом, с
просьбой прокомментировать.

Ограничения, заданные пользователем:
- Проверяем **комментарии** (не лайки).
- Данные берём из **уже сохранённого снимка** (`monitored_post.comments`), **без
  живого запроса в Instagram** — «без обновления контента».
- Тег должен быть настоящим (`@tg_login` → уведомление в TG), значит нужна связь
  Instagram-аккаунт → Telegram-@username.

## Не-цели (YAGNI)

- Не добавляем живую подгрузку/refresh комментариев по команде бота.
- Не создаём пост в мониторинге по команде бота (пост должен быть добавлен и
  обновлён заранее через веб).
- Не трогаем логику проверки лайков (`/check`) и веб-мониторинг, кроме добавления
  нового поля к аккаунту.

## Решение

### 1. Модель данных

`Account` получает поле:

```ts
// Telegram @username сотрудника, для тега в группе. null = не задан.
// Хранится нормализованно: без ведущего '@', lowercase (TG-логины
// регистронезависимы).
@Column({ type: 'varchar', nullable: true })
telegramUsername: string | null;
```

- Миграция `AddAccountTelegramUsername<timestamp>`: `ADD COLUMN ... NULL`, без
  backfill (заполняется вручную).
- Нормализация в общем хелпере `src/common/telegram.constants.ts`:
  `TELEGRAM_USERNAME_REGEX` (`^[a-zA-Z0-9_]{5,32}$` — правила Telegram) +
  `normalizeTelegramUsername(raw)` (стрипает ведущий `@`, trim, lowercase).
- Заполнение:
  - **Веб:** опциональное поле «Telegram @username» в формах добавления и
    редактирования аккаунта. Валидация зеркалит backend-regex.
  - **Бот:** `/add <ig_username> <phone> [@tg_username]` — опциональный 3-й
    аргумент. `/list` показывает TG-логин, если задан.

### 2. Backend-логика

Новый метод в `MonitoringService`:

```ts
async getNonCommenters(postUrl: string): Promise<NonCommentersResult>;
```

Форма результата:

```ts
export interface NonCommenterAccount {
  username: string;              // Instagram-логин
  fullName: string | null;
  telegramUsername: string | null;
}

export interface NonCommentersResult {
  postUrl: string;
  found: boolean;                // пост найден в мониторинге
  snapshotEmpty: boolean;        // снимок комментариев пуст/не собирался
  everyoneCommented: boolean;    // все активные аккаунты прокомментировали
  nonCommenters: NonCommenterAccount[];
}
```

Логика:
1. `extractShortcode(postUrl)` → если не распарсился, доменная ошибка «не ссылка
   на пост».
2. Найти `MonitoredPost` по `shortcode`. Не найден → `found: false`.
3. Взять активные аккаунты (`accounts.findAll()` → `isActive`).
4. Снимок `post.comments` → множество IG-логинов комментаторов (lowercase).
   Пустой снимок → `snapshotEmpty: true` (пост ни разу не обновлялся в вебе).
5. `nonCommenters` = активные аккаунты, чьего username нет в множестве
   комментаторов. Все прокомментировали → `everyoneCommented: true`.

Это переносит на backend логику, которая сейчас продублирована на фронте
(`CopyNonCommentersButton`); фронт сможет переиспользовать позже (в рамках этой
задачи фронт не трогаем сверх поля аккаунта).

**NO FALLBACKS:** аккаунты без `telegramUsername` не выкидываются молча — они
попадают в результат с `telegramUsername: null`, бот покажет их отдельной строкой.

### 3. Команда бота `/comments <url>`

`TelegramCommandsService.handleComments(arg): Promise<string>`:
- пустой аргумент → подсказка использования;
- URL не похож на пост Instagram → сообщение об ошибке (тот же
  `INSTAGRAM_POST_URL_REGEX`);
- вызывает `monitoring.getNonCommenters(url)`;
- форматирует ответ (`telegram.formatter.ts → formatNonCommenters`):

Пост не в мониторинге:
```
⚠️ Пост не отслеживается. Добавьте его в мониторинге и нажмите «Обновить», потом повторите.
```

Снимок пуст:
```
⚠️ По этому посту ещё нет данных о комментариях. Обновите пост в мониторинге и повторите.
```

Все прокомментировали:
```
✅ Все активные аккаунты оставили комментарий под постом.
```

Есть не прокомментировавшие:
```
🔔 Не оставили комментарий под постом:
<ссылка>

@tg_login1 @tg_login2 @tg_login3

⚠️ Без Telegram-логина: Иван Иванов (@ig_login), Пётр Петров (@ig_login2)

Просьба оставить комментарий 🙏
```
- аккаунты с `telegramUsername` → строка тегов `@...` (Telegram пингует
  участников группы по публичному @username);
- аккаунты без него → строка «Без Telegram-логина» с ФИО + @ig (если ФИО нет —
  только @ig);
- секции показываются только если непустые.

Тег реализуется **обычным текстом `@username`** — Telegram сам делает из него
mention и уведомляет участника группы. Никаких новых зависимостей и entities
(`text_mention` с числовым id не нужен, т.к. у всех есть публичный @username).

### 4. Доступ и работа в группе

Текущий глобальный `bot.use` middleware отвечает «⛔ Нет доступа» на **любой**
апдейт от не-whitelist пользователя в **любом** чате. В группе это спам-реакция на
каждое сообщение каждого сотрудника — недопустимо.

Переделка авторизации на **уровень команд**:
- новый конфиг `TELEGRAM_ALLOWED_GROUP_IDS` (CSV chat-id разрешённых групп);
- убираем глобальный «отбойник» на все апдейты; вводим два guard-хелпера:
  - `requirePrivateWhitelisted(ctx)` — команда только в личке и только для
    `TELEGRAM_ALLOWED_IDS`;
  - `requireAllowedGroup(ctx)` — команда в группе из `TELEGRAM_ALLOWED_GROUP_IDS`
    (доступна любому участнику — это сотрудники);
- сопоставление команд:
  - `/add /remove /list /check` → `requirePrivateWhitelisted` (управление, как
    сейчас, только приватно и по user-whitelist);
  - `/comments` → `requireAllowedGroup` (плюс, для удобства, работает и в личке
    whitelisted-пользователя);
  - `/start /help` → доступны в личке whitelisted-пользователю; в группе молчим.
- на не-командные сообщения в группе бот **не реагирует вообще** (никаких
  «нет доступа»).

Отклонённый вызов команды отвечает «⛔ Нет доступа» **только** на явную команду,
не на болтовню.

## Компоненты и границы

| Юнит | Ответственность | Зависит от |
|---|---|---|
| `Account.telegramUsername` + миграция | хранение TG-логина | TypeORM |
| `telegram.constants.ts` | regex + нормализация TG-логина | — |
| `AccountsService` create/update | принять/нормализовать `telegramUsername` | telegram.constants |
| `MonitoringService.getNonCommenters` | вычислить не прокомментировавших из снимка | AccountsService, MonitoredPost repo |
| `TelegramCommandsService.handleComments` | распарсить URL, вызвать сервис, отдать текст | MonitoringService, formatter |
| `telegram.formatter.formatNonCommenters` | собрать текст сообщения | — |
| `TelegramBotService` (auth + роутинг) | guard'ы команд, group whitelist | ConfigService, CommandsService |

`TelegramModule` начнёт импортировать `MonitoringModule` (нужен
`MonitoringService`). Проверить отсутствие циклической зависимости; при
необходимости — `forwardRef`.

## Обработка ошибок

- URL не парсится / не IG-пост → понятное сообщение бота, не исключение наружу.
- Пост не в мониторинге → `found:false` → сообщение-подсказка.
- Снимок пуст → `snapshotEmpty:true` → сообщение-подсказка (не выдаём пустоту за
  «все прокомментировали»).
- Невалидный `telegramUsername` в `/add`/вебе → 400/сообщение об ошибке валидации
  (regex), аккаунт не сохраняется с мусором.

## Тесты

Backend (Jest):
- `telegram.constants.spec` — нормализация (`@Ivan` → `ivan`, пробелы), regex
  (валид/невалид длины и символов).
- `accounts.service.spec` — create/update принимает и нормализует
  `telegramUsername`; невалидный → ошибка.
- `monitoring.service.spec` — `getNonCommenters`: пост не найден; снимок пуст;
  часть не прокомментировала (учёт только активных); все прокомментировали.
- `telegram-commands.service.spec` — `handleComments`: пустой arg; кривой URL;
  пост не найден; снимок пуст; есть не прокомментировавшие (тег + секция «без
  Telegram»); `/add` с TG-аргументом.

Живой прогон (после того как пользователь даст токен и id группы) — вне этой
сессии кода: добавить бота в группу, `/comments <url>` по отслеживаемому посту.

## Гейты

`cd backend && npm run lint && npm run build && npm run test` — зелёные.
`cd frontend && npm run lint && npm run build && npm run test` — зелёные
(меняется только форма аккаунта + валидатор).

## Открытые вопросы

Нет. Все развилки сняты с пользователем:
- проверяем комментарии; тег через новое поле `telegramUsername`; данные из
  снимка; команда `/comments`; заполнение TG в вебе и через `/add`.
