# Code Review — restore-photo-capture (iteration 1)

**Timestamp:** 2026-08-27 14:05:00
**Verdict:** `NEEDS_FIX`
**Iteration:** 1 of max 2
**Commit:** c97d313
**Files reviewed:** 39 (+1745 / −157)
**Blocking findings:** 0
**Critical findings:** 3
**Minor findings:** 6
**Hard Rules violations:** 2

---

## Files Reviewed

| Файл | Изменения | Импортёры прочитаны |
|---|---|---|
| `backend/src/attendance/photo-storage.ts` | новый, +119 | ✅ service, admin-controller, module |
| `backend/src/attendance/attendance.service.ts` | +37 | ✅ оба контроллера |
| `backend/src/attendance/attendance-admin.controller.ts` | +41 | ✅ порядок маршрутов, `activity.photoPathOf` |
| `backend/src/attendance/attendance.config.ts` | +12 | ✅ |
| `backend/src/attendance/attendance.module.ts` | +26/−2 | ✅ |
| `backend/src/migrations/1785900000000-RestoreShiftPhoto.ts` | новый | ✅ сверена с `shift.entity.ts` |
| `frontend/src/shared/lib/use-camera.ts` | новый, +203 | ✅ оба потребителя |
| `frontend/src/features/capture-checkin/ui/capture-checkin-dialog.tsx` | новый, +162 | ✅ `workday-card` |
| `frontend/src/pages/checkin/ui/checkin-page.tsx` | +104/−20 | ✅ сверена с версией до сноса (`f031738`) |
| `frontend/src/pages/activity/ui/shift-photo.tsx` | новый, +95 | ✅ `employee-card-panel` |
| `docker-compose.yml`, `docs/ARCHITECTURE.md` | +4, +17/−17 | ✅ |

---

## Findings by Dimension

### D1. Correctness
C1, C2 — см. ниже.

### D2. Integration
C3 — переменная окружения восстановлена в коде, но не в конфигах и доках, хотя план это предписывал.

### D5. Dead Code / Bloat
H2 — осиротевший дубль doc-комментария.

### D6. Failure Mode / Blast Radius
M3 — падение `commit()` после успешной вставки строки.

### D11. Test Coverage
Путь восстановления «Попробовать снова» не покрыт ни одним тестом — ровно там живёт C1. Освобождение камеры после успешной отметки не покрыто — там живёт C2. Multipart happy path покрыт на обоих входах (`checkin-page.test.tsx`, `workday-card.test.tsx`) — здесь чисто.

### D12. Maintainability
H1 — комментарий у `deleteShift` утверждает обратное тому, что делает код.

---

## Critical Findings

### C1. Кнопка «Попробовать снова» в диалоге на сайте не чинит камеру — она её ломает окончательно

- **Dimension:** 1 (Correctness)
- **Severity:** Critical
- **Where:** `frontend/src/features/capture-checkin/ui/capture-checkin-dialog.tsx:51-68`, корень — `frontend/src/shared/lib/use-camera.ts:95-104`
- **Problem:** При `state === 'denied' | 'missing'` `CaptureBody` делает ранний `return` и **не рендерит `<video>`**. Значит `videoRef.current === null`. Кнопка зовёт `start(facing)` → `attach(result)`:

  ```ts
  const attach = useCallback((result: StreamResult) => {
    streamRef.current = result.stream
    if (result.stream && videoRef.current) {   // ← videoRef.current === null
      videoRef.current.srcObject = result.stream
      void videoRef.current.play().catch(() => undefined)
    }
    setState(result.state)                      // ← 'ready'
  }, [])
  ```

  `srcObject` не назначается никогда. `setState('ready')` перерисовывает компонент уже с `<video>`, но у элемента пустой `srcObject`: чёрный кадр навсегда, `videoWidth === 0`, `grabFrame()` возвращает `null`, и на каждое нажатие «Снять и отметить приход» сотрудник получает «Камера ещё не готова — подождите секунду». Поток при этом открыт — индикатор камеры горит.
