# Plan Review — cicd-autodeploy (iter 2)

**Verdict:** `APPROVE_WITH_CHANGES` · **Applied fixes:** 3 · **Failed assumptions:** 0

## Critical Findings
### C1. Concurrency на уровне workflow ломает очередь выкаток
- **Dimension:** 6 Failure Mode
- **Problem:** после iter 1 workflow бежит на всех ветках. В группе concurrency GitHub держит одну ожидающую запись и вытесняет прежнюю: push feature-ветки отменил бы ожидающий прогон `main` — выкатка пропала бы молча.
- **Applied:** Yes — concurrency перенесён на job `deploy`.

## Missing Steps (applied)
- M1. `scripts/server-release.sh` коммитится исполняемым (100755) — `deploy.sh` и CI зовут его как `./scripts/...`.
- M2. Критерий «гейты зелёные локально» → «в чистом клоне» (согласовано с шагом 2).

## Next Action
Повторный `/review-plan`.
