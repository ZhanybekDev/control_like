import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { PositionsPicker } from '@/entities/config-option'
import { useCreateNotice } from '@/entities/mandatory-notice'
import { PeoplePicker } from './people-picker'
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  Textarea,
  useToast,
} from '@/shared/ui'

const URL_PATTERN = /^https?:\/\/\S+$/i

/**
 * Новое обязательное уведомление: заголовок, текст и/или ссылка, кому — по
 * должностям из «Конфигурации» и/или поимённо. Отправляется сразу: люди с этими должностями
 * увидят его при следующем входе (или в течение пяти минут, если уже на
 * сайте).
 */
export function CreateNoticeDialog({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { t } = useTranslation()
  const { toast } = useToast()
  const create = useCreateNotice()
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [link, setLink] = useState('')
  const [positions, setPositions] = useState<string[]>([])
  const [people, setPeople] = useState<number[]>([])

  const linkValue = link.trim()
  const linkValid = linkValue === '' || URL_PATTERN.test(linkValue)
  const valid =
    title.trim() !== '' &&
    (body.trim() !== '' || linkValue !== '') &&
    linkValid &&
    (positions.length > 0 || people.length > 0)

  const reset = (): void => {
    setTitle('')
    setBody('')
    setLink('')
    setPositions([])
    setPeople([])
    create.reset()
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) reset()
        onOpenChange(next)
      }}
    >
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t('notices.create.title')}</DialogTitle>
          <DialogDescription>{t('notices.create.description')}</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault()
            if (!valid) return
            create.mutate(
              {
                title: title.trim(),
                body: body.trim(),
                linkUrl: linkValue === '' ? null : linkValue,
                positions,
                accountIds: people,
              },
              {
                onSuccess: () => {
                  toast({ title: t('notices.create.sent') })
                  reset()
                  onOpenChange(false)
                },
              },
            )
          }}
        >
          <div className="space-y-2">
            <Label htmlFor="notice-title">{t('notices.create.heading')}</Label>
            <Input
              id="notice-title"
              value={title}
              maxLength={200}
              onChange={(event) => setTitle(event.target.value)}
              placeholder={t('notices.create.headingPlaceholder')}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="notice-body">{t('notices.create.body')}</Label>
            <Textarea
              id="notice-body"
              value={body}
              rows={5}
              maxLength={5000}
              onChange={(event) => setBody(event.target.value)}
              placeholder={t('notices.create.bodyPlaceholder')}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="notice-link">{t('notices.create.link')}</Label>
            <Input
              id="notice-link"
              type="url"
              inputMode="url"
              value={link}
              onChange={(event) => setLink(event.target.value)}
              placeholder="https://"
              aria-invalid={!linkValid}
            />
            {!linkValid ? (
              <p className="text-xs text-destructive">
                {t('notices.create.linkInvalid')}
              </p>
            ) : (
              <p className="text-xs text-muted-foreground">
                {t('notices.create.linkHint')}
              </p>
            )}
          </div>
          <div className="space-y-2">
            <Label htmlFor="notice-positions">
              {t('notices.create.positions')}
            </Label>
            <PositionsPicker
              id="notice-positions"
              value={positions}
              onChange={setPositions}
              placeholder={t('notices.create.addPosition')}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="notice-people">{t('notices.create.people')}</Label>
            <PeoplePicker id="notice-people" value={people} onChange={setPeople} />
            <p className="text-xs text-muted-foreground">
              {t('notices.create.recipientsHint')}
            </p>
          </div>
          {create.error ? (
            <p role="alert" className="text-sm text-destructive">
              {create.error.message}
            </p>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              {t('common.cancel')}
            </Button>
            <Button type="submit" disabled={!valid || create.isPending}>
              {create.isPending ? t('common.saving') : t('notices.create.send')}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
