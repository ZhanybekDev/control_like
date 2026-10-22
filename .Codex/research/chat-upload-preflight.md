# Предварительная дедупликация вложений — 2026-10-22

Проверены текущий код и первичные источники. Exa/Context7 в этой сессии недоступны.

- Web Crypto digest: штатный API, но читает вход целиком; для 200 МБ не подходит.
  https://developer.mozilla.org/en-US/docs/Web/API/SubtleCrypto/digest
- @noble/hashes: потоковый SHA-256, TypeScript, без WASM и зависимостей; уже был
  транзитивно в проекте. npm registry: стабильная 2.4.0, Node >=20.19 совместим.
  Выбран прямой импорт sha256.create в отдельном Worker, чанки по 2 МБ.
  https://github.com/paulmillr/noble-hashes
- hash-wasm 4.12.0: потоковый SHA-256, быстрый WASM, но добавляет иной runtime.
  Для текущего лимита и минимальной доработки преимущества не требуются.
  https://github.com/Daninet/hash-wasm

Переиспользуем chat_attachment.sourceSha256/fileId, существующий multipart,
обработку и уникальность chat_file(kind,sha256). Поиск готового результата
ограничен своими черновиками и живыми сообщениями доступных кабинету комнат.
Хеш не даёт прав. Разная длительность hit/miss допустима; искусственных задержек нет.
Ни новая таблица, ни challenge, ни версия обработки не нужны по согласованию.


## Уточнение пользователя: временный хеш в Redis — 2026-10-22

Exa/Context7 отсутствуют; проверены npm registry и официальные первичные источники.
Выбран @redis/client 6.3.0 (Node >=20, без runtime-зависимостей) вместо полного redis
с дополнительными модулями. ioredis потребовал бы другую библиотеку без преимуществ
для GET/SET EX/условного DEL; самостоятельный RESP-клиент не нужен.
Redis official image 8.10.2-alpine закреплён одинаково для dev/prod/CI.

- https://redis.io/docs/latest/develop/clients/nodejs/produsage/
- https://github.com/redis/node-redis/blob/master/docs/command-options.md
- https://github.com/redis/node-redis/blob/master/docs/client-configuration.md
- https://raw.githubusercontent.com/docker-library/official-images/master/library/redis

Ключ на userId+uploadId, TTL 24 часа, в том числе явное sha256:null для старого
клиента. Отсутствие записи — 410, сбой Redis — 503, без пропуска проверки. Записи
читаются без продления TTL. Token поколения + условный Lua DEL не позволяют поздней
очистке удалить новую загрузку. Offline queue отключена, команды ограничены 2 сек.
Готовые файлы и подтверждённые повторы complete от Redis не зависят. Очистка после
COMMIT не отменяет подтверждённый результат при сбое Redis, ошибка логируется,
TTL ограничивает срок хранения. При первоначальной выкатке уже начатые старой версией
загрузки без Redis-состояния потребуется выбрать заново; готовые вложения сохранены.
Новая колонка и миграция отменены, локально применённая миграция удаляется только
из своих тестовых БД после проверки, что это последняя миграция.
