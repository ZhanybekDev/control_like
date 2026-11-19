import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  Minus,
  Plane,
  Plus,
  Undo2,
  X,
} from 'lucide-react'
import type { RosterEntry } from '@/entities/mandatory-notice'
import { ConfigOptionSelect, useNameLabels } from '@/entities/config-option'
import { cn } from '@/shared/lib'
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Input,
  PhoneInput,
} from '@/shared/ui'
import {
  draftProblems,
  filledAdded,
  findDuplicate,
  hasBadPhone,
  isBlankPerson,
  type AddedPerson,
  type RosterDraftState,
} from '../model/roster-draft'

type Direction = 'out' | 'in'

/** Командировка в строке списка: что знает сайт и что отметил старший. */
interface RowSecondment {
  direction: Direction
  pssiName: string
  /** Отметка старшего расходится с сайтом (или сайт о командировке не знает). */
  marked: boolean
}

const DIRECTION_ICON: Record<Direction, string> = {
  out: 'text-amber-600 dark:text-amber-400',
  in: 'text-sky-600 dark:text-sky-400',
}
/** Кнопки строки видны при наведении, фокусе и всегда — на сенсорных экранах. */
const HOVER_ONLY =
  'opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100'
/** Одна форма для всех кнопок строки: командировка, вычеркнуть, вернуть. */
const ROW_ACTION =
  'relative inline-flex size-6 shrink-0 items-center justify-center rounded-md border bg-background text-muted-foreground outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring [&_svg]:size-3'
/** Кружок на кнопке командировки: янтарный — от нас, голубой — к нам. */
const DIRECTION_DOT: Record<Direction, string> = {
  out: 'bg-amber-500',
  in: 'bg-sky-500',
}

function rowSecondment(
  entry: RosterEntry,
  mark: string | undefined,
): RowSecondment | null {
  const server = entry.secondment
  if (mark !== undefined) {
    return { direction: server?.direction ?? 'out', pssiName: mark, marked: true }
  }
  return server === null
    ? null
    : { direction: server.direction, pssiName: server.pssiName, marked: false }
}

/**
 * Состав ПССИ получателя с правками старшего: вычеркнуть, отметить
 * командировку, добавить нового. По «Готово» правки уходят в Word и
 * ответственному на сервер (`useRosterExport`).
 */
export function PssiRoster({
  pssiName,
  roster,
  editor,
  showEmpty,
}: {
  pssiName: string
  roster: readonly RosterEntry[]
  editor: RosterDraftState
  /** Подсветить незаполненные строки — после попытки нажать «Готово». */
  showEmpty: boolean
}) {
  const { t } = useTranslation()
  const names = useNameLabels()
  const [secondmentOf, setSecondmentOf] = useState<RosterEntry | null>(null)
  const { draft } = editor
  const pssiLabel = names.subdivision(pssiName)
  const count = roster.length - draft.removed.size + filledAdded(draft).length
  const { incomplete } = draftProblems(roster, draft)

  return (
    <div className="flex min-h-0 flex-col gap-2 rounded-lg border p-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-medium">
          {t('notices.roster.heading', { pssi: pssiLabel, count })}
        </p>
        <button
          type="button"
          aria-label={t('notices.roster.add')}
          title={t('notices.roster.add')}
          className={ROW_ACTION}
          onClick={editor.addPerson}
        >
          <Plus />
        </button>
      </div>
      {roster.length === 0 && draft.added.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('notices.roster.empty')}</p>
      ) : (
        <ol
          aria-label={t('notices.roster.listLabel')}
          className="max-h-[30vh] space-y-0.5 overflow-y-auto"
        >
          {roster.map((entry, index) => (
            <RosterRow
              key={entry.accountId}
              entry={entry}
              index={index}
              removed={draft.removed.has(entry.accountId)}
              secondment={rowSecondment(entry, draft.seconded.get(entry.accountId))}
              onToggleRemoved={() => editor.toggleRemoved(entry.accountId)}
              onOpenSecondment={() => setSecondmentOf(entry)}
            />
          ))}
          {draft.added.map((person, index) => (
            <AddedRow
              key={person.key}
              person={person}
              index={roster.length + index}
              duplicate={findDuplicate(person, roster, draft.added)}
              showEmpty={showEmpty && !isBlankPerson(person)}
              onChange={(patch) => editor.updatePerson(person.key, patch)}
              onRemove={() => editor.removePerson(person.key)}
            />
          ))}
        </ol>
      )}
      {showEmpty && incomplete ? (
        <p className="text-xs text-destructive">{t('notices.roster.fillAdded')}</p>
      ) : null}
      {secondmentOf !== null ? (
        <SecondmentDialog
          key={secondmentOf.accountId}
          entry={secondmentOf}
          ownPssi={pssiName}
          mark={draft.seconded.get(secondmentOf.accountId)}
          onSave={(pssi) => editor.setSeconded(secondmentOf.accountId, pssi)}
          onClose={() => setSecondmentOf(null)}
        />
      ) : null}
    </div>
  )
}

