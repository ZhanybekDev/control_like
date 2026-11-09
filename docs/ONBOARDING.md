# Онбординг: от чистой машины до работающего приложения

Читается один раз, целиком, перед первым коммитом. Всё, что здесь написано, проверено на живой машине — включая грабли, на которые уже наступали.

---

## 1. Что нужно поставить

| | Версия | Проверка |
|---|---|---|
| Node.js | 22.x | `node -v` |
| PostgreSQL | 17 или 18 | `psql --version` |
| Git | любая свежая | `git --version` |
| Docker | только для деплоя | `docker -v` |

## 2. Запуск за десять минут

```bash
git clone https://github.com/ZhanybekDev/control_like.git
cd control_like
```

**База.** Локально — brew-сервис, слушает `localhost:5432`:

```bash
lsof -iTCP:5432 -sTCP:LISTEN -P -n || brew services start postgresql@18
createdb -U postgres control_like    # если базы ещё нет
```

**Переменные окружения.** `.env` не в git — их два, для бэкенда и фронтенда:

```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
```

Открой `backend/.env` и заполни минимум: `DB_*`, `JWT_SECRET` (любая длинная случайная строка). Остальное — по разделу 4.

**Зависимости и схема:**

```bash
cd backend  && npm install && npm run migration:run
cd ../frontend && npm install
```

**Запуск** — два сервера, каждый в своём терминале:

```bash
cd backend  && npm run start:dev   # :8000, nest --watch, компиляция ~10 секунд
cd frontend && npm run dev         # :5175, vite
```

Открой http://localhost:5175 — заголовок вкладки `SSI`.

**Проверка, что всё живо** (не «запустилось», а именно работает — Vite проксирует `/api` на бэкенд, так что маршрут проходит обе половины):

```bash
curl -s http://localhost:5175/api/health                                      # {"status":"ok",...}
curl -s -o /dev/null -w '%{http_code}\n' http://localhost:5175/api/accounts   # 401 — гард на месте
```

## 3. Четверо граблей, на которые наступают все

### Telegram-токен конфликтует с продом

Прод (`ssi-dev.com`) поллит Telegram тем же токеном. Telegram допускает **один** `getUpdates` на токен: второй инстанс получает `409 Conflict`, и grammY роняет **весь** процесс NestJS, а не только бота.

```
GrammyError: Call to 'getUpdates' failed! (409: Conflict: terminated by other getUpdates request...)
```

У проекта **два бота**: боевой **`@ssi_gp_kg_bot`** (его токеном круглосуточно поллит прод) и тестовый **`@notify_test11_bot`** — для локальной работы. Локально в `.env` стоит токен тестового, и это правильно.

**Боевой токен локально не ставить никогда.** Telegram допускает один `getUpdates` на токен: второй поллер получит `409 Conflict`, а grammY на этой ошибке роняет **весь процесс NestJS**, не только бота — то есть положит и локальный бэкенд, и работу бота у сотрудников.

Не уверен, какой токен перед тобой — спроси у самого Telegram:

```bash
curl -s "https://api.telegram.org/bot<токен>/getMe" | python3 -m json.tool
```

`notify_test11_bot` — тестовый, можно. `ssi_gp_kg_bot` — боевой, нельзя.

Токен можно и вовсе оставить пустым: в логе будет штатное `TELEGRAM_BOT_TOKEN is not set — Telegram bot is disabled.` (предусмотренная ветка кода). Ценой станут только команды бота и Mini App; вся веб-часть работает.

### `pkill` не убивает процессы — в пути кириллица

`pkill -f '...ССИ/...'` не срабатывает: кириллица в пути ломает совпадение, процесс выживает, а следующий старт падает с `EADDRINUSE`. Только по PID:

```bash
lsof -iTCP:8000 -sTCP:LISTEN -P -n   # найти PID
kill -9 <pid>
```

Убивать нужно **родительский** `nest start --watch`, а не упавшего потомка: watcher переживает падение приложения и не перечитывает `.env`. После правки переменных перезапуск обязателен.

### Пустой вывод команды ≠ успешный старт

Серверы запускают в фоне с редиректом в лог. Отсутствие вывода означает только то, что вывод ушёл в файл. Читай `/tmp/backend.log`: ожидаемый финал — `Nest application successfully started` плюс предупреждения об отключённых боте и WhatsApp.

### `strictPort` у фронтенда

Vite настроен на `5175` со `strictPort: true`: занятый порт даёт ошибку, а не молчаливый переезд на соседний. Это сделано специально — «фронт открылся, но не на том порту, и прокси не работает» отлаживается дольше, чем честная ошибка.

## 4. Переменные окружения по назначению

`backend/.env`, полный список с комментариями — в `backend/.env.example`.

