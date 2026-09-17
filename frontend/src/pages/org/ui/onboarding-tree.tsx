import { useCallback, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import type { OrgNode } from '@/entities/org'
import {
  OrgTree,
  type OrgCardHolder,
  type OrgNodeContext,
  type OrgTreeNode,
} from '@/widgets/org-tree'
import { ContactLines } from './contact-lines'

/**
 * Онбординг: какие должности есть, кто их занимает и кто кому подчиняется.
 *
 * Только чтение и никаких метрик — новичку важно устройство организации, а не
 * то, как отдел закрывает задачи. Дерево начинается свёрнутым: раскрытое
 * целиком, оно с первого экрана заваливает человека сорока незнакомыми именами,
 * а свёрнутое читается сверху вниз — от директора к тому отделу, который нужен.
 * Сколько под карточкой должностей, видно по счётчику на ней.
 *
 * Справка о человеке всплывает по наведению на его строку и по приходу на неё
 * фокуса — своего диалога или поповера здесь нет.
 */
export function OnboardingTree({ nodes }: { nodes: readonly OrgNode[] }) {
  const { t } = useTranslation()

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

  const contacts = useCallback(
    (_context: OrgNodeContext<OrgNode>, holder: OrgCardHolder) => (
      <ContactLines accountId={holder.id} />
    ),
    [],
  )

  return (
    <OrgTree<OrgNode>
      nodes={treeNodes}
      ariaLabel={t('org.title')}
      mode="readonly"
      defaultExpanded="none"
      labelOf={(node) => node.data.title}
      cardOf={(node) => node.data}
      renderExtraDetails={contacts}
    />
  )
}