function RosterRow({
  entry,
  index,
  removed,
  secondment,
  onToggleRemoved,
  onOpenSecondment,
}: {
  entry: RosterEntry
  index: number
  removed: boolean
  secondment: RowSecondment | null
  onToggleRemoved: () => void
  onOpenSecondment: () => void
}) {
  const { t } = useTranslation()
  const names = useNameLabels()
  const name = entry.fullName ?? t('org.noName')
  const details = [
    entry.position === null ? null : names.position(entry.position),
    entry.phone,
  ].filter(Boolean)
  const label =
    secondment === null
      ? t('notices.roster.secondment', { name })
      : t(
          secondment.direction === 'out'
            ? 'notices.roster.badgeOutLabel'
            : 'notices.roster.badgeInLabel',
          { name, pssi: names.subdivision(secondment.pssiName) },
        )

  return (
    <li className="group rounded-md px-1 py-0.5 text-sm hover:bg-muted/60 focus-within:bg-muted/60">
      <div className="flex items-center gap-2">
        <span className="w-6 shrink-0 text-right text-muted-foreground tabular-nums">
          {index + 1}.
        </span>
        <p
          className={cn(
            'min-w-0 flex-1 break-words font-medium',
            removed && 'text-muted-foreground line-through',
          )}
        >
          {name}
        </p>
        <div className="flex shrink-0 gap-1">
          {!removed ? (
            <button
              type="button"
              aria-label={label}
              title={
                secondment?.marked ? `${label}. ${t('notices.roster.markedHint')}` : label
              }
              className={cn(ROW_ACTION, secondment === null && HOVER_ONLY)}
              onClick={onOpenSecondment}
            >
              <Plane />
              {secondment !== null ? (
                <span
                  aria-hidden
                  className={cn(
                    'absolute -top-1 -right-1 size-2.5 rounded-full ring-2 ring-background',
                    DIRECTION_DOT[secondment.direction],
                                      )}
                />
              ) : null}
            </button>
          ) : null}
          <button
            type="button"
            aria-label={t(removed ? 'notices.roster.restore' : 'notices.roster.remove', {
              name,
            })}
            title={t(removed ? 'notices.roster.restore' : 'notices.roster.remove', {
              name,
            })}
            className={cn(ROW_ACTION, HOVER_ONLY, !removed && 'hover:text-destructive')}
            onClick={onToggleRemoved}
          >
            {removed ? <Undo2 /> : <Minus />}
          </button>
        </div>
      </div>
      {details.length > 0 ? (
        <p
          className={cn(
            'break-words pl-8 text-xs text-muted-foreground',
            removed && 'line-through',
          )}
        >
          {details.join(' · ')}
        </p>
      ) : null}
    </li>
  )
}

