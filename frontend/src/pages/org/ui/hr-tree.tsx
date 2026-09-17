import { useCallback, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { GitBranchPlus, Trash2, Plus } from 'lucide-react'
import {
  hierarchyConflict,
  useDeletePosition,
  useOrgUnplaced,
  type OrgNode,
} from '@/entities/org'
import { useHasPermission } from '@/entities/session'
import {
  AddPositionDialog,
  ChangeParentDialog,
  positionLabel,
} from '@/features/manage-positions'
import { Button, useToast } from '@/shared/ui'
import {
  OrgTree,
  type OrgCardHolder,
  type OrgNodeAction,
  type OrgNodeContext,
  type OrgTreeNode,
} from '@/widgets/org-tree'
import { ContactLines } from './contact-lines'

/**
 * Кадры: то же дерево, но структуру можно править.
 *
 * Правится СТРУКТУРА — какая должность какой подчиняется, — а не люди: кто на
 * должности стоит, решает карточка сотрудника в справочнике. Три действия:
 * подвесить должность под другую, завести вакантную (ради структуры: занятые
 * появляются сами из карточек), удалить пустую и без подчинённых.
 *
 * Действия показываются по праву `org.manage` — это удобство, а не защита:
 * источник правды по правам сервер, он же и откажет. Скрытая кнопка лишь не
 * обещает того, чего человек всё равно не сможет сделать.
 *
 * Диалоги — по одному на всё дерево, а не свои у каждой карточки: открытым
 * бывает ровно один, а сорок смонтированных означали бы сорок списков
 * кандидатов в разметке.
 */
export function HrTree({ nodes }: { nodes: readonly OrgNode[] }) {
  const { t } = useTranslation()
  const { toast } = useToast()
  const canManage = useHasPermission('org.manage')
  const [editing, setEditing] = useState<OrgNode | null>(null)
  const [adding, setAdding] = useState(false)
  const remove = useDeletePosition()
  const { data: unplaced } = useOrgUnplaced(canManage)

  const treeNodes = useMemo<OrgTreeNode<OrgNode>[]>(
    () =>
      nodes.map((node) => ({
        id: node.id,
        parentId: node.parentId,
        data: node,
        childCount: node.childCount,
      })),
    [nodes],
  )

  const actions = useMemo<OrgNodeAction<OrgNode>[]>(
    () => [
      {
        id: 'change-parent',
        icon: GitBranchPlus,
        label: () => t('changeParent.action'),
        isVisible: () => canManage,
        run: (state) => {
          setEditing(state.data)
          // Диалог живёт своей жизнью: сам по себе он не «выполняется», и
          // держать спиннер на пункте меню, пока человек выбирает, было бы
          // враньём.
          return Promise.resolve()
        },
      },
      {
        id: 'delete-position',
        icon: Trash2,
        label: () => t('deletePosition.action'),
        // Удалить можно только пустую и без подчинённых — так же решает и
        // сервер; пункт, который заведомо откажет, только сбивает с толку.
        isVisible: (state) =>
          canManage && state.data.holders.length === 0 && !state.hasChildren,
        confirm: (state) => ({
          title: t('deletePosition.confirmTitle'),
          description: t('deletePosition.confirmBody', {
            name: positionLabel(state.data),
          }),
          confirmLabel: t('common.delete'),
          destructive: true,
        }),
        run: async (state) => {
          const name = positionLabel(state.data)
          try {
            await remove.mutateAsync(state.node.id)
            toast({ title: t('deletePosition.done', { name }) })
          } catch (error) {
            toast({
              title: t('deletePosition.failed', { name }),
              description: hierarchyConflict(error)
                ? t('deletePosition.occupied')
                : error instanceof Error
                  ? error.message
                  : undefined,
              variant: 'destructive',
            })
          }
        },
      },
    ],
    [canManage, remove, t, toast],
  )

  const contacts = useCallback(
    (_context: OrgNodeContext<OrgNode>, holder: OrgCardHolder) => (
      <ContactLines accountId={holder.id} />
    ),
    [],
  )

  const closeDialog = useCallback((open: boolean) => {
    if (!open) setEditing(null)
  }, [])

  return (
    <div className="space-y-4">
      {canManage ? (
        <div className="space-y-3">
          {/* Сотрудники без должности в дереве не видны — и кадровик обязан об
              этом знать, иначе дерево выглядит полным, когда это не так.
              Чинится в карточке сотрудника, туда и ведёт ссылка. */}
          {unplaced !== undefined && unplaced.length > 0 ? (
            <p className="text-sm text-muted-foreground">
              {t('org.unplaced', { count: unplaced.length })}{' '}
              <span className="text-foreground">
                {unplaced
                  .map((row) => row.fullName ?? `#${row.id}`)
                  .join(', ')}
              </span>
              {' — '}
              <Link to="/accounts" className="underline underline-offset-4">
                {t('org.unplacedFix')}
              </Link>
            </p>
          ) : null}
          <div className="flex justify-end">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setAdding(true)}
            >
              <Plus />
              {t('addPosition.action')}
            </Button>
          </div>
        </div>
      ) : null}

      <OrgTree<OrgNode>
        nodes={treeNodes}
        ariaLabel={t('org.title')}
        mode={canManage ? 'editable' : 'readonly'}
        defaultExpanded="none"
        labelOf={(node) => node.data.title}
        cardOf={(node) => node.data}
        actions={actions}
        renderExtraDetails={contacts}
      />

      <ChangeParentDialog
        position={editing}
        nodes={nodes}
        open={editing !== null}
        onOpenChange={closeDialog}
      />
      <AddPositionDialog nodes={nodes} open={adding} onOpenChange={setAdding} />
    </div>
  )
}
