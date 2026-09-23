import { Fragment } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronRight, CornerLeftUp } from 'lucide-react'
import { Button } from '@/shared/ui'
import type { OrgBreadcrumbContext, OrgTreeNode } from '../model/types'

/**
 * Путь до узла, с которого начинается показ.
 *
 * Нужен ровно потому, что показ поддерева лишает человека опоры: на экране
 * директор отдела, и непонятно, чей это отдел и как выбраться наверх. Крошки
 * строятся по ЗАГРУЖЕННЫМ узлам — при ленивой подгрузке путь может начинаться
 * не с настоящего корня, и врать про это нельзя.
 */
export function OrgBreadcrumbs<T>({
  context,
  labelOf,
}: {
  context: OrgBreadcrumbContext<T>
  labelOf: (node: OrgTreeNode<T>) => string | null
}) {
  const { t } = useTranslation()
  const { trail, reset } = context
  const last = trail.length - 1

  return (
    <nav
      aria-label={t('org.breadcrumbsLabel')}
      className="mb-4 flex flex-wrap items-center gap-1 text-sm"
    >
      <Button variant="ghost" size="sm" onClick={reset}>
        <CornerLeftUp />
        {t('org.wholeTree')}
      </Button>
      {trail.map((step, index) => (
        <Fragment key={step.node.id}>
          <ChevronRight
            className="size-3.5 shrink-0 text-muted-foreground"
            aria-hidden
          />
          {index === last ? (
            <span aria-current="page" className="px-2 font-medium">
              {labelOf(step.node) ?? t('org.noName')}
            </span>
          ) : (
            <Button variant="ghost" size="sm" onClick={step.focus}>
              {labelOf(step.node) ?? t('org.noName')}
            </Button>
          )}
        </Fragment>
      ))}
    </nav>
  )
}
