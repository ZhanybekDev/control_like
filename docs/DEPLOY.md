# Выкатка на прод

Прод — домашний сервер под Ubuntu (`~/control_like`, Docker Compose), снаружи
открывается через туннель Cloudflare: https://ssi-dev.com. Как зайти на сервер —
в личной инструкции владельца.

## Как это работает

```
git push ──► GitHub Actions (.github/workflows/deploy.yml)
               ├─ backend   ubuntu-latest: npm ci → lint → миграции на чистом PostgreSQL 17 → jest → build
               ├─ frontend  ubuntu-latest: npm ci → lint → vitest → build
               └─ deploy    только main, после зелёных backend и frontend:
                            раннер НА СЕРВЕРЕ → rsync кода в ~/control_like
                            → scripts/server-release.sh (docker compose up -d --build,
                              ждёт /api/health = 200 до 60 с, иначе печатает лог backend)
```

- **Ветки** проверяются, но не выкатываются. Выкатывает только `main`.
- **Сервер за NAT**, входящих портов нет: раннер сам держит исходящее соединение с
  GitHub и забирает задания.
- **Не трогаются** при выкатке: `.env`, сессия WhatsApp и всё остальное из
  `scripts/rsync-excludes.txt`, данные PostgreSQL (Docker-том).
- **Миграции** применяются сами при старте контейнера backend.
- **Два push подряд** не собираются одновременно: выкатки идут по очереди
  (`concurrency: production-deploy`).
- **Сервер выключен** — задание ждёт раннер в очереди до 24 часов и выкатится само,
  как только сервер поднимется.

## Повседневное

```bash
git push origin main                      # выкатить
gh run list --limit 5                     # последние прогоны
gh run watch                              # следить за текущим
gh run view --log-failed                  # почему упало
gh workflow run deploy.yml --ref main     # перевыкатить main без нового коммита
```

Упала выкатка — прод остаётся в том состоянии, в каком его оставила сборка;
автоотката нет. Откат — `git revert <коммит>` и push.

## Раннер на сервере

- Каталог: `~/actions-runner`, имя и метка — `control-like-prod`, работает от `mak`.
- Служба systemd: `actions.runner.ZhanybekDev-control_like.control-like-prod.service`,
  включена в автозапуск.

```bash
# на сервере
sudo systemctl status actions.runner.ZhanybekDev-control_like.control-like-prod.service
journalctl -u actions.runner.ZhanybekDev-control_like.control-like-prod.service -n 50

# с мака: виден ли раннер GitHub
gh api repos/ZhanybekDev/control_like/actions/runners --jq '.runners[] | .name + " " + .status'
```

Переустановка (раннер удалён в настройках репо или сломался):

```bash
# 1. На сервере: снять службу и стереть локальную регистрацию — иначе config.sh
#    откажется («already configured»), --replace меняет только запись на GitHub.
ssh mak@10.80.10.128 'cd ~/actions-runner && sudo ./svc.sh stop && sudo ./svc.sh uninstall && rm -f .runner .credentials .credentials_rsaparams'

# 2. С мака: зарегистрировать заново. Токен живёт час и идёт через stdin, а не
#    в аргументах командной строки.
gh api -X POST repos/ZhanybekDev/control_like/actions/runners/registration-token --jq .token \
  | ssh mak@10.80.10.128 'set -e; read -r T; cd ~/actions-runner
      ./config.sh --unattended --url https://github.com/ZhanybekDev/control_like \
        --token "$T" --name control-like-prod --labels control-like-prod --work _work --replace
      sudo ./svc.sh install mak
      sudo ./svc.sh start'
```

Если каталога `~/actions-runner` нет вовсе — сначала скачать архив раннера со
страницы релизов https://github.com/actions/runner/releases (linux-x64), сверить
его SHA-256 с указанным в релизе и распаковать в `~/actions-runner`.

**Безопасность.** Раннер работает от пользователя с доступом к Docker, то есть
фактически с правами root на сервере. Это принято осознанно: репозиторий
приватный, выкатывает только `main`, событий `pull_request` у workflow нет, а тот,
кто может пушить в `main`, и так управляет продом.

## Аварийно: ручная выкатка

```bash
./deploy.sh                          # через Tailscale или локальную сеть — сам выберет
SERVER=mak@10.80.10.128 ./deploy.sh  # явно по локальной сети
```

Скрипт заливает **рабочее дерево мака**, включая незакоммиченное, и дальше делает
то же, что CI (`scripts/server-release.sh`). Пользоваться, только когда GitHub
недоступен, и потом обязательно запушить то же самое в `main`: следующий
автодеплой выкатит `main` и затрёт всё, чего там нет.

## Что по-прежнему вручную

Значения выпадающих списков (`config_option`: должности, подразделения) — это
данные, а не миграции, выкаткой не переносятся.
