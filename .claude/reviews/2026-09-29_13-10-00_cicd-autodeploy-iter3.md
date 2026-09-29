# Plan Review — cicd-autodeploy (iter 3)

**Verdict:** `APPROVE` · **Applied fixes:** 0 · **Probed assumptions:** 14 · **Failed:** 0

Перепроверено после iter 2: граф jobs (`checks` → `deploy` с `needs` и `if: refs/heads/main`),
`workflow_dispatch` с не-main ветки даёт skipped deploy; concurrency только на deploy;
исключения rsync покрывают `.env` и `.whatsapp-auth` на любой глубине, `--delete` их не трогает;
health-окно 60 с совпадает с работающим `deploy.sh`; очередь self-hosted при выключенном
сервере — до 24 ч, после включения выкатка пройдёт сама. Hard Rules: research есть,
ветка от свежего `main` (git-branch.md правится под реальность), self-review и гейты в плане.
Замечаний нет.
