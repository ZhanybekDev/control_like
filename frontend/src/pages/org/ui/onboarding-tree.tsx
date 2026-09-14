import { useCallback, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { useAccounts } from '@/entities/account'
import { useHasPermission } from '@/entities/session'
import type { OrgNode } from '@/entities/org'
import { TelegramLink, WhatsappLink } from '@/shared/ui'
import {
  OrgTree,
  type OrgNodeContext,
  type OrgTreeNode,
} from '@/widgets/org-tree'

/**
 * Контакты коллеги — отдельным компонентом, и это не декомпозиция ради неё самой.
 *
 * Телефон и Telegram закрыты правом `accounts.view`, и запрашивать справочник
 * имеет смысл только тому, у кого оно есть. Условного вызова хука не бывает,
 * поэтому условным делается сам компонент: нет права — он не смонтирован, и
 * запроса, который вернул бы 403, не случается вовсе.
 */
function ContactLines({ accountId }: { accountId: number }) {
  const { t } = useTranslation()
  const { data: accounts } = useAccounts()
  const account = accounts?.find((row) => row.id === accountId)
  if (account === undefined) return null

  return (
    <>
      <dt className="text-muted-foreground">{t('fields.phone')}</dt>
      <dd>
        <WhatsappLink phone={account.phone} />
      </dd>
      {account.telegramUsername ? (
        <>
          <dt className="text-muted-foreground">{t('org.telegram')}</dt>
          <dd>
            <TelegramLink username={account.telegramUsername} />
          </dd>
        </>
      ) : null}
    </>
  )
}

/**
 * Онбординг: кто есть кто и кто у кого в подчинении.
 *
 * Только чтение и никаких метрик — новичку важно устройство организации, а не
 * то, как отдел закрывает задачи. Дерево раскрыто целиком: человек, впервые
 * увидевший организацию, не должен догадываться, что под карточками что-то
 * есть.
 *
 * Справка о человеке всплывает по наведению на карточку и по приходу на неё
 * фокуса — своего диалога или поповера здесь нет. Раньше был: по нажатию. Это
 * означало две всплывающие подсказки на одной карточке с наполовину
 * одинаковым содержимым и обязательный клик ради строки «должность».
 */
export function OnboardingTree({ nodes }: { nodes: readonly OrgNode[] }) {
  const { t } = useTranslation()
  const seesContacts = useHasPermission('accounts.view')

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
    (context: OrgNodeContext<OrgNode>) =>
      seesContacts ? <ContactLines accountId={context.node.id} /> : null,
    [seesContacts],
  )

  return (
    <OrgTree<OrgNode>
      nodes={treeNodes}
      ariaLabel={t('org.title')}
      mode="readonly"
      defaultExpanded="all"
      labelOf={(node) => node.data.fullName}
      cardOf={(node) => node.data}
      renderExtraDetails={contacts}
    />
  )
}
