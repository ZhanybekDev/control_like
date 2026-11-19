import { useId, useMemo, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Search } from 'lucide-react'
import { Button, DatePicker, Input, Label, SearchableSelect } from '@/shared/ui'
import { subdivisionOptions, useConfigOptions, useNameLabels } from '@/entities/config-option'
import { VIDEO_REPORT_FIELD_LIMITS, type VideoReportFilterFields } from '@/entities/video-report'

// Значение «все ПССИ» в выпадающем списке; наружу оно уходит пустой строкой.
const ALL_PSSI = 'all'

/**
 * Фильтры видеоотчётов руководства: день, ПССИ сотрудника и номер дела.
 * Общие у списка «Видеоотчёты» и карты выездов.
 *
 * Номер дела применяется кнопкой поиска, а не на каждую букву: иначе каждая
 * набранная буква уходила бы запросом к серверу. `dayRequired` — день стереть
 * нельзя (карта всегда за один день).
 */
export function VideoReportFilters({
  value,
  onChange,
  dayRequired = false,
}: {
  value: VideoReportFilterFields
  onChange: (next: VideoReportFilterFields) => void
  dayRequired?: boolean
}) {
  const { t } = useTranslation()
  const labels = useNameLabels()
  const configOptions = useConfigOptions()
  const ids = { day: useId(), pssi: useId(), caseNumber: useId() }
  const [caseDraft, setCaseDraft] = useState(value.caseNumber)

  const pssiOptions = useMemo(
    () => [
      { value: ALL_PSSI, label: t('accounts.filters.allSubdivisions') },
      ...subdivisionOptions(
        configOptions.data ?? [],
        t('subdivisions.unassigned'),
        labels.subdivision,
        labels.region,
      ),
    ],
    [configOptions.data, labels, t],
  )

  const applyCase = (event: FormEvent) => {
    event.preventDefault()
    onChange({ ...value, caseNumber: caseDraft.trim() })
  }

  return (
    <div className="flex flex-wrap items-end gap-3">
      <div className="w-full space-y-1.5 sm:w-48">
        <Label htmlFor={ids.day}>{t('videoReports.page.day')}</Label>
        <DatePicker
          id={ids.day}
          value={value.day}
          allowEmpty={!dayRequired}
          ariaLabel={t('videoReports.page.day')}
          onChange={(day) => onChange({ ...value, day })}
        />
      </div>
      <div className="w-full space-y-1.5 sm:w-64">
        <Label htmlFor={ids.pssi}>{t('accounts.filters.subdivision')}</Label>
        <SearchableSelect
          id={ids.pssi}
          className="w-full"
          ariaLabel={t('accounts.filters.subdivisionAria')}
          value={value.pssi === '' ? ALL_PSSI : value.pssi}
          loading={configOptions.isPending}
          options={pssiOptions}
          onChange={(pssi) => onChange({ ...value, pssi: pssi === ALL_PSSI ? '' : pssi })}
        />
      </div>
      <form className="flex w-full gap-2 sm:w-auto" onSubmit={applyCase}>
        <div className="min-w-0 flex-1 space-y-1.5 sm:w-56">
          <Label htmlFor={ids.caseNumber}>{t('videoReports.page.caseFilter')}</Label>
          <Input
            id={ids.caseNumber}
            value={caseDraft}
            maxLength={VIDEO_REPORT_FIELD_LIMITS.caseNumber}
            onChange={(event) => setCaseDraft(event.target.value)}
            autoComplete="off"
          />
        </div>
        <Button
          type="submit"
          variant="outline"
          className="self-end"
          aria-label={t('videoReports.page.findCase')}
        >
          <Search />
        </Button>
      </form>
    </div>
  )
}
