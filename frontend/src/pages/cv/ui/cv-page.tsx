import { MapPin, TriangleAlert } from 'lucide-react'
import { useConfigOptions, type ConfigCategory } from '@/entities/config-option'
import { ConfigCategoryEditor } from '@/features/manage-config-options'
import { DashboardTile, PageContainer, TileMetric } from '@/shared/ui'
import { CvApplicationsTable } from '@/widgets/cv-review'

// The picklists the public questionnaire reads. «Города» is edited here;
// «Вакантная должность» reuses the «Должности» list from the Configuration
// page, so it is only checked for emptiness, not edited twice.
const OPTION_LISTS = [
  {
    category: 'city' as ConfigCategory,
    icon: MapPin,
    title: 'Города',
    modalTitle: 'Города / регионы проживания',
    addPlaceholder: 'Новый город',
  },
] as const

// Required in the form, so an empty list makes it unsubmittable — but edited on
// another page, which is exactly why it is worth naming here.
const REQUIRED_ELSEWHERE = [
  {
    category: 'position' as ConfigCategory,
    title: 'должности',
    where: 'на странице «Конфигурация»',
  },
]

// All three fields are required in the questionnaire, so an empty list makes the
// form unsubmittable. Said plainly here rather than letting candidates discover
// it — and no placeholder options are invented to paper over it.
function EmptyListsWarning({ empty }: { empty: readonly string[] }) {
  if (empty.length === 0) return null
  return (
    <div className="flex items-start gap-2 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
      <TriangleAlert className="mt-0.5 size-4 shrink-0" />
      <p>
        Анкету пока нельзя заполнить: не заданы варианты для{' '}
        {empty.join(', ')}. Заполните списки ниже, иначе кандидат не сможет
        отправить анкету.
      </p>
    </div>
  )
}

export function CvPage() {
  const { data } = useConfigOptions()
  const options = data ?? []
  const countOf = (category: ConfigCategory): number =>
    options.filter((option) => option.category === category).length

  const empty = [
    ...OPTION_LISTS.filter((list) => countOf(list.category) === 0).map((list) =>
      list.title.toLowerCase(),
    ),
    ...REQUIRED_ELSEWHERE.filter(
      (list) => countOf(list.category) === 0,
    ).map((list) => `${list.title} (${list.where})`),
  ]

  return (
    <PageContainer
      title="Анкеты"
      description="Анкеты кандидатов с публичной страницы /apply. «Вакантная должность» берётся из списка «Должности» на странице «Конфигурация»."
    >
      <div className="space-y-4">
        {/* The warning is gated on a loaded response: while the query is still
            pending, `options` is empty and would raise a false alarm. */}
        {data ? <EmptyListsWarning empty={empty} /> : null}

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {OPTION_LISTS.map((list) => (
            <DashboardTile
              key={list.category}
              icon={list.icon}
              title={list.title}
              summary={
                <TileMetric value={countOf(list.category)} label="вариантов" />
              }
              modalTitle={list.modalTitle}
            >
              <ConfigCategoryEditor
                category={list.category}
                title={list.modalTitle}
                addPlaceholder={list.addPlaceholder}
              />
            </DashboardTile>
          ))}
        </div>

        <CvApplicationsTable />
      </div>
    </PageContainer>
  )
}
