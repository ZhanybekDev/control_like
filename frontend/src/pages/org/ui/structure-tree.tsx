import { useCallback, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { GitBranchPlus, Trash2 } from 'lucide-react'
import {
  hierarchyConflict,
  useOrgSecondments,
  projectSecondments,
  type ProjectedOrgNode,
  useDeletePosition,
  useOrgUnplaced,
  type OrgNode,
} from '@/entities/org'
import { useHasPermission } from '@/entities/session'
import { ChangeParentDialog, positionLabel } from '@/features/manage-positions'
import { useToast } from '@/shared/ui'
import {
  OrgTree,
  type OrgCardHolder,
  type OrgNodeAction,
  type OrgNodeContext,
  type OrgTreeNode,
} from '@/widgets/org-tree'
import { ContactLines } from './contact-lines'

/**
 * Структура: какие должности есть, кто их занимает и кто кому подчиняется.
 *
 * Одна страница на всех, и что на ней можно, решает право `org.manage`, а не
 * отдельный вид: у кого оно есть — администратор, директор, кадровик, —
 * тот правит структуру прямо здесь, остальные смотрят. Правится СТРУКТУРА —
 * какая должность какой подчиняется, — а не люди: кто на должности стоит,
 * решает карточка сотрудника в справочнике. Здесь два действия на карточке:
 * подчинить должность другой и удалить вакантную без подчинённых; третье —
 * завести вакантную — живёт в заголовке страницы (`org-page.tsx`), рядом с
 * выбором вида: оно относится к странице, а не к какому-то узлу.
 *
 * Право здесь — удобство, а не защита: источник правды по правам сервер, он
 * же и откажет. Скрытая кнопка лишь не обещает того, чего человек всё равно
 * не сможет сделать.
 *
 * Дерево начинается свёрнутым: раскрытое целиком, оно с первого экрана
 * заваливает человека сорока незнакомыми именами, а свёрнутое читается
 * сверху вниз — от директора к тому отделу, который нужен. Сколько под
 * карточкой должностей, видно по счётчику на ней. Справка о человеке
 * всплывает по наведению на его карточку и по приходу на неё фокуса.
 *
 * Диалог смены вышестоящей — один на всё дерево, а не свой у каждой
 * карточки: открытым бывает ровно один, а сорок смонтированных означали бы
 * сорок списков кандидатов в разметке.
 */
export function StructureTree({ nodes }: { nodes: readonly OrgNode[] }) {
  const { t } = useTranslation()
  const { toast } = useToast()
  const canManage = useHasPermission('org.manage')
  const [editing, setEditing] = useState<OrgNode | null>(null)
  const remove = useDeletePosition()
  const { data: unplaced } = useOrgUnplaced(canManage)

  const secondments = useOrgSecondments()
  const projected = useMemo(
    () =>
      projectSecondments(nodes, secondments.data ?? [], {
        group: t('org.secondmentGroup'),
        unplaced: t('org.noPosition'),
      }),
    [nodes, secondments.data, t],
  )

  const treeNodes = useMemo<OrgTreeNode<ProjectedOrgNode>[]>(
    () =>
      projected.map((node) => ({
        id: node.id,
        parentId: node.parentId,
        data: node,
        childCount: node.childCount,
      })),
    [projected],
  )

  const actions = useMemo<OrgNodeAction<ProjectedOrgNode>[]>(
    () => [
      {
        id: 'change-parent',
        icon: GitBranchPlus,
        label: () => t('changeParent.action'),
        isVisible: (state) => canManage && state.data.projection === undefined,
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
        // Удалить можно только вакантную и без подчинённых — так же решает и
        // сервер; пункт, который заведомо откажет, только сбивает с толку.
        isVisible: (state) =>
          canManage &&
          state.data.projection === undefined &&
          state.data.holder === null &&
          !nodes.some((node) => node.parentId === state.node.id),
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
    [canManage, nodes, remove, t, toast],
  )

  const contacts = useCallback(
    (_context: OrgNodeContext<ProjectedOrgNode>, holder: OrgCardHolder) => (
      <ContactLines accountId={holder.id} />
    ),
    [],
  )

  const closeDialog = useCallback((open: boolean) => {
    if (!open) setEditing(null)
  }, [])

  return (
    <div className="space-y-4">
      {/* Сотрудники без должности в дереве не видны — и кадровик обязан об
          этом знать, иначе дерево выглядит полным, когда это не так.
          Чинится в карточке сотрудника, туда и ведёт ссылка. */}
      {unplaced !== undefined && unplaced.length > 0 ? (
        <p className="text-sm text-muted-foreground">
          {t('org.unplaced', { count: unplaced.length })}{' '}
          <span className="text-foreground">
            {unplaced.map((row) => row.fullName ?? `#${row.id}`).join(', ')}
          </span>
          {' — '}
          <Link to="/accounts" className="underline underline-offset-4">
            {t('org.unplacedFix')}
          </Link>
        </p>
      ) : null}

      {secondments.error ? (
        <p role="alert" className="text-sm text-destructive">
          {secondments.error.message}
        </p>
      ) : null}
      <OrgTree<ProjectedOrgNode>
        nodes={treeNodes}
        ariaLabel={t('org.title')}
        mode={canManage ? 'editable' : 'readonly'}
        defaultExpanded="none"
        labelOf={(node) => node.data.title}
        cardOf={(node) => node.data}
        actions={actions}
        renderExtraDetails={contacts}
      />

      {canManage ? (
        <ChangeParentDialog
          position={editing}
          nodes={nodes}
          open={editing !== null}
          onOpenChange={closeDialog}
        />
      ) : null}
    </div>
  )
}
