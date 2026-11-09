import { useTranslation } from 'react-i18next'
import { useEffect, useState, type FormEvent } from 'react'
import { KeyRound, TriangleAlert } from 'lucide-react'
import {
  Button,
  DatePicker,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  PasswordInput,
} from '@/shared/ui'
import { isAcceptableBirthDate } from '@/shared/lib'
import { useCompleteSetup, useCurrentUser, type ProfileField } from '@/entities/session'
import { clearSetupDraft, loadSetupDraft, saveSetupDraft } from '../model/setup-draft'

const MIN_PASSWORD_LENGTH = 6

export function AccountSetupDialog() {
  const { data: user } = useCurrentUser()
  // Отложенные поля живут только в этой сессии: сервер о них не знает, и в
  // следующий вход мастер спросит снова.
  const [profileSkipped, setProfileSkipped] = useState(false)

  const needsPassword = user?.mustChangePassword === true
  const allMissing = (user?.missingProfile ?? []).filter((field) => field !== 'telegram')
  const missing = profileSkipped ? [] : allMissing
  const open = needsPassword || missing.length > 0

  if (!open || !user) return null

  return (
    <SetupForm
      userId={user.id}
      needsPassword={needsPassword}
      missing={missing}
      onSkipProfile={() => setProfileSkipped(true)}
    />
  )
}