- **Failure scenario:** Сотрудник отклонил запрос браузера (или промахнулся мимо «Разрешить») → разрешил в настройках сайта → нажал «Попробовать снова». Диалог показывает вечно чёрный прямоугольник, отметиться нельзя, пока он не закроет и не откроет диалог заново. Догадаться до этого неоткуда.
- **Асимметрия, подтверждающая диагноз:** в Mini App той же ошибки нет — там подсказка про доступ отрисована **оверлеем поверх** экрана отметки (`checkin-page.tsx:272-294`, `absolute inset-0`), а не вместо него, поэтому `<video>` остаётся смонтированным и `videoRef.current` живой. Два входа в одну функцию ведут себя по-разному, и рабочий вариант — не тот, который писали позже.
- **Suggested fix:** Не размонтировать `<video>` в состояниях `denied`/`missing` — показывать объяснение оверлеем поверх контейнера видео, как это уже сделано в Mini App. Альтернатива (хуже, но допустима): в `useCamera` назначать `srcObject` из эффекта по `[state]`, а не только внутри `attach`, чтобы поток подхватывался, когда элемент появится. Тест обязателен: `denied` → клик «Попробовать снова» → `getUserMedia` разрешается → `<video>` получил `srcObject`.

### C2. Mini App держит камеру открытой на экранах, где она не нужна, и не отпускает её после отметки — регрессия против версии до сноса

- **Dimension:** 1 (Correctness), 6 (Blast Radius)
- **Severity:** Critical
- **Where:** `frontend/src/pages/checkin/ui/checkin-page.tsx:54-62`, `frontend/src/shared/lib/use-camera.ts:146-162`
- **Problem:** Хук зовёт `openStream` в эффекте монтирования **безусловно**, а страница больше не забирает из него `stop`:

  ```ts
  const { videoRef, state: cameraState, facing, canSwitch, switchCamera, start, grabFrame } = useCamera()
  //                                                                          ↑ stop отсутствует
  ```

  В версии до сноса (`f031738`) было ровно наоборот — камера поднималась **только** когда сервер ответил «день не отмечен», и гасилась в двух местах:

  ```ts
  if (outcome.kind === 'open') {
    stopCamera()            // ← пришёл на экран КПД: камера не нужна
    ...
  }
  setScreen('checkin')
  void startCamera()        // ← старт только здесь
  ...
  hapticSuccess()
  stopCamera()              // ← после успешной отметки
  ```

- **Failure scenario 1:** Сотрудник уже отметился утром и открывает Mini App вечером, чтобы оставить КПД. Приложение запрашивает разрешение на камеру и держит поток открытым всё время, пока он печатает отчёт, — на экране, где никакой съёмки не будет. На телефоне это видимый индикатор «нас снимают» и расход батареи.
- **Failure scenario 2:** Отметка прошла успешно → `setScreen('open')` → `<video>` размонтирован, но `streamRef` жив: камера продолжает работать, пока сотрудник пишет КПД, и гаснет только при закрытии Mini App или сворачивании (`visibilitychange`).
- **Почему это важнее обычной утечки:** это фича про фотографирование людей. Горящий индикатор камеры там, где съёмка уже закончилась, читается сотрудником как слежка, и объяснить, что это баг, будет некому.
- **Suggested fix:** Вернуть управление стартом на страницу: `useCamera` не поднимает поток на монтировании, а `checkin-page` зовёт `start(facing)` только при `screen === 'checkin'` и `stop()` при уходе с этого экрана и после успешного `sendCheckin`. Диалог на сайте при этом стартует камеру при открытии — это его осознанный жест. Тесты: (а) состояние `open` от сервера → `getUserMedia` не звался; (б) после успешной отметки треки остановлены.

### C3. `ATTENDANCE_PHOTO_DIR` вернулась в код, но не в `.env.example` и не в ONBOARDING — пункт плана не выполнен

