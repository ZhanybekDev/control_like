# Plan: Автодеплой Control Like из GitHub

**Goal:** пуш в `main` на GitHub автоматически прогоняет lint/test/build и, если всё зелёное, выкатывает код на домашний сервер с проверкой `/api/health`.

**Context:** сейчас выкатка — ручной `./deploy.sh`, который шлёт рабочее дерево мака, а не git: на прод может уехать незакоммиченный код, и гейты никто не гарантирует. Сервер за NAT, поэтому выкатывает self-hosted runner на самом сервере (research: `.claude/research/cicd-autodeploy.md`).

**Total estimate:** 1.5–2 часа, одна сессия.

---

## Phase 1: Конвейер «push в main → проверки → выкатка»

**Estimate:** 1.5–2 часа

**What changes:**
- `scripts/rsync-excludes.txt` — новый: единый список исключений rsync (сейчас зашит в `deploy.sh`): `node_modules`, `dist`, `.git`, `coverage`, `.whatsapp-auth`, `playwright-report`, `test-results`, `.DS_Store`, `.idea`, `.vscode`, `.env`, `wa-qr.png`.
- `scripts/server-release.sh` — новый, исполняется НА сервере из `~/control_like`: `docker compose up -d --build` → статус контейнеров → ожидание `curl http://localhost/api/health` = 200 до 60 с → при неудаче печатает `docker compose logs backend --tail 80` и выходит с 1. `set -euo pipefail`. Файл коммитится с режимом 755 (`git ls-files -s` → `100755`), rsync `-a` сохраняет его на сервере.
- `deploy.sh` — rsync берёт `--exclude-from scripts/rsync-excludes.txt`; шаги сборки/статуса/health заменяются вызовом `ssh $SERVER 'cd control_like && ./scripts/server-release.sh'`. Поведение для человека прежнее. В шапке — предупреждение: основной путь теперь push в `main`, ручной — аварийный.
- `.github/workflows/deploy.yml` — новый:
  - `on: push` (все ветки — ранняя обратная связь по гейтам до merge) + `workflow_dispatch`. Никаких `pull_request`.
  - `permissions: contents: read`.
  - `concurrency: { group: production-deploy, cancel-in-progress: false }` — **на уровне job `deploy`**, не workflow: иначе push feature-ветки встал бы в ту же группу и вытеснил ожидающую выкатку `main`.
  - job `checks` (`ubuntu-latest`, `strategy.matrix.app: [backend, frontend]`, `fail-fast: false`, `timeout-minutes: 20`): `actions/checkout@v7`, `actions/setup-node@v7` с `node-version: 24`, `cache: npm`, `cache-dependency-path: <app>/package-lock.json`; `npm ci` → `npm run lint` → `git diff --exit-code` (бэкенд-линт запускает `--fix`) → `npm run test` → `npm run build`. `working-directory: ${{ matrix.app }}`.
  - job `deploy` (`needs: checks`, `if: github.ref == 'refs/heads/main'` — self-hosted раннер исполняет только `main`, `runs-on: [self-hosted, control-like-prod]`, `timeout-minutes: 20`, `environment: production`): `actions/checkout@v7` → `rsync -a --delete --exclude-from=scripts/rsync-excludes.txt ./ "$HOME/control_like/"` → `cd "$HOME/control_like" && ./scripts/server-release.sh`.
- Сервер (не в репо, через ssh, `sudo` без пароля есть): runner `v2.337.0` в `~/actions-runner`, sha256 архива сверяется с release notes; регистрация токеном из `gh api -X POST repos/ZhanybekDev/control_like/actions/runners/registration-token`; `--name control-like-prod --labels control-like-prod --unattended --replace`; служба `sudo ./svc.sh install mak && sudo ./svc.sh start`.
- `CLAUDE.md` — строка `CI/CD | None` → GitHub Actions; раздел команд — про автодеплой.
- `docs/DEPLOY.md` — новый короткий: как устроен конвейер, где смотреть прогоны (`gh run list`), как перезапустить (`gh workflow run deploy.yml`), как переустановить раннер, аварийный `./deploy.sh`.
- `.claude/rules/git-branch.md` — секция «Workflow/Merge» переписана под реальность: GitHub, `main`, автодеплой (память `deploy-and-remote-reality` отмечала, что правило устарело).
- `STRUCTURE.md`, `MEMORY.md` — новые файлы и решение.
- Авто-память `deploy-and-remote-reality.md` — основной путь выкатки теперь push в `main`, `./deploy.sh` аварийный.
- `~/Desktop/СЕРВЕР — как управлять.md` (личный файл, вне git) — раздел 6: «Шаг 3» теперь `git push`, `./deploy.sh` — запасной; команды статуса раннера.

