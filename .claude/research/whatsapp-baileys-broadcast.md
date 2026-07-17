# Research — whatsapp-baileys-broadcast

**Timestamp:** 2026-06-29
**Task classification:** integration + new-module (WhatsApp-рассылка из бэкенда)
**Research triggered:** yes (новая внешняя интеграция + новая зависимость)

## Summary

Рассылку напоминаний в WhatsApp по кнопке в карточке поста делаем через **Baileys** —
неофициальную TS-библиотеку WhatsApp Web (WebSocket, multi-device). Пользователь
осознанно выбрал её вместо официального Meta Cloud API и вместо BSP-агрегатора Wazzup24
(который используется в соседнем проекте `sale_scout`). Главный риск — **бан номера за
массовую отправку**; митигируется анти-бан очередью (рандомные задержки, персонализация
текста, прогрев, health-monitor). Номер-отправитель — **+996990990295**, привязывается
один раз по QR.

## Current best practices (2026)

- **Multi-device pairing.** Baileys цепляется как второй клиент WhatsApp по QR или pairing-code;
  после привязки телефон постоянно онлайн держать не нужно. Сессия хранится на диске через
  `useMultiFileAuthState(folder)`.
- **Анти-бан — обязателен для любой рассылки.** ML WhatsApp в 2025–2026 банит по: одинаковый
  текст многим, роботизированный тайминг, получатели-«незнакомцы» (нет в контактах), низкий
  reply-ratio. Практики: рандомная задержка между сообщениями (gaussian jitter ~2–10 c),
  персонализация текста, прогрев нового номера (постепенный разгон), health-monitor с
  авто-паузой на 403/disconnect.
- **Нативный Broadcast List бесполезен** — доставляется только тем, у кого твой номер сохранён
  в контактах. Поэтому «рассылка» = цикл персональных 1:1 сообщений с троттлингом.
- **JID-формат.** Получатель = `<phone-без-плюса>@s.whatsapp.net` (для KG: `996XXXXXXXXX@s.whatsapp.net`).
  Перед отправкой желательно `sock.onWhatsApp(jid)` — проверить, что номер реально в WhatsApp.

## Ready-made solutions (libraries / tools)

### Candidate 1: baileys / @whiskeysockets/baileys (npm)
- **Maintenance:** активно поддерживается (релизы по май 2026). Требует Node ≥ 20 (у нас v22.19 — ок).
- **License:** MIT.
- **Pros:** без браузера/Chromium (~0.5 GB RAM экономии), TS-типы, multi-device, отправка текста/медиа,
  `onWhatsApp` проверка, события connection.update (QR, reconnect).
- **Cons:** неофициальная (нарушает ToS WhatsApp), ломается при изменении протокола WA, риск бана номера.
- **Fit:** high — единственный бесплатный self-hosted путь, совпадает с выбором пользователя.
- **Note:** имя пакета на установке проверить (`npm view baileys version` vs `@whiskeysockets/baileys`) —
  канон сместился на bare `baileys`; берём актуальный maintained.

### Candidate 2: baileys-antiban (middleware)
- Анти-бан обвязка (gaussian jitter, typing-симуляция, warm-up 7 дней, health-monitor). Stress-tested 1000 сообщений.
- **Fit:** medium — полезен как референс паттернов; тащить как зависимость не обязательно, ключевые
  приёмы (рандомная задержка + персонализация + cap + auto-pause) реализуются в ~60 строк своей очереди.
  Решение: **свою лёгкую очередь** (меньше зависимостей, полный контроль), приёмы — из этого референса.

### Отвергнуто
- **Meta Cloud API** — требует верификации бизнеса, миграции номера (теряется доступ в приложении), платный.
- **Wazzup24 (BSP)** — платная подписка; пользователь выбрал бесплатный self-hosted путь.
- **whatsapp-web.js** — тоже неофициальная, но тянет Puppeteer/Chromium (тяжелее Baileys). Не берём.

## Common pitfalls

- **Блокирующий HTTP-запрос.** С задержками 5–10 c × N аккаунтов синхронная отправка превысит таймаут.
  → рассылка асинхронная (fire-and-forget очередь), эндпоинт возвращает `{ queued: N }` сразу.
- **Глушение ошибок** (как в `sale_scout`: `.catch → {isSend:false}`, результат не проверяется).
  → у нас: если WA не подключён — эндпоинт сразу 503; пер-получательские ошибки логируются и
  попадают в счётчики `lastBroadcast` (видно через статус). Никаких молчаливых фолбэков.
- **Секреты/сессия в git.** → auth-папка Baileys в `.gitignore`; никаких токенов в коде (в `sale_scout`
  ключ Wazzup захардкожен — у нас всё через env/диск).
- **Одинаковый текст всем** = триггер бана. → персонализация по `fullName`/`username`.
- **Свежий номер + сразу много** = бан. → прогрев + дневной cap (env-тюнинг).

## Existing code in project

- `backend/src/accounts/accounts.service.ts:36` — `findAll()` отдаёт все аккаунты (есть `phone`, `isActive`, `fullName`).
- `backend/src/accounts/entities/account.entity.ts` — `phone` (+996, NOT NULL), `isActive`, `fullName`.
- `backend/src/common/phone.constants.ts` — `normalizePhone` (стрип пробелов/дефисов) + regex +996 (переиспользовать для JID).
- `backend/src/monitoring/monitoring.service.ts` — `MonitoringService` уже инжектит `AccountsService`; `post.postUrl` хранится.
- `backend/src/telegram/telegram-bot.service.ts` — прецедент: внешний клиент (grammY) в NestJS lifecycle,
  логика в отдельном сервисе с unit-тестами, обвязка без unit-теста **by design** — повторяем для Baileys.
- Frontend: `entities/monitoring/model/mutations.ts` (паттерн мутаций), `ui/monitored-post-card.tsx` (куда добавить кнопку),
  `pages/monitoring/ui/monitoring-page.tsx` (window.confirm для опасных действий — прецедент).

## Recommendation

**Подход:** adopt **Baileys** (bare `baileys`, актуальная версия) + **своя лёгкая анти-бан очередь**
(рандомная задержка, персонализация, cap, auto-pause). Обвязку сокета держим в `WhatsappService`
по образцу `TelegramBotService`; чистую логику (phone→JID, текст, планировщик задержек) выносим в
тестируемые юниты.

**Почему:** единственный бесплатный self-hosted путь; совпадает с выбором пользователя; ложится в
существующие паттерны проекта (внешний клиент в NestJS lifecycle, мутации в entity-слое).

**Не делаем:** Cloud API, Wazzup, whatsapp-web.js, нативный Broadcast List, тяжёлый job-движок
(достаточно in-memory очереди + счётчиков `lastBroadcast`).

## Sources

- https://www.npmjs.com/package/baileys
- https://github.com/whiskeysockets/Baileys
- https://github.com/kobie3717/baileys-antiban
- https://chatarmin.com/en/blog/whats-app-messaging-limits
