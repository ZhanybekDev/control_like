import { Fragment } from 'react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loader2, TriangleAlert } from 'lucide-react'
import { Button, DatePicker, Input, Textarea, TimePicker } from '@/shared/ui'
import { APP_TIME_ZONE } from '@/shared/lib/datetime'
import { useSubdivisionHierarchy, subdivisionOptions, useConfigOptions } from '@/entities/config-option'
import { useRoles } from '@/entities/role'
import type {
  Mailing,
  MailingAudienceKind,
  SaveMailingPayload,
} from '@/entities/mailing'

interface Draft {
  title: string
  body: string
  audienceKind: MailingAudienceKind
  roleCodes: string[]
  subdivisions: string[]
  date: string
  time: string
}

const emptyDraft: Draft = {
  title: '',
  body: '',
  audienceKind: 'all',
  roleCodes: [],
  subdivisions: [],
  date: '',
  time: '',
}

// Дата и время сервер получает ровно такими, как их набрал человек: момент из
// них он собирает сам по зоне приложения. Перевести здесь — значит промахнуться
// на шесть часов у того, кто зашёл из другой зоны.
const draftOf = (mailing: Mailing | null): Draft => {
  if (!mailing) return emptyDraft
  const at = mailing.scheduledAt ? new Date(mailing.scheduledAt) : null
  return {
    title: mailing.title,
    body: mailing.body,
    audienceKind: mailing.audienceKind,
    roleCodes: mailing.roleCodes,
    subdivisions: mailing.subdivisions,
    date: at ? bishkekParts(at).date : '',
    time: at ? bishkekParts(at).time : '',
  }
}

function bishkekParts(at: Date): { date: string; time: string } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: APP_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(at)

  const part = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((item) => item.type === type)?.value ?? ''

  return {
    date: `${part('year')}-${part('month')}-${part('day')}`,
    time: `${part('hour')}:${part('minute')}`,
  }
}

const toggle = (list: string[], value: string): string[] =>
  list.includes(value)
    ? list.filter((item) => item !== value)
    : [...list, value]

/**
 * Форма своей рассылки.
 *
 * Аудитория выбирается явно: «всем сотрудникам» — отдельный переключатель, а не
 * пустой список ролей. Пустой список означал бы «никому», и перепутать эти два
 * состояния значит однажды написать всей организации вместо одного отдела.
 */
