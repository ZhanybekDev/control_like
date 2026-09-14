import { useCallback, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import type { OrgNode } from '@/entities/org'
import {
  OrgTree,
  type OrgNodeContext,
  type OrgTreeNode,
} from '@/widgets/org-tree'
import { ContactLines } from './contact-lines'

/**
 * Онбординг: кто есть кто и кто у кого в подчинении.
 *
 * Только чтение и никаких метрик — новичку важно устройство организации, а не
 * то, как отдел закрывает задачи. Дерево начинается свёрнутым: раскрытое
 * целиком, оно с первого экрана заваливает человека сорока незнакомыми именами,
 * а свёрнутое читается сверху вниз — от директора к тому отделу, который нужен.
 * Сколько под карточкой людей, видно по счётчику на ней.
 *
 * Справка о человеке всплывает по наведению на карточку и по приходу на неё
 * фокуса — своего диалога или поповера здесь нет. Раньше был: по нажатию. Это
 * означало две всплывающие подсказки на одной карточке с наполовину
 * одинаковым содержимым и обязательный клик ради строки «должность».
 */
export function OnboardingTree({ nodes }: { nodes: readonly OrgNode[] }) {
  const { t } = useTranslation()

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

  const contacts = useCallback(
    (context: OrgNodeContext<OrgNode>) => (
      <ContactLines accountId={context.node.id} />
    ),
    [],
  )

  return (
    <OrgTree<OrgNode>
      nodes={treeNodes}
      ariaLabel={t('org.title')}
      mode="readonly"
      defaultExpanded="none"
      labelOf={(node) => node.data.fullName}
      cardOf={(node) => node.data}
      renderExtraDetails={contacts}
    />
  )
}
