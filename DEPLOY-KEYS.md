# Какие доступы и ключи нужны для CI/CD

Как устроены релизы — [`docs/RELEASE.md`](docs/RELEASE.md). Коротко: тег `1.2.3` → CI → образы в GHCR →
раннер на сервере делает `docker compose pull && up`. Все файлы уже в репо, не хватает только того, что ниже.

## GitHub Secrets — не нужны

Заводить ничего не надо. Образы пишутся в GHCR и читаются оттуда встроенным `GITHUB_TOKEN`.
К серверу GitHub не подключается: раннер сам ходит к GitHub изнутри сервера, поэтому SSH-ключей
и адреса сервера в Secrets нет.

## Что нужно получить

| # | Что | У кого | Зачем | Куда кладётся |
|---|-----|--------|-------|---------------|
| 1 | **Токен регистрации self-hosted раннера** (одноразовый, живёт час) или роль Admin в `ZhanybekDev/control_like` | Владелец репо `ZhanybekDev`: Settings → Actions → Runners → New self-hosted runner | Без раннера job `Deploy` висит в очереди, выкатки нет | Вводится один раз в `./config.sh` на сервере, в репо и в Secrets не хранится |
| 2 | **SSH-доступ к серверу** `mak@10.80.10.128` / Tailscale `100.112.211.42` (пароль `mak` для `ssh-copy-id` или ключ мака в `authorized_keys`) | Владелец сервера | Поставить раннер; ручной `./deploy.sh` | `~/.ssh/authorized_keys` на сервере |
| 3 | **GitHub PAT (classic) со scope `read:packages`** | Любой, у кого есть доступ к репо | Только для ручного `./deploy.sh` (для Actions не нужен) | Один раз на сервере: `docker login ghcr.io -u <логин>`, пароль — токен |

После пунктов 1–2 раннер ставится под пользователем `mak` с меткой `control-like` (шаги — `docs/RELEASE.md`).

## Секреты приложения — в `~/control_like/.env` на сервере

Не в GitHub. Сейчас на сервере уже лежат: `JWT_SECRET`, `DB_PASSWORD`, `INSTAGRAM_*`, `INSTAGRAM_CRED_KEY`,
`TELEGRAM_BOT_TOKEN`. `APP_VERSION` выкатка пишет сама.

Когда в `main` приедет чат кабинетов (PR #5), до первого релиза с ним в серверный `.env` нужно добавить:

| Переменная | Что это | Как получить |
|------------|---------|--------------|
| `S3_ACCESS_KEY`, `S3_SECRET_KEY` | Логин и пароль MinIO для файлов чата | Придумать: `openssl rand -hex 16` и `openssl rand -hex 32` |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Веб-пуш уведомления | `cd backend && npx web-push generate-vapid-keys`; subject — `mailto:<почта админа>` |
| `MINIAPP_URL` | Адрес Mini App в Telegram | `https://ssi-dev.com/app` |

Остальные новые переменные (`CHAT_*`, `S3_ENDPOINT`, `S3_BUCKET`, `S3_REGION`) — не секреты, значения берутся из `.env.example`.