export function MailingForm({
  mailing,
  saving,
  error,
  onSave,
  onCancel,
}: {
  mailing: Mailing | null
  saving: boolean
  error: string | null
  onSave: (payload: SaveMailingPayload) => void
  onCancel: () => void
}) {
  const { t } = useTranslation()
  const roles = useRoles()
  const options = useConfigOptions()
  const hierarchy = useSubdivisionHierarchy()
  const [draft, setDraft] = useState<Draft>(() => draftOf(mailing))
  const [scheduled, setScheduled] = useState(
    mailing !== null && mailing.scheduledAt !== null,
  )

  const subdivisions = useMemo(
    () => hierarchy.data?.some((row) => row.regionId != null)
      ? subdivisionOptions(hierarchy.data, t('subdivisions.unassigned'))
      : (options.data ?? []).filter((option) => option.category === 'subdivision')
        .map((option) => ({ value: option.value, label: option.value, group: undefined })),
    [options.data, hierarchy.data, t],
  )

  const audienceEmpty =
    draft.audienceKind === 'filtered' &&
    draft.roleCodes.length === 0 &&
    draft.subdivisions.length === 0
  const scheduleIncomplete = scheduled && (!draft.date || !draft.time)
  const canSave =
    draft.title.trim().length > 0 &&
    draft.body.trim().length > 0 &&
    !audienceEmpty &&
    !scheduleIncomplete &&
    !saving

  function submit(): void {
    onSave({
      title: draft.title.trim(),
      body: draft.body.trim(),
      audienceKind: draft.audienceKind,
      roleCodes: draft.audienceKind === 'all' ? [] : draft.roleCodes,
      subdivisions: draft.audienceKind === 'all' ? [] : draft.subdivisions,
      scheduledDate: scheduled ? draft.date : null,
      scheduledTime: scheduled ? draft.time : null,
    })
  }

  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <label className="text-sm font-medium" htmlFor="mailing-title">
          {t('mailings.name')}
        </label>
        <Input
          id="mailing-title"
          value={draft.title}
          disabled={saving}
          placeholder={t('mailings.notePlaceholder')}
          onChange={(event) =>
            setDraft((current) => ({ ...current, title: event.target.value }))
          }
        />
      </div>

      <div className="space-y-2">
        <label className="text-sm font-medium" htmlFor="mailing-body">
          {t('mailings.body')}
        </label>
        <Textarea
          id="mailing-body"
          rows={7}
          value={draft.body}
          disabled={saving}
          placeholder={t('mailings.bodyPlaceholder')}
          onChange={(event) =>
            setDraft((current) => ({ ...current, body: event.target.value }))
          }
        />
        <p className="text-xs text-muted-foreground">
          {t('mailings.plainTextHint')}
        </p>
      </div>

      <fieldset className="space-y-3">
        <legend className="text-sm font-medium">{t('mailings.komu')}</legend>
        <label className="flex cursor-pointer items-center gap-2 text-sm">
          <input
            type="radio"
            name="audience"
            className="size-4 accent-primary"
            checked={draft.audienceKind === 'all'}
            disabled={saving}
            onChange={() =>
              setDraft((current) => ({ ...current, audienceKind: 'all' }))
            }
          />
          {t('mailings.everyone')}
        </label>
        <label className="flex cursor-pointer items-center gap-2 text-sm">
          <input
            type="radio"
            name="audience"
            className="size-4 accent-primary"
            checked={draft.audienceKind === 'filtered'}
            disabled={saving}
            onChange={() =>
              setDraft((current) => ({ ...current, audienceKind: 'filtered' }))
            }
          />
          {t('mailings.selectedRoles')}
        </label>

        {draft.audienceKind === 'filtered' ? (
          <div className="grid gap-4 rounded-lg border border-border p-3 sm:grid-cols-2">
            <div className="space-y-2">
              <p className="text-xs font-medium text-muted-foreground">{t('mailings.roli')}</p>
              {(roles.data ?? []).map((role) => (
                <label
                  key={role.code}
                  className="flex cursor-pointer items-center gap-2 text-sm"
                >
                  <input
                    type="checkbox"
                    className="size-4 accent-primary"
                    checked={draft.roleCodes.includes(role.code)}
                    disabled={saving}
                    onChange={() =>
                      setDraft((current) => ({
                        ...current,
                        roleCodes: toggle(current.roleCodes, role.code),
                      }))
                    }
                  />
                  {role.name}
                </label>
              ))}
            </div>
            <div className="space-y-2">
              <p className="text-xs font-medium text-muted-foreground">
                {t('configuration.subdivisions')}
              </p>
              {subdivisions.map(({ value, group }, index) => (
                <Fragment key={value}>
                {group !== undefined && (index === 0 || subdivisions[index - 1].group !== group) ? <p className="pt-2 text-xs font-medium text-muted-foreground">{group}</p> : null}
                <label
                  className="flex cursor-pointer items-center gap-2 text-sm"
                >
                  <input
                    type="checkbox"
                    className="size-4 accent-primary"
                    checked={draft.subdivisions.includes(value)}
                    disabled={saving}
                    onChange={() =>
                      setDraft((current) => ({
                        ...current,
                        subdivisions: toggle(current.subdivisions, value),
                      }))
                    }
                  />
                  {value}
                </label>
                </Fragment>
              ))}
            </div>
          </div>
        ) : null}

        {audienceEmpty ? (
          <p className="text-xs text-destructive">
            {t('mailings.pickAudience')}
          </p>
        ) : null}
      </fieldset>

      <fieldset className="space-y-3">
        <legend className="text-sm font-medium">{t('mailings.kogda')}</legend>
        <label className="flex cursor-pointer items-center gap-2 text-sm">
          <input
            type="radio"
            name="when"
            className="size-4 accent-primary"
            checked={!scheduled}
            disabled={saving}
            onChange={() => setScheduled(false)}
          />
          {t('mailings.sendManually')}
        </label>
        <label className="flex cursor-pointer items-center gap-2 text-sm">
          <input
            type="radio"
            name="when"
            className="size-4 accent-primary"
            checked={scheduled}
            disabled={saving}
            onChange={() => setScheduled(true)}
          />
          {t('mailings.vNaznachennoeVremya')}
        </label>

        {scheduled ? (
          <div className="flex flex-wrap items-center gap-3">
            <DatePicker
              value={draft.date}
              ariaLabel={t('mailings.sendDate')}
              allowEmpty
              disabled={saving}
              onChange={(value) =>
                setDraft((current) => ({ ...current, date: value }))
              }
            />
            <TimePicker
              value={draft.time}
              ariaLabel={t('mailings.sendTime')}
              allowEmpty
              onChange={(value) =>
                setDraft((current) => ({ ...current, time: value }))
              }
            />
            <span className="text-xs text-muted-foreground">
              {t('mailings.bishkekTime')}
            </span>
          </div>
        ) : null}
      </fieldset>

      {error ? (
        <p className="flex items-center gap-2 text-sm text-destructive">
          <TriangleAlert className="size-4 shrink-0" />
          {error}
        </p>
      ) : null}

      <div className="flex items-center gap-3">
        <Button disabled={!canSave} onClick={submit}>
          {saving ? <Loader2 className="size-4 animate-spin" /> : null}
          {t('common.save')}
        </Button>
        <Button variant="ghost" disabled={saving} onClick={onCancel}>
          {t('common.cancel')}
        </Button>
      </div>
    </div>
  )
}
