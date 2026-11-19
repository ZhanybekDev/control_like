import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { PositionsPicker } from '@/entities/config-option'
import { useCreateNotice, type NoticeKind } from '@/entities/mandatory-notice'
import { useZoomStatus } from '@/entities/zoom'
import { cn } from '@/shared/lib'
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
  Switch,
  Textarea,
  useToast,
} from '@/shared/ui'

const URL_PATTERN = /^https?:\/\/\S+$/i
// Как на сервере (`parseZoomLink`): разовая встреча, не личная комната.
const ZOOM_PATTERN = /^https:\/\/([\w-]+\.)?zoom\.us\/[jw]\/\d{9,12}\/?(\?\S*)?$/i

/**
 * Новое обязательное уведомление: заголовок, текст и/или ссылка, кому — по
 * должностям из «Конфигурации» и/или поимённо.
 *
 * Тип «Zoom-встреча»: вместо обычной ссылки — ссылка на разовую встречу
 * Zoom; сервер регистрирует получателей в Zoom под названием их ПССИ, время
 * берёт из самой встречи. Текст необязателен. Отправляется сразу: люди с этими должностями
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
  const [kind, setKind] = useState<NoticeKind>('regular')
  const isZoom = kind === 'zoom'
  const zoomStatus = useZoomStatus(open && isZoom)
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [titleKy, setTitleKy] = useState('')
  const [bodyKy, setBodyKy] = useState('')
  const [pssiRoster, setPssiRoster] = useState(false)
  const [link, setLink] = useState('')
  const [positions, setPositions] = useState<string[]>([])
  const [people, setPeople] = useState<number[]>([])

  const linkValue = link.trim()
  const linkValid = isZoom
    ? linkValue === '' || ZOOM_PATTERN.test(linkValue)
    : linkValue === '' || URL_PATTERN.test(linkValue)
  const zoomNotConnected = isZoom && zoomStatus.data?.configured === false
  const rosterLinkMissing = !isZoom && pssiRoster && linkValue === ''
  const valid =
    title.trim() !== '' &&
    (isZoom
      ? linkValue !== '' && !zoomNotConnected
      : body.trim() !== '' || linkValue !== '') &&
    linkValid &&
    !rosterLinkMissing &&
    (positions.length > 0 || people.length > 0)

  const reset = (): void => {
    setKind('regular')
    setTitle('')
    setBody('')
    setTitleKy('')
    setBodyKy('')
    setPssiRoster(false)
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
                kind,
                title: title.trim(),
                body: body.trim(),
                titleKy: titleKy.trim() === '' ? null : titleKy.trim(),
                bodyKy: bodyKy.trim() === '' ? null : bodyKy.trim(),
                pssiRoster: !isZoom && pssiRoster,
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
          <div
            role="radiogroup"
            aria-label={t('notices.create.kind')}
            className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1"
          >
            {(['regular', 'zoom'] as const).map((value) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={kind === value}
                onClick={() => {
                  setKind(value)
                  setLink('')
                }}
                className={cn(
                  'rounded-md px-3 py-1.5 text-sm transition-colors',
                  kind === value
                    ? 'bg-background font-medium shadow-sm'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {t(`notices.create.kinds.${value}`)}
              </button>
            ))}
          </div>
          {zoomNotConnected ? (
            <p role="alert" className="text-sm text-destructive">
              {t('notices.create.zoomNotConnected')}
            </p>
          ) : null}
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
            <Label htmlFor="notice-title-ky">{t('notices.create.headingKy')}</Label>
            <Input
              id="notice-title-ky"
              value={titleKy}
              maxLength={200}
              onChange={(event) => setTitleKy(event.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="notice-body-ky">{t('notices.create.bodyKy')}</Label>
            <Textarea
              id="notice-body-ky"
              value={bodyKy}
              rows={3}
              maxLength={5000}
              onChange={(event) => setBodyKy(event.target.value)}
            />
            <p className="text-xs text-muted-foreground">
              {t('notices.create.kyHint')}
            </p>
          </div>
          {!isZoom ? (
            <div className="flex items-start justify-between gap-3 rounded-lg border p-3">
              <div className="space-y-1">
                <Label htmlFor="notice-pssi-roster">
                  {t('notices.create.pssiRoster')}
                </Label>
                <p className="text-xs text-muted-foreground">
                  {t('notices.create.pssiRosterHint')}
                </p>
              </div>
              <Switch
                id="notice-pssi-roster"
                checked={pssiRoster}
                onCheckedChange={setPssiRoster}
              />
            </div>
          ) : null}
          <div className="space-y-2">
            <Label htmlFor="notice-link">
              {isZoom ? t('notices.create.zoomLink') : t('notices.create.link')}
            </Label>
            <Input
              id="notice-link"
              type="url"
              inputMode="url"
              value={link}
              onChange={(event) => setLink(event.target.value)}
              placeholder={isZoom ? 'https://us06web.zoom.us/j/…' : 'https://'}
              aria-invalid={!linkValid}
            />
            {rosterLinkMissing ? (
              <p className="text-xs text-destructive">
                {t('notices.create.pssiRosterLinkRequired')}
              </p>
            ) : !linkValid ? (
              <p className="text-xs text-destructive">
                {isZoom
                  ? t('notices.create.zoomLinkInvalid')
                  : t('notices.create.linkInvalid')}
              </p>
            ) : (
              <p className="text-xs text-muted-foreground">
                {isZoom
                  ? t('notices.create.zoomLinkHint')
                  : t('notices.create.linkHint')}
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
