import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Loader2, Save, TriangleAlert } from 'lucide-react'
import { Button, DialogClose, Input, Label } from '@/shared/ui'
import {
  INSTAGRAM_COOKIE_FIELDS,
  useUpdateInstagramCookies,
  type InstagramCookieField,
  type InstagramCookies,
} from '@/entities/instagram'

interface Props {
  initial: InstagramCookies
  onSuccess: () => void
}

export function InstagramCookiesEditor({ initial, onSuccess }: Props) {
  const { t } = useTranslation()
  const update = useUpdateInstagramCookies()
  const [values, setValues] = useState<InstagramCookies>(initial)

  function setField(name: InstagramCookieField, value: string) {
    setValues((current) => ({ ...current, [name]: value }))
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault()
    update.mutate(values, {
      onSuccess: (status) => {
        if (status.status === 'ok') onSuccess()
      },
    })
  }

  const canSubmit = INSTAGRAM_COOKIE_FIELDS.filter((f) => f.required).every(
    (f) => values[f.name].trim().length > 0,
  )

  // The save succeeded but Instagram still rejects the session — keep the modal
  // open and tell the user the values are still wrong.
  const savedButInvalid = update.isSuccess && update.data.status !== 'ok'

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div className="grid max-h-[50vh] gap-3 overflow-y-auto pr-1 sm:grid-cols-2">
        {INSTAGRAM_COOKIE_FIELDS.map((field) => (
          <div key={field.name} className="space-y-1">
            <Label htmlFor={`ig-${field.name}`} className="font-mono text-xs">
              {field.name}
              {field.required ? (
                <span className="text-destructive"> *</span>
              ) : null}
            </Label>
            <Input
              id={`ig-${field.name}`}
              value={values[field.name]}
              onChange={(event) => setField(field.name, event.target.value)}
              className="font-mono text-xs"
              autoComplete="off"
              spellCheck={false}
            />
          </div>
        ))}
      </div>

      {update.isError ? (
        <p className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          <TriangleAlert className="size-4 shrink-0" />
          {update.error.message}
        </p>
      ) : null}
      {savedButInvalid ? (
        <p className="flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-600 dark:text-amber-400">
          <TriangleAlert className="size-4 shrink-0" />
          {t('instagram.proverCookieChastObyazatelnyh')}
        </p>
      ) : null}

      <div className="flex justify-end gap-2">
        <DialogClose asChild>
          <Button type="button" variant="ghost">
            {t('common.cancel')}
          </Button>
        </DialogClose>
        <Button type="submit" disabled={update.isPending || !canSubmit}>
          {update.isPending ? <Loader2 className="animate-spin" /> : <Save />}
          {t('common.save')}
        </Button>
      </div>
    </form>
  )
}
