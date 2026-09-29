# Code Review — cicd-autodeploy (iteration 2)

**Verdict:** `APPROVE` · **Blocking:** 0 · **Critical:** 0 · **Minor:** 1 · **Hard Rules:** 0

- C1 закрыт: процедура переустановки в `docs/DEPLOY.md` исполнена буквально на сервере —
  служба снята, локальная регистрация стёрта, `config.sh --replace` прошёл, раннер один и `online`.
- M1 закрыт: `persist-credentials: false` на чекауте deploy.
- Перепроверено: вытеснение ожидающих прогонов в группе `production-deploy` — при трёх
  push подряд средний отменяется, выкатывается последний, содержащий его изменения; это
  желаемое поведение. `workflow_dispatch` с не-main ветки — deploy skipped.
- `actionlint`, `shellcheck` — чисто.

## Minor (осталось)
- M2 PostgreSQL 18 локально против 17 в CI — закрывается первым живым прогоном.
