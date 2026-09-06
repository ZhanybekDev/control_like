import { Briefcase, Building2, CalendarClock, Lightbulb } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { DashboardTile, PageContainer, TileMetric } from '@/shared/ui'
import { useHasPermission } from '@/entities/session'
import { useConfigOptions } from '@/entities/config-option'
import { useProposals } from '@/entities/proposal'
import { ConfigCategoryEditor } from '@/features/manage-config-options'
import { ShiftSchedulesEditor } from '@/features/manage-shift-schedules'
import { useShiftSchedules } from '@/entities/shift-schedule'
import { ProposalsReview } from '@/features/manage-proposals'

function ConfigurationTiles() {
  const { t } = useTranslation()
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
        title={t('configuration.subdivisions')}
        summary={<TileMetric value={subdivisionCount} label={t('configuration.options')} />}
        modalTitle={t('configuration.subdivisionsFull')}
      >
        <ConfigCategoryEditor
          category="subdivision"
          title={t('configuration.subdivisionsFull')}
          addPlaceholder={t('configuration.newSubdivision')}
        />
      </DashboardTile>

      <DashboardTile
        icon={CalendarClock}
        title={t('configuration.schedules')}
        summary={
          <TileMetric value={(schedules.data ?? []).length} label={t('configuration.subdivisionsCount')} />
        }
        modalTitle={t('configuration.schedulesFull')}
        modalDescription={t('configuration.schedulesHint')}
        wide
      >
        <ShiftSchedulesEditor />
      </DashboardTile>

      <DashboardTile
        icon={Briefcase}
        title={t('configuration.positions')}
        summary={<TileMetric value={positionCount} label={t('configuration.options')} />}
        modalTitle={t('configuration.positions')}
      >
        <ConfigCategoryEditor
          category="position"
          title={t('configuration.positions')}
          addPlaceholder={t('configuration.newPosition')}
        />
      </DashboardTile>

      <DashboardTile
        icon={Lightbulb}
        title={t('configuration.proposals')}
        summary={<TileMetric value={pendingProposals} label={t('configuration.inProgress')} />}
        modalTitle={t('configuration.proposals')}
        modalDescription={t('configuration.proposalsHint')}
        wide
      >
        <ProposalsReview />
      </DashboardTile>
    </div>
  )
}

export function ConfigurationPage() {
  const { t } = useTranslation()
  const isAdmin = useHasPermission('configuration.manage')

  return (
    <PageContainer
      title={t('nav.configuration')}
      description={t('configuration.subtitle')}
    >
      {isAdmin ? (
        <ConfigurationTiles />
      ) : (
        <p className="text-muted-foreground">{t('configuration.adminOnly')}</p>
      )}
    </PageContainer>
  )
}