| Группа | Переменные | Обязательно? |
|---|---|---|
| Сервер | `PORT`, `NODE_ENV`, `FRONTEND_ORIGIN` | да |
| Аутентификация | `JWT_SECRET`, `JWT_EXPIRES_IN` | да |
| База | `DB_HOST`, `DB_PORT`, `DB_USERNAME`, `DB_PASSWORD`, `DB_DATABASE` | да |
| Временные хеши загрузок | `REDIS_URL` (host: `redis://localhost:56379`, compose: `redis://redis:6379`) | для загрузки файлов |
| Instagram | `INSTAGRAM_SESSIONID`, `INSTAGRAM_CSRFTOKEN`, `INSTAGRAM_DS_USER_ID`, `INSTAGRAM_MID`, `INSTAGRAM_IG_DID`, `INSTAGRAM_DATR`, `INSTAGRAM_RUR`, `INSTAGRAM_DPR`, `INSTAGRAM_CRED_KEY` | только для проверки подписок, автовхода и скрапера Reels (а `INSTAGRAM_CRED_KEY` — ещё и для токена официального API) |
| Telegram | `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME`, `TELEGRAM_ALLOWED_IDS`, `TELEGRAM_ALLOWED_USERNAMES`, `TELEGRAM_ALLOWED_GROUP_IDS` | локально оставить пустым |
| WhatsApp | `WHATSAPP_ENABLED` и остальные `WHATSAPP_*` | legacy, `false` |
| Учёт дня | `ATTENDANCE_MINIAPP_URL`, `OFFICE_IP`, `WORKDAY_START`, `WORKDAY_END`, `AUTO_CLOSE_HOURS`, `ATTENDANCE_PHOTO_DIR` | `ATTENDANCE_PHOTO_DIR` — обязательно локально |

`frontend/.env` — две строки: `VITE_API_BASE_URL=/api` и `VITE_API_PROXY_TARGET=http://localhost:8000`.

## 5. Как войти в приложение

**Логина по имени пользователя нет.** Вход — номер Кыргызстана `+996 (XXX) XX-XX-XX` и пароль; номер должен быть ровно у одной действующей карточки. Номера живых аккаунтов:

```bash
psql -U postgres -h localhost -d control_like \
  -c 'SELECT username, phone FROM account WHERE "isActive" ORDER BY phone;'
```

Пароли — bcrypt-хэши в таблице `"user"` (в кавычках: `user` — зарезервированное слово). Подобрать нельзя; для полного прохода нужен реальный пароль сотрудника. Без него доказательства «работает» — `/api/health` = 200 и `/api/accounts` = 401.

## 6. Ежедневная работа

```bash
# бэкенд                          # фронтенд
cd backend                        cd frontend
npm run start:dev                 npm run dev
npm run lint                      npm run lint
npm run test                      npm run test
npm run build                     npm run build
```

**Перед тем как объявить задачу готовой — все шесть команд зелёные.** Не «в целом работает», а зелёные.

### Ветки и MR

```bash
git checkout dev && git pull --ff-only origin dev
git checkout -b feature/что-делаем
# ... работа, маленькие коммиты ...
git push -u origin feature/что-делаем
```

Один MR — одна тема. MR открывается в `dev`, не в `main`. Подробности — `.claude/rules/git-branch.md`.

## 7. Правила, которые здесь действительно соблюдают

Полностью — в `CLAUDE.md` и `.claude/rules/`. Три, о которые спотыкаются чаще всего:

1. **Финальная версия сразу.** Никаких `TODO`, заглушек и «потом доделаем» в коммите. Не получается закончить кусок — не начинай его, заведи отдельную задачу.
2. **Без молчаливых фолбэков** (`.claude/rules/no-fallbacks.md`). Не подставляй значение по умолчанию вместо отсутствующих данных, не глуши исключение. Падать надо явно и с внятным текстом — спрятанная проблема всплывёт через неделю в проде.
3. **Комментарий объясняет «почему», а не «что».** Что делает код — видно из кода. В комментарий идёт причина неочевидного решения, ловушка или ссылка на внешний контекст.

Интерфейс — только по-русски, текст русскими литералами прямо в компонентах: i18n из проекта удалён сознательно.

## 8. Куда смотреть дальше

| Документ | О чём |
|---|---|
| [`ARCHITECTURE.md`](ARCHITECTURE.md) | Карта модулей, схема данных, аутентификация, известные несоответствия |
| [`ROLES.md`](ROLES.md) | Права и роли, чем роль отличается от должности, как добавить новое право |
| [`GITHUB-ACCESS.md`](GITHUB-ACCESS.md) | Доступ к репозиторию |
| `../STRUCTURE.md` | Карта файлов и папок |
| `../MEMORY.md` | Живой контекст: принятые решения, известные проблемы |
| `../TESTING-SKILL.md` | Регламент тестирования |

## 9. Первое задание

Сделай сквозной проход и убедись, что понял систему:

1. Подними оба сервера, дождись `Nest application successfully started`.
2. Проверь `/api/health` = 200 и `/api/accounts` = 401 через прокси фронтенда.
3. Открой http://localhost:5175 и посмотри, какие пункты меню видны без входа.
4. Прочитай [`ROLES.md`](ROLES.md) и найди в коде, каким правом закрыт `GET /api/fund/settings`.
5. Ответь себе на вопрос: чем роль «Кадровик» отличается от должности «Кадровик» и почему первая влияет на доступ, а вторая — нет.

Если пятый пункт вызвал заминку — перечитай второй раздел `ROLES.md`, это самая частая путаница в проекте.
