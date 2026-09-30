# Code Review — pr5-merge-readiness (iteration 1)

**Verdict:** `APPROVE` (с 8 Minor) · ревьюер — отдельный агент со свежим контекстом

Проверено: легитимные пути не блокируются (вход, регистрация, XHR-загрузки частей,
keepalive DELETE, service worker, iframe Telegram Web, Vite-прокси, Playwright, supertest);
старые WKWebView — сверка Origin с Host, nginx `Host $host`; ffprobe whitelist на реальных
mp4/mkv и HLS; ключи ru/ky; импортёров удалённых экспортов не осталось; эффекты повтора
в miniapp.tsx.

## Minor → исправлено в этой же итерации
- M1 старый черновик затирал КПД, сохранённый позже с сайта → черновик хранит `base`
  (текст, с которого начат), при расхождении отбрасывается. Тест.
- M2 ключ черновика без сотрудника → `kpd:draft:<userId>:<day>`. Тест на два аккаунта.
- M3 `unsubscribe()` → `false` без исключения не вёл к серверной отписке → ведёт. Тест.
- M4 тест не доказывал подключение `allowRequest` к серверу → тест адаптера, падает без строки.
  Комментарий про «каждый запрос» уточнён (engine.io спрашивает на рукопожатии).
- M5 `MINIAPP_URL` на проде — задан `https://ssi-dev.com/app` до merge.

## Minor → осознанно не правим
- M6 любая не-`ApiError` показывается как обрыв связи — на практике это и есть fetch/timeout.
- M7 Safari в локальной разработке через Vite-прокси сокета без Sec-Fetch-Site — только dev.
- M8 `enableCors(FRONTEND_ORIGIN)` для изменяющих запросов теперь не нужен — записано в MEMORY.