function AddedRow({
  person,
  index,
  duplicate,
  showEmpty,
  onChange,
  onRemove,
}: {
  person: AddedPerson
  index: number
  duplicate: string | null
  /** Подсветить пустые ФИО и должность — после попытки скачать. */
  showEmpty: boolean
  onChange: (patch: Partial<Omit<AddedPerson, 'key'>>) => void
  onRemove: () => void
}) {
  const { t } = useTranslation()
  const badPhone = hasBadPhone(person)

  return (
    <li className="flex items-start gap-2 rounded-md bg-emerald-50 px-1 py-1 text-sm dark:bg-emerald-950/40">
      <span className="w-6 shrink-0 pt-1.5 text-right text-muted-foreground tabular-nums">
        {index + 1}.
      </span>
      <div className="grid min-w-0 flex-1 gap-1">
        <Input
          // Новая строка появляется по «+» — сразу в поле ФИО.
          autoFocus
          value={person.fullName}
          placeholder={t('notices.roster.newName')}
          aria-label={t('notices.roster.newName')}
          aria-invalid={duplicate !== null || (showEmpty && person.fullName.trim() === '')}
          className="h-8"
          onChange={(event) => onChange({ fullName: event.target.value })}
        />
        <div className="grid gap-1 sm:grid-cols-2">
          <ConfigOptionSelect
            category="position"
            value={person.position}
            onChange={(position) => onChange({ position })}
            ariaLabel={t('notices.roster.newPosition')}
            placeholder={t('notices.roster.newPosition')}
            invalid={showEmpty && person.position === ''}
            className="h-8"
          />
          <PhoneInput
            value={person.phone}
            onChange={(phone) => onChange({ phone })}
            placeholder={t('notices.roster.newPhone')}
            aria-label={t('notices.roster.newPhone')}
            aria-invalid={badPhone}
            className="h-8"
          />
        </div>
        {duplicate !== null ? (
          <p className="text-xs text-destructive">
            {t('notices.roster.duplicate', { name: duplicate })}
          </p>
        ) : null}
        {badPhone ? (
          <p className="text-xs text-destructive">{t('notices.roster.badPhone')}</p>
        ) : null}
      </div>
      <button
        type="button"
        className={cn(ROW_ACTION, 'mt-1 hover:text-destructive')}
        aria-label={t('notices.roster.removeAdded')}
        title={t('notices.roster.removeAdded')}
        onClick={onRemove}
      >
        <X />
      </button>
    </li>
  )
}

/**
 * Окно командировки поверх списка: выбор ПССИ, у известной сайту командировки
 * — заранее выбранный. У своего
 * сотрудника — куда откомандирован, у прикомандированного — откуда.
 */
function SecondmentDialog({
  entry,
  ownPssi,
  mark,
  onSave,
  onClose,
}: {
  entry: RosterEntry
  ownPssi: string
  mark: string | undefined
  onSave: (pssi: string | null) => void
  onClose: () => void
}) {
  const { t } = useTranslation()
  const server = entry.secondment
  const direction: Direction = server?.direction ?? 'out'
  const [pssi, setPssi] = useState(mark ?? server?.pssiName ?? '')
  const samePssi = pssi === ownPssi

  const save = (): void => {
    // Выбор совпал с сайтом — правки нет, отметка не нужна.
    onSave(pssi === server?.pssiName ? null : pssi)
    onClose()
  }

  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Plane className={cn('size-5', DIRECTION_ICON[direction])} />
            {t(
              direction === 'out'
                ? 'notices.roster.dialog.titleOut'
                : 'notices.roster.dialog.titleIn',
            )}
          </DialogTitle>
          <DialogDescription>{entry.fullName ?? t('org.noName')}</DialogDescription>
        </DialogHeader>
        <div className="grid min-w-0 gap-1.5">
          <label htmlFor="secondment-pssi" className="text-sm font-medium">
            {t(
              direction === 'out'
                ? 'notices.roster.dialog.pickOut'
                : 'notices.roster.dialog.pickIn',
            )}
          </label>
          <ConfigOptionSelect
            id="secondment-pssi"
            className="min-w-0"
            category="subdivision"
            value={pssi}
            onChange={setPssi}
            invalid={samePssi}
          />
          {samePssi ? (
            <p className="text-xs text-destructive">
              {t('notices.roster.dialog.samePssi')}
            </p>
          ) : null}
        </div>
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
          {mark !== undefined ? (
            <Button
              variant="ghost"
              onClick={() => {
                onSave(null)
                onClose()
              }}
            >
              {t('notices.roster.dialog.clear')}
            </Button>
          ) : (
            <span />
          )}
          <div className="flex flex-col-reverse gap-2 sm:flex-row">
            <Button variant="outline" onClick={onClose}>
              {t('common.cancel')}
            </Button>
            <Button disabled={pssi === '' || samePssi} onClick={save}>
              {t('common.save')}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
