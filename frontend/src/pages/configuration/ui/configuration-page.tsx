import { Briefcase, Building2, CalendarClock, Lightbulb } from 'lucide-react'
import { DashboardTile, PageContainer, TileMetric } from '@/shared/ui'
import { useHasPermission } from '@/entities/session'
import { useConfigOptions } from '@/entities/config-option'
import { useProposals } from '@/entities/proposal'
import { ConfigCategoryEditor } from '@/features/manage-config-options'
import { ShiftSchedulesEditor } from '@/features/manage-shift-schedules'
import { useShiftSchedules } from '@/entities/shift-schedule'
import { ProposalsReview } from '@/features/manage-proposals'

function ConfigurationTiles() {
  const { data } = useConfigOptions()
  const proposals = useProposals()
  const schedules = useShiftSchedules()
  const options = data ?? []
  const subdivisionCount = options.filter(
    (option) => option.category === 'subdivision',
  ).length
  const positionCount = options.filter(
    (option) => option.category === 'position',
  ).length
  const pendingProposals = (proposals.data ?? []).filter(
    (proposal) => proposal.status === 'in_progress',
  ).length

  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <DashboardTile
        icon={Building2}
        title="Подразделения"
        summary={<TileMetric value={subdivisionCount} label="вариантов" />}
        modalTitle="Подразделения (Название ПССИ)"
      >
        <ConfigCategoryEditor
          category="subdivision"
          title="Подразделения (Название ПССИ)"
          addPlaceholder="Новое подразделение"
        />
      </DashboardTile>

      <DashboardTile
        icon={CalendarClock}
        title="Графики смен"
        summary={
          <TileMetric value={(schedules.data ?? []).length} label="подразделений" />
        }
        modalTitle="Графики смен по подразделениям"
        modalDescription="Начало и конец смены, автозакрытие и офис — для каждого подразделения свои."
        wide
      >
        <ShiftSchedulesEditor />
      </DashboardTile>

      <DashboardTile
        icon={Briefcase}
        title="Должности"
        summary={<TileMetric value={positionCount} label="вариантов" />}
        modalTitle="Должности"
      >
        <ConfigCategoryEditor
          category="position"
          title="Должности"
          addPlaceholder="Новая должность"
        />
      </DashboardTile>

      <DashboardTile
        icon={Lightbulb}
        title="Предложения"
        summary={<TileMetric value={pendingProposals} label="в работе" />}
        modalTitle="Предложения"
        modalDescription="Идеи и улучшения от пользователей."
        wide
      >
        <ProposalsReview />
      </DashboardTile>
    </div>
  )
}

export function ConfigurationPage() {
  const isAdmin = useHasPermission('configuration.manage')

  return (
    <PageContainer
      title="Конфигурация"
      description="Списки вариантов для полей «Подразделение» и «Должность» в анкетах."
    >
      {isAdmin ? (
        <ConfigurationTiles />
      ) : (
        <p className="text-muted-foreground">
          Управление конфигурацией доступно только администраторам.
        </p>
      )}
    </PageContainer>
  )
}
