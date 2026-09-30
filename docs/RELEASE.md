# Релизы и выкатка

Релиз — git-тег `X.Y.Z` (например `1.2.3`, без `v`) на коммите, который уже влит в `main`.

```bash
git checkout main && git pull --ff-only
git tag 1.2.3
git push origin 1.2.3
```

Дальше всё делает `.github/workflows/release.yml`:

1. **Version** — формат строго `X.Y.Z`, тег стоит на коммите из `main`, иначе релиз останавливается.
2. **CI** — те же гейты, что на PR (`ci.yml`): backend lint/миграции/test/build, frontend lint/test/build.
3. **Image** — `backend` и `frontend` собираются из своих `Dockerfile` и публикуются в GHCR:
   `ghcr.io/zhanybekdev/control_like-backend:1.2.3`, `ghcr.io/zhanybekdev/control_like-frontend:1.2.3`.
4. **Deploy** — на self-hosted раннере сервера (`[self-hosted, control-like]`) `scripts/release-deploy.sh 1.2.3`:
   скачивает образы, кладёт `docker-compose.yml` из тега в `~/control_like`, пишет `APP_VERSION=1.2.3`
   в `~/control_like/.env`, `docker compose up -d`, ждёт готовности всех сервисов, сверяет, что backend и
   frontend запущены именно из `1.2.3`, и проверяет `http://localhost/api/health` через nginx. Потом
   smoke `https://ssi-dev.com`.

Миграции применяет сам backend при старте (`backend/docker-entrypoint.sh`), отдельного шага нет.
Сервер ничего не собирает: исходники ему не нужны, только `docker-compose.yml` и `.env`.

## Секреты

В GitHub Secrets ничего заводить не нужно: GHCR пишется и читается встроенным `GITHUB_TOKEN`,
а к серверу GitHub не подключается — раннер сам ходит к GitHub изнутри сервера.
Секреты приложения живут только в `~/control_like/.env` на сервере (шаблон — `.env.example`).

## Откат и повтор

Actions → **Release** → **Run workflow** → `version` = прежняя версия. CI и сборка пропускаются,
образы берутся из GHCR, `docker-compose.yml` — из того же тега.

Без GitHub Actions, с мака: `./deploy.sh 1.2.2` (нужен вход в GHCR на сервере, см. ниже).

Миграции новой версии при откате **не отменяются**. Перед откатом проверь, что старый код работает
со схемой новой версии, иначе сначала `migration:revert`.

## Разовая настройка (сейчас не сделана)

1. **Self-hosted раннер на сервере.** Нужен Admin в `ZhanybekDev/control_like`:
   Settings → Actions → Runners → New self-hosted runner → Linux x64. Ставить под пользователем `mak`
   (у него Docker и `~/control_like/.env`), метка `control-like`, запускать как сервис
   (`sudo ./svc.sh install mak && sudo ./svc.sh start`). Пока раннера нет, job `Deploy` висит в очереди.
2. **Docker Compose — системный плагин** (`docker-compose-plugin` из apt), а не в `~/.docker/cli-plugins`:
   job выкатки работает с отдельным `DOCKER_CONFIG` и плагин из домашнего каталога не увидит.
3. **Вход в GHCR для ручного `./deploy.sh`** (для Actions не нужен). Classic PAT со scope `read:packages`:
   `ssh mak@<сервер> 'docker login ghcr.io -u <github-логин>'`, пароль — токен.
4. **Первая выкатка по тегу.** До неё стек на сервере собран из исходников (`build:`), тома те же:
   compose-проект по-прежнему `control_like`, поэтому база и сессия WhatsApp остаются. Перед первой
   выкаткой — дамп базы: `docker compose exec postgres pg_dump -U <DB_USERNAME> <DB_DATABASE> | gzip > ~/backups/control_like-pre-release.sql.gz`.
   Исходники, которые раньше заливал rsync, в `~/control_like` больше не нужны, но и не мешают.
5. **Environment `production`** создаётся сам при первом запуске. Если нужно подтверждение выкатки
   человеком — Settings → Environments → production → Required reviewers.
