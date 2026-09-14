import { useCallback, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { UserCog } from 'lucide-react'
import type { OrgNode } from '@/entities/org'
import { useHasPermission } from '@/entities/session'
import { ChangeManagerDialog } from '@/features/change-manager'
import {
  OrgTree,
  type OrgNodeAction,
  type OrgNodeContext,
  type OrgTreeNode,
} from '@/widgets/org-tree'
import { ContactLines } from './contact-lines'

/**
 * Кадры: то же дерево, но руководителя можно сменить.
 *
 * Действие показывается по праву `org.manage` — это удобство, а не защита:
 * источник правды по правам сервер, он же и откажет. Скрытая кнопка лишь не
 * обещает того, чего человек всё равно не сможет сделать.
 *
 * Диалог выбора один на всё дерево, а не свой у каждой карточки: открытым он
 * бывает ровно один, а сорок смонтированных означали бы сорок списков
 * кандидатов в разметке.
 */
export function HrTree({ nodes }: { nodes: readonly OrgNode[] }) {
  const { t } = useTranslation()
  const canManage = useHasPermission('org.manage')
  const [editing, setEditing] = useState<OrgNode | null>(null)

  const treeNodes = useMemo<OrgTreeNode<OrgNode>[]>(
    () =>
      nodes.map((node) => ({
        id: node.id,
        parentId: node.managerId,
        data: node,
        childCount: node.childCount,
      })),
    [nodes],
  )

  const actions = useMemo<OrgNodeAction<OrgNode>[]>(
    () => [
      {
        id: 'change-manager',
        icon: UserCog,
        label: () => t('changeManager.action'),
        isVisible: () => canManage,
        run: (state) => {
          setEditing(state.data)
          // Диалог живёт своей жизнью: сам по себе он не «выполняется», и
          // держать спиннер на пункте меню, пока человек выбирает, было бы
          // враньём.
          return Promise.resolve()
        },
      },
    ],
    [canManage, t],
  )

  const contacts = useCallback(
    (context: OrgNodeContext<OrgNode>) => (
      <ContactLines accountId={context.node.id} />
    ),
    [],
  )

  const closeDialog = useCallback((open: boolean) => {
    if (!open) setEditing(null)
  }, [])

  return (
    <>
      <OrgTree<OrgNode>
        nodes={treeNodes}
        ariaLabel={t('org.title')}
        mode={canManage ? 'editable' : 'readonly'}
        defaultExpanded="none"
        labelOf={(node) => node.data.fullName}
        cardOf={(node) => node.data}
        actions={actions}
        renderExtraDetails={contacts}
      />

      <ChangeManagerDialog
        employee={editing}
        nodes={nodes}
        open={editing !== null}
        onOpenChange={closeDialog}
      />
    </>
  )
}