- **Dimension:** 2 (Integration)
- **Severity:** Critical
- **Where:** `backend/.env.example` (переменной нет), `docs/ONBOARDING.md:105` (в таблице переменных её нет)
- **Problem:** План этой же задачи, строка 26, предписывал: «`backend/.env.example`, `docs/ONBOARDING.md` — возвращается `ATTENDANCE_PHOTO_DIR`». Не сделано. Единственное упоминание переменной во всём репозитории — `attendance.config.ts:77`. До сноса она была в обоих файлах (зафиксировано в `.claude/reviews/2026-08-26_14-00-00_attendance-no-photo.md:29`).
- **Failure scenario:** Новый разработчик копирует `.env.example` в `.env` и поднимает бэкенд. `photoDir` уходит в дефолт `/data/attendance-photos` — абсолютный путь в корне ФС, на macOS и Linux без sudo не создаётся. `ensureRoot()` падает, ошибка уходит в лог (приложение не роняет, это верно), и **любая отметка прихода отвечает 503** «Хранилище кадров недоступно». Из чего складывается диагноз — не написано нигде, кроме doc-комментария в исходнике.
- **Проверено вживую:** локальный запуск этой ветки потребовал вручную дописать `ATTENDANCE_PHOTO_DIR=./data/attendance-photos` в `backend/.env`.
- **Suggested fix:** Строка в `backend/.env.example` с комментарием, что в контейнере это точка монтирования тома, а локально — путь внутри проекта; строка в таблице `docs/ONBOARDING.md:105`. Заодно — M1 и M5 ниже, они про ту же строку.

---

## Hard Rules Violations

### H1. Комментарий у `deleteShift` описывает поведение, противоположное коду

- **Rule source:** `.claude/rules/code-quality.md` §3 «комментарий объясняет *почему*»; `.claude/rules/self-review.md` §8 «Code hygiene», §11 «Перечитал diff целиком»
- **Where:** `backend/src/attendance/attendance.service.ts:462-469`
- **Violation:**

  ```ts
  /**
   * Удаление смены.
   *
   * После сноса съёмки удалять нечего, кроме самой строки: прежде отсюда же
   * стирался кадр прихода. ...
   */
  async deleteShift(shiftId: number): Promise<void> {
    ...
    if (shift.checkinPhoto !== null) {
      await this.photos.deleteByRelativePath(shift.checkinPhoto);   // ← как раз стирается
    }
  ```

  Doc-комментарий остался от снесённой версии и теперь прямо врёт. Опаснее обычного мусора: следующий, кто откроет метод, прочитает «удалять нечего» и может снять удаление файла как лишнее — тогда кадры уволенных и удалённых смен останутся на диске навсегда.
- **Suggested fix:** Переписать комментарий под факт: строка удаляется, кадр удаляется вслед за ней, предварительное чтение отличает «смены не было» от «удалили».

### H2. Осиротевший дубль doc-комментария в конфиге

- **Rule source:** `.claude/rules/self-review.md` §8 «Нет закомментированного кода», §11 «Перечитал diff целиком»
- **Where:** `backend/src/attendance/attendance.config.ts:68`
- **Violation:**

  ```ts
  /** Каталог для кадров. Внутри контейнера — том, а не слой образа. */

  /**
   * Каталог кадров. В контейнере это точка монтирования тома `attendance_photos`: ...
   */
  get photoDir(): string {
  ```

  Первый комментарий ни к чему не привязан — остаток черновика, попавший в коммит. Ровно то, что ловит пункт «перечитал diff целиком».
- **Suggested fix:** Удалить первую строку.

---

## Minor Findings

