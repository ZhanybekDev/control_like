import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, Loader2, Save, TriangleAlert } from 'lucide-react'
import { Button, Input, Label, PasswordInput } from '@/shared/ui'
import {
  useInstagramCredentials,
  useUpdateInstagramCredentials,
  type UpdateInstagramCredentials,
} from '@/entities/instagram'

type SecretField = 'password' | 'totpSeed'

/**
 * `stored` — leave the saved value alone (field omitted from the payload).
 * `editing` — replace it with what was typed; an empty box stays a no-op, so
 *   opening the editor and saving without typing cannot wipe a secret.
 * `cleared` — remove it deliberately (sends the empty string the API expects).
 */
type SecretState = { mode: 'stored' | 'editing' | 'cleared'; value: string }

const UNTOUCHED: SecretState = { mode: 'stored', value: '' }

// Only an explicit clear, or a non-empty replacement, changes anything.
function secretPayload(state: SecretState): string | undefined {
  if (state.mode === 'cleared') return ''
  if (state.mode === 'editing' && state.value.length > 0) return state.value
  return undefined
}

// A stored secret is never sent back to the browser, so the form shows whether
// one exists and only reveals an input once the admin chooses to replace it.
function SecretRow({
  id,
  label,
  hint,
  isSet,
  state,
  onEdit,
  onChange,
  onClear,
  onKeep,
}: {
  id: string
  label: string
  hint: string
  isSet: boolean
  state: SecretState
  onEdit: () => void
  onChange: (next: string) => void
  onClear: () => void
  onKeep: () => void
}) {
  const { t } = useTranslation()
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      {state.mode === 'editing' ? (
        <div className="space-y-1.5">
          <PasswordInput
            id={id}
            autoComplete="new-password"
            spellCheck={false}
            value={state.value}
            onChange={(event) => onChange(event.target.value)}
            placeholder={hint}
          />
          <Button type="button" variant="ghost" size="sm" onClick={onKeep}>
            {t('instagram.otmenitIzmenenie')}
          </Button>
        </div>
      ) : state.mode === 'cleared' ? (
        <div className="flex items-center gap-2 text-sm">
          <span className="text-destructive">
            {t('instagram.secretWillClear')}
          </span>
          <Button type="button" variant="ghost" size="sm" onClick={onKeep}>
            {t('mailings.cancelSending')}
          </Button>
        </div>
      ) : (
        <div className="flex items-center gap-2 text-sm">
          <span
            className={
              isSet
                ? 'inline-flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400'
                : 'text-muted-foreground'
            }
          >
            {isSet ? <Check className="size-4" /> : null}
            {isSet ? t('instagram.secretSet') : t('instagram.secretNotSet')}
          </span>
          <Button type="button" variant="ghost" size="sm" onClick={onEdit}>
            {isSet ? t('common.edit') : t('instagram.setSecret')}
          </Button>
          {isSet ? (
            <Button type="button" variant="ghost" size="sm" onClick={onClear}>
              {t('instagram.ochistit')}
            </Button>
          ) : null}
        </div>
      )}
    </div>
  )
}

export function InstagramCredentialsForm({ enabled }: { enabled: boolean }) {
  const { t } = useTranslation()
  const credentials = useInstagramCredentials(enabled)
  const update = useUpdateInstagramCredentials()

  const [username, setUsername] = useState<string | null>(null)
  const [secrets, setSecrets] = useState<Record<SecretField, SecretState>>({
    password: UNTOUCHED,
    totpSeed: UNTOUCHED,
  })

  if (credentials.isPending) {
    return (
      <div className="flex justify-center py-6">
        <Loader2 className="size-5 animate-spin text-muted-foreground" />
      </div>
    )
  }

  if (credentials.isError) {
    return (
      <p className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
        <TriangleAlert className="size-4 shrink-0" />
        {credentials.error.message}
      </p>
    )
  }

  const stored = credentials.data
  // null means untouched, so an unedited field is left out of the payload
  // entirely rather than being resent as its current value.
  const editedUsername = username ?? stored.username

  function setSecret(field: SecretField, next: SecretState) {
    setSecrets((current) => ({ ...current, [field]: next }))
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault()

    const payload: UpdateInstagramCredentials = {
      ...(username !== null && username !== stored.username
        ? { username }
        : {}),
      ...(secretPayload(secrets.password) !== undefined
        ? { password: secretPayload(secrets.password) }
        : {}),
      ...(secretPayload(secrets.totpSeed) !== undefined
        ? { totpSeed: secretPayload(secrets.totpSeed) }
        : {}),
    }
    if (Object.keys(payload).length === 0) return

    update.mutate(payload, {
      onSuccess: () => {
        setUsername(null)
        setSecrets({ password: UNTOUCHED, totpSeed: UNTOUCHED })
      },
    })
  }

  const dirty =
    (username !== null && username !== stored.username) ||
    secretPayload(secrets.password) !== undefined ||
    secretPayload(secrets.totpSeed) !== undefined

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor="ig-login-username">{t('instagram.loginInstagram')}</Label>
        <Input
          id="ig-login-username"
          value={editedUsername}
          autoComplete="off"
          spellCheck={false}
          onChange={(event) => setUsername(event.target.value)}
        />
      </div>

      <SecretRow
        id="ig-login-password"
        label={t('login.password')}
        hint={t('instagram.passwordHint')}
        isSet={stored.hasPassword}
        state={secrets.password}
        onEdit={() => setSecret('password', { mode: 'editing', value: '' })}
        onChange={(next) =>
          setSecret('password', { mode: 'editing', value: next })
        }
        onClear={() => setSecret('password', { mode: 'cleared', value: '' })}
        onKeep={() => setSecret('password', UNTOUCHED)}
      />

      <SecretRow
        id="ig-login-totp"
        label={t('instagram.totpKey')}
        hint={t('instagram.totpHint')}
        isSet={stored.hasTotp}
        state={secrets.totpSeed}
        onEdit={() => setSecret('totpSeed', { mode: 'editing', value: '' })}
        onChange={(next) =>
          setSecret('totpSeed', { mode: 'editing', value: next })
        }
        onClear={() => setSecret('totpSeed', { mode: 'cleared', value: '' })}
        onKeep={() => setSecret('totpSeed', UNTOUCHED)}
      />

      <p className="text-xs text-muted-foreground">
        {t('instagram.parolIKlyuchFa')}
      </p>

      {update.isError ? (
        <p className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          <TriangleAlert className="size-4 shrink-0" />
          {update.error.message}
        </p>
      ) : null}

      <div className="flex justify-end">
        <Button type="submit" disabled={!dirty || update.isPending}>
          {update.isPending ? <Loader2 className="animate-spin" /> : <Save />}
          {t('common.save')}
        </Button>
      </div>
    </form>
  )
}