// Сами поля. Монтируется только пока окно показывается, поэтому черновик
// читается ровно один раз и уже зная владельца.
function SetupForm({
  userId,
  needsPassword,
  missing,
  onSkipProfile,
}: {
  userId: number
  needsPassword: boolean
  missing: readonly ProfileField[]
  onSkipProfile: () => void
}) {
  const { t } = useTranslation()
  const setup = useCompleteSetup()

  // Черновик читается при создании состояния: сброс в эффекте показал бы пустые
  // поля на один кадр после возвращения из Telegram.
  const [draft] = useState(() => loadSetupDraft(userId))
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [profile, setProfile] = useState<Record<ProfileField, string>>(() => ({
    fullName: draft.fullName ?? '',
    birthDate: draft.birthDate ?? '',
    position: draft.position ?? '',
    telegram: '',
  }))

  // Возвращение из Telegram на телефоне часто означает перезагрузку вкладки.
  // Пароли сюда не попадают — см. setup-draft.ts.
  useEffect(() => {
    saveSetupDraft(userId, {
      fullName: profile.fullName,
      birthDate: profile.birthDate,
      position: profile.position,
    })
  }, [userId, profile.fullName, profile.birthDate, profile.position])

  const set = (field: ProfileField, value: string) =>
    setProfile((prev) => ({ ...prev, [field]: value }))

  const passwordOk =
    !needsPassword || (password.length >= MIN_PASSWORD_LENGTH && password === confirm)
  // Пустая дата допустима (её отложили); будущая или раньше 1900 года — нет,
  // сервер её всё равно отвергнет.
  const birthDateInvalid =
    profile.birthDate.length > 0 && !isAcceptableBirthDate(profile.birthDate)
  const profileOk = !(missing.includes('birthDate') && birthDateInvalid)
  const canSubmit = passwordOk && profileOk && !setup.isPending

  function onSubmit(event: FormEvent) {
    event.preventDefault()
    if (!canSubmit) return

    // Telegram сюда не попадает: его нельзя ввести, его записывает бот.
    const filled: Partial<Record<ProfileField, string>> = {}
    for (const field of missing) {
      if (field === 'telegram') continue
      if (profile[field].length > 0) filled[field] = profile[field]
    }

    const payload = {
      ...filled,
      newPassword: needsPassword ? password : undefined,
    }

    // Отправлять нечего — человек только отложил профиль. Пустой запрос сервер
    // и так отвергает, поэтому просто закрываем окно.
    if (Object.values(payload).every((value) => value === undefined)) {
      onSkipProfile()
      return
    }

    // Отметка «отложил» ставится только после успеха: если сохранение упадёт,
    // поля не должны исчезнуть на второй попытке. По той же причине черновик
    // стирается здесь, а не при отправке.
    setup.mutate(payload, {
      onSuccess: () => {
        clearSetupDraft()
        onSkipProfile()
      },
    })
  }

  // Временный пароль — единственное, без чего дальше нельзя: только тогда окно
  // не закрывается. Недостающий профиль можно отложить и крестиком, и Escape.
  const dismissible = !needsPassword

  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next && dismissible) onSkipProfile()
      }}
    >
      <DialogContent
        hideClose={!dismissible}
        onEscapeKeyDown={(event) => {
          if (!dismissible) event.preventDefault()
        }}
        onInteractOutside={(event) => {
          if (!dismissible) event.preventDefault()
        }}
        onPointerDownOutside={(event) => {
          if (!dismissible) event.preventDefault()
        }}
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <KeyRound className="size-4" />
            {needsPassword ? 'Смените пароль' : 'Заполните профиль'}
          </DialogTitle>
          <DialogDescription>
            {needsPassword
              ? 'Вы вошли с временным паролем. Задайте новый, чтобы продолжить.'
              : 'В профиле не хватает данных. Заполните их или пропустите — спросим при следующем входе.'}
          </DialogDescription>
        </DialogHeader>

        <form className="flex flex-col gap-4" onSubmit={onSubmit}>
          {missing.includes('fullName') ? (
            <div className="space-y-1.5">
              <Label htmlFor="setup-full-name">{t('fields.fio')}</Label>
              <Input
                id="setup-full-name"
                autoFocus={!needsPassword}
                value={profile.fullName}
                onChange={(event) => set('fullName', event.target.value)}
              />
            </div>
          ) : null}

          {missing.includes('birthDate') ? (
            <div className="space-y-1.5">
              <Label htmlFor="setup-birth-date">{t('fields.birthDate')}</Label>
              <DatePicker
                id="setup-birth-date"
                className="w-full"
                allowEmpty
                invalid={birthDateInvalid}
                value={profile.birthDate}
                onChange={(next) => set('birthDate', next)}
              />
              {birthDateInvalid ? (
                <p className="text-xs text-destructive">{t('fields.birthDateInvalid')}</p>
              ) : null}
            </div>
          ) : null}

          {missing.includes('position') ? (
            <div className="space-y-1.5">
              <Label htmlFor="setup-position">{t('fields.position')}</Label>
              <Input
                id="setup-position"
                value={profile.position}
                onChange={(event) => set('position', event.target.value)}
              />
            </div>
          ) : null}

          {needsPassword ? (
            <>
              <div className="space-y-1.5">
                <Label htmlFor="setup-password">{t('instagram.passwordHint')}</Label>
                <PasswordInput
                  id="setup-password"
                  autoComplete="new-password"
                  autoFocus
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
                {password.length > 0 && password.length < MIN_PASSWORD_LENGTH ? (
                  <p className="text-xs text-destructive">
                    Минимум {MIN_PASSWORD_LENGTH} символов.
                  </p>
                ) : null}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="setup-confirm">{t('setup.povtoriteParol')}</Label>
                <PasswordInput
                  id="setup-confirm"
                  autoComplete="new-password"
                  value={confirm}
                  onChange={(event) => setConfirm(event.target.value)}
                />
                {confirm.length > 0 && confirm !== password ? (
                  <p className="text-xs text-destructive">{t('setup.paroliNeSovpadayut')}</p>
                ) : null}
              </div>
            </>
          ) : null}

          {setup.isError ? (
            <p className="flex items-center gap-1.5 text-sm text-destructive">
              <TriangleAlert className="size-4 shrink-0" />
              {setup.error.message}
            </p>
          ) : null}

          <Button type="submit" disabled={!canSubmit}>
            {setup.isPending
              ? 'Сохраняю…'
              : !needsPassword && missing.every((field) => profile[field].length === 0)
                ? 'Заполню позже'
                : 'Сохранить'}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  )
}