- **M1** `backend/.gitignore` — каталога кадров в игноре нет. Дефолт `/data/...` абсолютный, но `.env.example` (после C3) будет предлагать локальный относительный путь; тогда селфи сотрудников окажутся untracked-файлами в рабочей копии, а проект работает через `git add -A`. Попадание фотографий в историю git необратимо. Добавить `/data/` вместе с фиксом C3.
- **M2** `backend/src/attendance/photo-storage.ts:113-117` — каталог кадра строится по UTC (`getUTCFullYear/Month/Date`), а `workDate` смены — по зоне приложения (`work-date.ts`, Asia/Bishkek, UTC+6). Отметка раньше 06:00 по Бишкеку кладёт файл в папку предыдущего дня. На выдачу не влияет (в БД лежит полный относительный путь), но ручной разбор архива на диске введёт в заблуждение. Строить путь той же функцией, что и `workDate`.
- **M3** `backend/src/attendance/attendance.service.ts:176` — `commit(staged)` вызывается после того, как `INSERT` уже зафиксирован, и его исключение никем не ловится. При падении `rename` сотрудник получает 500 и уверен, что отметка не прошла, — а строка есть, и повторная попытка упрётся в `one_shift_per_day`. Вероятность низкая (rename в пределах каталога), последствие непропорционально: день отмечен, человек об этом не знает. Ловить, логировать и возвращать `opened` — смена реальна, кадра у неё нет, и это уже законное состояние.
- **M4** `frontend/src/shared/lib/test-utils.tsx` — `stubCamera` присваивает `HTMLCanvasElement.prototype.getContext` и `toBlob` напрямую и переопределяет `videoWidth/videoHeight` через `Object.defineProperty`. `vi.restoreAllMocks()` это не откатывает, а хелпер лежит в `shared` и будет вызван из будущих тестов: любой тест в том же файле после него получит подменённый `getContext`. Перевести на `vi.spyOn`.
- **M5** `docs/ONBOARDING.md:105` — в таблице переменных учёта дня всё ещё стоят `OFFICE_LAT`, `OFFICE_LON`, `OFFICE_RADIUS_M`. Геопозиция из проекта убрана, этих переменных нет ни в коде, ни в `.env.example`. Строка правится в рамках C3 — заодно убрать мёртвые.
- **M6** `frontend/src/shared/lib/use-camera.ts:126-134` — у `start` нет защиты от наложения вызовов: два быстрых `start` подряд (например, дребезг `visibilitychange`) открывают два потока, а `stop()` в начале второго срабатывает раньше, чем первый успел записаться в `streamRef`. Треки первого не останавливаются — камера остаётся занятой. Нужен счётчик поколения, как `cancelled` в эффекте на строке 147.

---

## Чисто по остальным измерениям

- **Безопасность (D10):** маршрут `GET attendance/activity/photo/:shiftId` закрыт `@RequirePermission('attendance.view')`, тест-страж прав пересчитан осознанно (9 → 10). `resolvePath` отбивает выход за корень хранилища и покрыт тестом. Подпись JPEG проверяется вместо доверия `content-type`. Порядок маршрутов в админ-контроллере конфликтов не даёт — `photo` и `employee` литеральные первые сегменты.
- **Целостность данных:** порядок stage → insert → commit/discard верен, сирот не оставляет; проверено вживую (1 файл до и после дубля отметки, ноль `.part`).
- **Миграция:** `nullable` обоснован — 16 существующих смен без кадра; `down` обратим; согласована с `shift.entity.ts`.
- **Том `attendance_photos`:** закрывает прежний дефект, из `docs/ARCHITECTURE.md` убрана инструкция `rm -rf /data/attendance-photos`, которая после появления тома стёрла бы кадры всей организации.
- **FSD:** `widgets/workday-card` → `features/capture-checkin` — направление верное. `useCamera` в `shared/lib` оправдан двумя потребителями.

---

## Blast Radius Analysis

Критичный flow №5 из `CLAUDE.md` — «Отметка рабочего дня». C1 ломает восстановление после отказа в доступе только на веб-входе; сотрудник с отказом остаётся без отметки на сайте, но может отметиться из Telegram — полного блока нет. C2 не мешает отметиться, но держит камеру открытой на чужих экранах: репутационный, а не функциональный ущерб. C3 бьёт по новой установке и по любому окружению, где переменная не задана явно: там отметка отвечает 503 целиком. Прод текущим `.env` не затронут только потому, что дефолт совпадает с точкой монтирования тома, — но это совпадение, а не документированный контракт.

---

## Verdict Rationale

Ядро — хранилище, миграция, том, права, порядок stage/commit — сделано верно и проверено вживую. Но два входа в одну функцию ведут себя по-разному в состояниях отказа (C1), управление жизненным циклом камеры потеряно при переносе хука в `shared` (C2), и один пункт собственного плана не выполнен, из-за чего установка с нуля упирается в 503 без диагностики (C3). Ни одно из трёх не блокирует деплой необратимо, поэтому не BLOCK, но выкатывать в таком виде нельзя.

---

## Next Action

**NEEDS_FIX** → ship-it, итерация 2: C1, C2, C3, H1, H2 обязательны; M1 и M5 закрываются тем же движением, что и C3; M2, M3, M4, M6 — по возможности. Тесты на путь восстановления камеры и на её освобождение после отметки — обязательная часть фикса, без них C1 и C2 вернутся.
