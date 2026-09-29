# Доступ к репозиторию

## Репозиторий

`https://github.com/ZhanybekDev/control_like` — **приватный**. Владелец: `ZhanybekDev`. Ветка одна — `main`; push в неё выкатывает прод (см. [`DEPLOY.md`](DEPLOY.md)).

## Как выдать доступ новому разработчику

GitHub не умеет приглашать в личный (не организационный) репозиторий по адресу электронной почты через API — нужен **логин на GitHub**. Поиск по почте работает только если человек сделал её публичной в настройках профиля, поэтому логин проще спросить напрямую.

```bash
# 1. Убедиться, что логин существует и это тот самый человек
gh api /users/<логин> --jq '{login,name,created_at,public_repos}'

# 2. Отправить приглашение (push — читать и писать, без прав администратора)
gh api -X PUT /repos/ZhanybekDev/control_like/collaborators/<логин> -f permission=push

# 3. Проверить, что приглашение ушло
gh api /repos/ZhanybekDev/control_like/invitations --jq '.[] | {invitee: .invitee.login, permissions}'
```

Приглашение приходит на почту и висит в https://github.com/notifications, пока человек его не примет.

### Уровни доступа

| Уровень | Что даёт | Кому |
|---|---|---|
| `pull` | Только чтение | Наблюдателям |
| `push` | Читать, писать, открывать PR | **Разработчикам — это уровень по умолчанию** |
| `admin` | Плюс настройки репозитория и управление доступами | Только владельцу |

### Проверить, у кого сейчас доступ

```bash
gh api /repos/ZhanybekDev/control_like/collaborators --jq '.[] | "\(.login) — \(.role_name)"'
gh api /repos/ZhanybekDev/control_like/invitations --jq '.[] | "\(.invitee.login) — приглашение не принято"'
```

### Отозвать доступ

```bash
gh api -X DELETE /repos/ZhanybekDev/control_like/collaborators/<логин>
```

## Первые шаги после принятия приглашения

1. Принять приглашение по ссылке из письма или на https://github.com/notifications.
2. Склонировать репозиторий и пройти [`ONBOARDING.md`](ONBOARDING.md) целиком.
3. Настроить подпись коммитов своим именем и почтой:
   ```bash
   git config user.name "Имя Фамилия"
   git config user.email "почта@example.com"
   ```
4. Работать в ветке от `dev`, MR открывать в `dev` (никогда не в `main`). Правила — `.claude/rules/git-branch.md`.

## Что в репозиторий не коммитится

- `backend/.env`, `frontend/.env` — секреты. Шаблоны — `*.env.example`.
- `node_modules/`, `dist/`, `backend/data/` — сборки и загруженные файлы.
- `.whatsapp-auth/` — сессия WhatsApp.

Куки Instagram, токен Telegram-бота и `JWT_SECRET` живут только в `.env` на машине разработчика и на сервере. Если секрет попал в коммит — его нужно считать скомпрометированным и перевыпустить, удаления из истории недостаточно.

## Статус на 25 августа 2026

Единственный коллаборатор — `ZhanybekDev` (владелец).

**Ожидает выдачи доступа:** `tatytygulovbatyrbek19@gmail.com`. Почта скрыта в настройках профиля, поэтому поиск по ней даёт ноль результатов, а пригласить по адресу через API нельзя. Единственный похожий аккаунт — `tatygulovbatyrbek19-ship-it` (обратите внимание: написание отличается от адреса — `tatygulov` против `tatytygulov`), профиль пустой, подтвердить личность по нему нечем. Приглашение **не отправлено**: ошибка означала бы выдачу приватной кодовой базы постороннему человеку.

Чтобы завершить — уточнить логин на GitHub и выполнить:

```bash
gh api -X PUT /repos/ZhanybekDev/control_like/collaborators/<логин> -f permission=push
```