**Acceptance criteria:**
- [ ] Раннер `control-like-prod` в статусе `online` (`gh api repos/ZhanybekDev/control_like/actions/runners`) и переживает `sudo systemctl restart` своей службы.
- [ ] До включения: `rsync --dry-run --delete --exclude-from` из чистого клона `main` в `~/control_like` показывает только ожидаемую разницу (нет «отката» невыкаченного кода).
- [ ] Пуш feature-ветки запускает только `checks` (job `deploy` — skipped).
- [ ] Пуш в `main` запускает workflow; `checks` зелёные для обоих приложений; `deploy` выкатил, `https://ssi-dev.com/api/health` = 200, контейнеры `healthy`.
- [ ] Красный гейт блокирует выкатку: `deploy` объявлен с `needs: checks`, `actionlint` подтверждает граф jobs.
- [ ] `./deploy.sh` по-прежнему работает (прогон вручную после изменений).
- [ ] `.env` и том WhatsApp на сервере не тронуты (сверка `stat` до/после).
- [ ] `actionlint` и `shellcheck` на новых файлах — без замечаний; lint/test/build обоих приложений зелёные в чистом клоне.

**Implementation outline:**
1. Ветка `feature/cicd-autodeploy` от свежего `main`.
2. Прогнать гейты `npm ci && npm run lint && git diff --exit-code && npm test && npm run build` в обоих приложениях в **чистом клоне** (`git clone` в scratchpad, без `backend/.env` и `frontend/.env` — их не будет в CI) — убедиться, что гейты зелёные ДО того, как CI начнёт их требовать; красное — чинить в этой же ветке.
3. `scripts/rsync-excludes.txt`, `scripts/server-release.sh`, правка `deploy.sh`, `.github/workflows/deploy.yml`; `shellcheck` + `actionlint` (через `brew install` или `docker run rhysd/actionlint`).
4. Сверка `rsync --dry-run` чистого клона `main` против сервера.
5. Установка и регистрация раннера на сервере, проверка `online`.
6. Документация (`CLAUDE.md`, `docs/DEPLOY.md`, `git-branch.md`, `STRUCTURE.md`, `MEMORY.md`, файл на рабочем столе).
7. `/review-code` → правки → повтор до APPROVE.
8. Merge в `main` → `git push origin main` → наблюдение за прогоном `gh run watch` → проверка прода снаружи.
9. Self-review + фиксация в памяти.

**Test strategy:**
- Unit: не применимо (инфраструктура); статическая проверка `actionlint`, `shellcheck`.
- Integration: реальный прогон workflow на push в `main` — сам является приёмочным тестом; ручной `./deploy.sh` после рефакторинга.
- Manual: `curl https://ssi-dev.com/api/health`, `docker compose ps`, `stat .env` до/после.

---

## Assumptions (проверено)

| # | Assumption | Проверка | Статус |
|---|---|---|---|
| 1 | Репо приватный, у токена admin | `gh api repos/ZhanybekDev/control_like` → `private:true, admin:true`, scope `repo` | ✅ |
| 2 | Раннеров ещё нет | `gh api .../actions/runners` → `total_count 0` | ✅ |
| 3 | На сервере есть docker (mak в группе docker), rsync, curl, git; x86_64; `sudo -n` работает | ssh `id`, `which`, `uname -m`, `sudo -n true` | ✅ |
| 4 | Node на сервере не нужен — гейты на GitHub-hosted; runner несёт свой node для actions | runner bundle | ✅ |
| 5 | Всё нужное для сборки лежит в git (игнорируемые файлы — только IDE/WhatsApp/wa-qr) | `git status --ignored` | ✅ |
| 6 | Docker-образы используют node 24 | `backend/Dockerfile`, `frontend/Dockerfile` | ✅ |
| 7 | Бэкенд-юниты не требуют БД (`jest`, e2e отдельно) | `backend/package.json` scripts | ✅ |
| 8 | Последние версии: checkout v7.0.1, setup-node v7.0.0, runner v2.337.0 | `gh api .../releases/latest` | ✅ |

---

## Out of scope (явно не делаем)

- Автооткат на прошлую версию при красном health — прод останется в текущем (сломанном) состоянии, а workflow станет красным с логами; откат — `git revert` + push.
- e2e-тесты (Playwright, supertest с БД) в CI — требуют браузеров/Postgres, отдельная задача.
- Выкатка golden_shop и addinol — другие репозитории.
- Синхронизация данных `config_option` — не миграции, по-прежнему вручную.

---

## Risks / Unknowns

- Первый автодеплой откатит прод, если там код, которого нет в `main` → шаг 4 (dry-run) до включения.
- Сервер снова обесточится → прогон `deploy` будет ждать раннер в очереди (GitHub держит до 24 ч), после включения выкатится сам; `timeout-minutes` на job не влияет на ожидание в очереди.
- GitHub-hosted минуты приватного репо (2000/мес бесплатно) — один прогон ≈ 4–6 мин, запас с большим избытком.
- Раннер от `mak` с `sudo` без пароля — root-эквивалент для любого workflow из `main`; принято осознанно: пушащий в `main` и так управляет продом, триггеры узкие, репо приватный.

---

## Golden Rule compliance

- ✅ Одна фаза, законченная и production-ready
- ✅ Нет stub/MVP/placeholder
- ✅ Проверки встроены в фазу (actionlint/shellcheck/живой прогон)
- ✅ Claude-scale эстимация
