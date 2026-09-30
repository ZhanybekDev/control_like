# Rule: Git Branch Workflow

## Правило

Для любой не-тривиальной задачи — работай в отдельной feature-ветке от свежего `main`. Один PR = одна тема. Remote — GitHub, ветка одна — `main`, и push в неё **сразу выкатывает прод** (`.github/workflows/deploy.yml`, `docs/DEPLOY.md`). Поэтому все проверки проходят на ветке до merge.

`git worktree` остаётся опцией для специфичных случаев (см. секцию «Когда worktree всё-таки оправдан» ниже), но **дефолт = просто ветка** в текущей рабочей копии.

---

## Когда создавать ветку

**Создавать:**
- Любая задача которая трогает >1-2 файла
- Любая фича, bugfix, рефактор
- Любая задача где ты будешь запускать pre-deployment чеки перед пушем

**Не создавать (работать прямо в текущей ветке):**
- Typo в README
- Однострочный конфиг-твик
- Обновление одной зависимости без коммита кода

---

## Workflow

### Шаг 1 — Создать ветку от свежего `main`

Перед созданием — убедись что working tree чистое (не пропадут несохранённые изменения):

```bash
git status                  # должно быть clean (или только untracked)
git checkout main
git fetch origin
git pull --ff-only origin main
git checkout -b feature/<name>
```

Если working tree грязный — сначала закоммить или `git stash`.

`.env` файлы остаются на месте (мы в той же рабочей копии) — копировать ничего не нужно.

### Шаг 2 — Работа

На ветке:
- Пиши код
- Коммить часто (small commits, conventional commits)
- Запускай локальные тесты
- Всё в пределах этой ветки

### Шаг 3 — Pre-deployment checks

**Перед мёрджем обязательно:**

```bash
# Backend (NestJS)
cd backend
npm run lint
npm run test
npm run build

# Frontend (React)
cd ../frontend
npm run lint
npm run test
npm run build
```

**Правило:** если хоть что-то красное — НЕ мёрджи в `main`. Чини, перезапускай, пока не зелёное. Push ветки прогоняет те же проверки в GitHub Actions (без выкатки) — дождись и их.

### Шаг 4 — Merge / push

```bash
# 1. Push ветку — GitHub Actions прогонит проверки (без выкатки)
git push -u origin feature/<name>
gh run watch

# 2. Merge в main (локально или PR на GitHub) и push — это выкатка на прод
git checkout main
git pull --ff-only origin main
git merge --no-ff feature/<name>
git push origin main
gh run watch                     # дождаться зелёного deploy и проверить https://ssi-dev.com

# 3. Убрать ветку
git branch -d feature/<name>
git push origin --delete feature/<name>
```

---

## Параллельные задачи на одной рабочей копии

Если нужно переключиться на другую задачу пока текущая в работе:

```bash
# Сохранить текущее
git add -A && git commit -m "wip: <что не закончено>"
# или: git stash push -m "wip: ..."

# Уйти на другую задачу
git checkout main && git pull --ff-only origin main
git checkout -b feature/<other>

# Вернуться обратно потом
git checkout feature/<original>
# (если был stash) git stash pop
```

**Правило:** **не** переключай ветки с грязным working tree без stash/commit — git может отказать или потерять изменения.

---

## Когда worktree всё-таки оправдан (опционально)

Edge cases где `git worktree add` остаётся полезным:

- Параллельный длинный билд / E2E тест на одной ветке + интерактивное редактирование на другой одновременно
- Hot-fix на `main` пока feature ветка в работе и переключаться нельзя
- Ревью чужого PR с локальным запуском без потери своего state

В этих случаях:

```bash
git worktree add ../control_like-wt/<name> -b feature/<name>
cd ../control_like-wt/<name>
# ...работа...
cd /path/to/main/checkout
git worktree remove ../control_like-wt/<name>
```

Дефолт всё равно — обычная ветка в текущей рабочей копии.

---

## Key Principles

### Выкатка — через конвейер

Код на прод попадает через push в `main` (`.github/workflows/deploy.yml`). Не редактируй код на сервере и не выкатывай `./deploy.sh` в обход — он аварийный и льёт рабочее дерево мака; следующий автодеплой затрёт всё, чего нет в `main`. Если конвейер не делает того, что нужно, — чини конвейер. SSH на сервер — для диагностики (логи, статус).

### NO FALLBACKS

Падай явно с понятной ошибкой. Не глуши, не деградируй молча. Смотри `.claude/rules/no-fallbacks.md`.

### Lock file sync после мёрджа

После мёрджа `main` в свою ветку (или после `pull` свежего `main`) — обязательно:

```bash
cd backend && npm install
cd ../frontend && npm install
```

Docker `npm ci` в CI требует точной синхронизации `package-lock.json`.

### Don't over-engineer

Делай только то, что напрямую запрошено. Никакого "пока я тут, заодно отрефакторю".

---

## Implementation Verification

После каждого изменения, **перед коммитом в feature-ветке**:

1. **Re-read всех изменённых файлов** — не полагайся на память.
2. **Проверь что каждое изменение делает ровно то что ты хотел.**
3. **Ищи leftover debug код** (console.log, print, debugger, TODO).
4. **Проверь что нет случайных регрессий** — старые тесты проходят.
5. **Confirm imports и dependencies** — все импорты нужны, ни одного лишнего.

---

## Если чего-то нет

- **Нет `.env`?** Сначала создай `.env.example` с плейсхолдерами, потом локальный `.env` вне git.
- **Solo dev?** Всё равно делай отдельные ветки на каждую задачу — это упрощает review/cherry-pick/revert.
- **Конфликт миграций TypeORM?** Не сливай две головы автоматически — создай новую миграцию-merge или ребейз ветку на свежий `main`.
