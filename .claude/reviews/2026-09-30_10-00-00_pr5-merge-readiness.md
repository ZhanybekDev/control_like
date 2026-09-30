# Plan Review — pr5-merge-readiness (iter 1)

**Verdict:** `APPROVE_WITH_CHANGES` · **Applied fixes:** 3 · **Probed:** 9 · **Failed:** 0

## Critical
- **C1 (D6 Failure Mode).** `KPD_MINIAPP_URL` удалялась до merge: перезапуск старого бэкенда в окне до выкатки (сервер уже терял питание 25.09) снял бы кнопки меню у всех. → удаляется после зелёной выкатки.
- **C2 (D10 Input Quality / безопасность прода).** VAPID через `npx web-push` на проде = скачивание и исполнение пакета из интернета на сервере. Пакет уже будет в образе backend после выкатки, а VAPID необязателен → генерация после выкатки внутри контейнера.

## Missing Steps
- **M1.** Откат при красной выкатке: `git revert -m 1` + push; миграции PR аддитивны.

## Проверено
`env_file: .env` у backend; `location = /app` → `app.html`; `MyDay.day`; единственный пользователь `kpdCard.noAnswer/serverSilent`; ffmpeg через `spawn` без shell.
