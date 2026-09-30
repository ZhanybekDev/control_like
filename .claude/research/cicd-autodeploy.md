# Research — cicd-autodeploy

**Timestamp:** 2026-09-29
**Task classification:** integration (CI/CD, новая для проекта технология)
**Research triggered:** yes

## Summary

Прод — домашний ПК за NAT, входящих портов нет. GitHub-hosted раннер до него не
достучится без туннеля. Стандартное решение 2026 года для такого случая — self-hosted
runner на самом сервере: он сам ходит в GitHub (исходящее соединение), порты не нужны.
Проверки (lint/test/build) гоняем на GitHub-hosted `ubuntu-latest`, выкатку — на
self-hosted. Репозиторий приватный, поэтому основной риск self-hosted (чужие PR из
форков) не применим.

## Current best practices (2026)

- Self-hosted runner — только для приватных репозиториев; триггеры задавать узко
  (у нас: `push` в `main` и `workflow_dispatch`, никаких `pull_request`) — GitHub Docs
  «Secure use reference».
- Раннер ставится службой через `svc.sh install <user>` (systemd), переживает
  перезагрузку — GitHub Docs «Configuring the self-hosted runner application as a service».
- Выкатки сериализуются `concurrency` с `cancel-in-progress: false`, чтобы два пуша
  подряд не собирали контейнеры одновременно.
- `permissions: contents: read` на уровне workflow — минимальные права `GITHUB_TOKEN`.
- Версии actions на сентябрь 2026: `actions/checkout@v7`, `actions/setup-node@v7`
  (проверено `gh api repos/actions/*/releases/latest`), runner `v2.337.0` (26.08.2026).

## Ready-made solutions

### Candidate 1: официальный `actions/runner` как systemd-служба на хосте
- **Maintenance:** релиз v2.337.0 от 2026-08-26, официальный продукт GitHub.
- **Pros:** без Docker-in-Docker; прямой доступ к `docker compose` хоста, как у `deploy.sh`.
- **Cons:** раннер работает от пользователя с доступом к Docker (≈ root).
- **Fit:** high.

### Candidate 2: раннер в контейнере (myoung34/docker-github-actions-runner и аналоги)
- **Pros:** изоляция процессов раннера.
- **Cons:** для `docker compose` хоста всё равно монтируется `/var/run/docker.sock` —
  та же привилегия root, плюс ещё один стек. Выигрыша в безопасности нет.
- **Fit:** low.

### Candidate 3: GitHub-hosted + Tailscale action + SSH
- **Pros:** на сервере ничего не ставится.
- **Cons:** нужен OAuth-клиент/ключ Tailscale в секретах; Tailscale на сервере уже
  однажды пропадал вместе с машиной; ssh-ключ прода в секретах GitHub.
- **Fit:** medium.

## Common pitfalls

- Раннер от пользователя с `sudo` NOPASSWD = любой workflow получает root. Для нас
  неустранимо по сути: доступ к Docker уже root-эквивалентен, а тот, кто может
  пушить в `main`, и так управляет продом. Митигация — узкие триггеры и приватный репо.
- `npm run lint` в бэкенде запускает `eslint --fix`: в CI он «чинит» и выходит с 0.
  Нужно после линта проверять `git diff --exit-code`.
- `rsync --delete` без исключений снесёт `.env` и сессию WhatsApp на сервере.
- Код выхода в конвейере `cmd | tail` — это код `tail` (см. память `lint-exit-code-in-pipe`).
- Первый автодеплой может «откатить» прод, если на сервер ранее выкатывали рабочее
  дерево с незакоммиченными правками — сверить `rsync --dry-run` до включения.

## Existing code in project

- `deploy.sh` — rsync рабочего дерева + `docker compose up -d --build` + ожидание
  `/api/health`. Логику сборки/проверки здоровья выносим в общий серверный скрипт,
  чтобы ручной и автоматический пути не расходились.

## Recommendation

**Подход:** Candidate 1. Workflow `.github/workflows/deploy.yml`: job `checks`
(ubuntu-latest, матрица backend/frontend) → job `deploy` (self-hosted, метка
`control-like-prod`). Общий серверный шаг — `scripts/server-release.sh`, общие
исключения rsync — `scripts/rsync-excludes.txt`.

**Не делаем:** раннер в контейнере (нет выигрыша), Tailscale+SSH (секреты прода в GitHub),
отдельного пользователя для раннера (Docker-доступ всё равно root-эквивалентен).

## Sources

- https://docs.github.com/en/actions/reference/security/secure-use
- https://docs.github.com/zh/enterprise-server@3.14/actions/how-tos/hosting-your-own-runners/managing-self-hosted-runners/configuring-the-self-hosted-runner-application-as-a-service
- https://3h4x.github.io/tech/2026/02/12/github-actions-self-hosted-runners
- https://eastondev.com/blog/en/posts/dev/20260423-github-actions-self-hosted-runner/
- https://www.sysdig.com/blog/how-threat-actors-are-using-self-hosted-github-actions-runners-as-backdoors
