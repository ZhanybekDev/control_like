import { useState, type FormEvent } from 'react'
import { Plus, TriangleAlert } from 'lucide-react'
import { ApiError } from '@/shared/api'
import { Button, Input, Label } from '@/shared/ui'
import {
  isValidKgPhone,
  normalizeKgPhone,
  isValidTelegramUsername,
  normalizeTelegramUsername,
} from '@/shared/lib'
import { useAccounts, useCreateAccount } from '@/entities/account'

export function AddAccountForm({ onSuccess }: { onSuccess?: () => void } = {}) {
  const create = useCreateAccount()
  const { data: accounts } = useAccounts()
  const [username, setUsername] = useState('')
  const [fullName, setFullName] = useState('')
  const [telegram, setTelegram] = useState('')
  const [phone, setPhone] = useState('')

  // Backend stores usernames normalized (trimmed, lowercased) and rejects dupes
  // with 409; we mirror that comparison client-side to block it before submit.
  const normalizedUsername = username.trim().toLowerCase()
  const usernameTaken =
    normalizedUsername.length > 0 &&
    (accounts?.some((a) => a.username === normalizedUsername) ?? false)

  const phoneValid = isValidKgPhone(phone)
  const phoneTouched = phone.trim().length > 0
  const telegramValid =
    telegram.trim().length === 0 || isValidTelegramUsername(telegram)
  const canSubmit =
    username.trim().length > 0 && phoneValid && telegramValid && !usernameTaken

  // A duplicate can still slip past the client check (stale cache / race), so
  // surface the server's 409 with the same localized message instead of raw text.
  const errorMessage = create.isError
    ? create.error instanceof ApiError && create.error.status === 409
      ? 'Этот аккаунт уже есть в списке.'
      : create.error.message
    : null

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (!canSubmit) return
    await create.mutateAsync(
      {
        username: username.trim(),
        fullName: fullName.trim() || undefined,
        telegramUsername: telegram.trim()
          ? normalizeTelegramUsername(telegram)
          : undefined,
        phone: normalizeKgPhone(phone),
      },
      {
        onSuccess: () => {
          setUsername('')
          setFullName('')
          setTelegram('')
          setPhone('')
          onSuccess?.()
        },
      },
    )
  }

  return (
    <form className="flex flex-col gap-4" onSubmit={onSubmit}>
      <div className="space-y-1.5">
        <Label htmlFor="username">Username</Label>
        <Input
          id="username"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          placeholder="john.doe"
          aria-invalid={usernameTaken}
        />
        {usernameTaken ? (
          <p className="text-sm text-destructive">
            Этот аккаунт уже есть в списке.
          </p>
        ) : null}
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="fullName">Имя</Label>
        <Input
          id="fullName"
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
          placeholder="John Doe"
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="telegram">Telegram</Label>
        <Input
          id="telegram"
          value={telegram}
          onChange={(e) => setTelegram(e.target.value)}
          placeholder="@username"
          aria-invalid={telegram.trim().length > 0 && !telegramValid}
        />
        {telegram.trim().length > 0 && !telegramValid ? (
          <p className="text-sm text-destructive">
            Логин: латинские буквы, цифры, «_», 5–32 символа.
          </p>
        ) : null}
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="phone">Телефон</Label>
        <Input
          id="phone"
          inputMode="tel"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder="+996XXXXXXXXX"
          aria-invalid={phoneTouched && !phoneValid}
        />
        {phoneTouched && !phoneValid ? (
          <p className="text-sm text-destructive">
            Введи номер в формате +996XXXXXXXXX.
          </p>
        ) : null}
      </div>

      {errorMessage ? (
        <div className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          <TriangleAlert className="size-4" />
          {errorMessage}
        </div>
      ) : null}

      <Button
        type="submit"
        className="w-full"
        disabled={create.isPending || !canSubmit}
      >
        <Plus />
        {create.isPending ? 'Добавляю…' : 'Добавить'}
      </Button>
    </form>
  )
}
