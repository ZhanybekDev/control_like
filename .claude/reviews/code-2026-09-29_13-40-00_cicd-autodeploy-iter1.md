# Code Review — cicd-autodeploy (iteration 1)

**Verdict:** `NEEDS_FIX` · **Iteration:** 1 of max 2
**Files reviewed:** 16 (workflow, 2 scripts, deploy.sh, docs, rules)
**Blocking:** 0 · **Critical:** 1 · **Minor:** 2 · **Hard Rules:** 0

## Проверено чтением / на сервере
- Раннер несёт `externals/node24` — `actions/checkout@v7` (node24) на self-hosted запустится.
- Служба `User=mak` → systemd выставляет `HOME`, `$HOME/control_like` в job раскрывается верно.
- Имя проекта compose берётся из каталога `~/control_like` (скрипт делает `cd` к корню) —
  контейнеры те же, что у ручного пути, дублей стека не будет.
- `curl … || true` под `set -euo pipefail` не валит цикл ожидания при отказе соединения.
- `on: push` ловит и теги — `deploy` для них skipped по `if`, проверки безвредны.
- `.git` исключён из rsync → токен из чекаута на `~/control_like` не попадает.

## Critical

### C1. Процедура переустановки раннера в docs/DEPLOY.md не сработает
- **Where:** `docs/DEPLOY.md`, блок «Переустановка»
- **Problem:** после `svc.sh uninstall` локальная конфигурация (`.runner`, `.credentials`)
  остаётся, и `./config.sh` отказывается: «already configured». `--replace` заменяет
  запись на стороне GitHub, но не локальную. Инструкция нужна ровно в аварии — и в аварии
  она упадёт. Плюс цепочка `a && b; c; d` выполняет config даже если stop упал — читается
  двусмысленно.
- **Fix:** удалить локальную конфигурацию (`rm -f .runner .credentials .credentials_rsaparams`)
  перед `config.sh … --replace`; шаги без смешения `;` и `&&`.

## Minor
- **M1** `.github/workflows/deploy.yml` deploy-checkout — `persist-credentials: false`:
  токену job на прод-диске делать нечего (истекает с job, но гигиена).
- **M2** Локальная проверка шла на PostgreSQL 18, CI и прод — 17. Миграции стандартные,
  риск низкий; живой прогон CI закроет.

## Blast Radius
Изменения не трогают код приложения. Ошибка в workflow — красный прогон без выкатки;
ошибка в server-release.sh задевает и ручной путь (общий скрипт) — прогнан shellcheck.

## Next Action
ship-it iter 2: C1 + M1.
