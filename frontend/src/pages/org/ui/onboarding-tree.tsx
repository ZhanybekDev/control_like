import { useCallback, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useAccounts } from '@/entities/account'
import { useHasPermission } from '@/entities/session'
import type { OrgNode } from '@/entities/org'
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
  WhatsappLink,
  useReturnFocus,
} from '@/shared/ui'
import { OrgTree, type OrgNodeContext, type OrgTreeNode } from '@/widgets/org-tree'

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
          <dd>@{account.telegramUsername}</dd>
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
 */
export function OnboardingTree({ nodes }: { nodes: readonly OrgNode[] }) {
  const { t } = useTranslation()
  const [openId, setOpenId] = useState<number | null>(null)
  const seesContacts = useHasPermission('accounts.view')
  // Триггера у поповера нет — только якорь, — поэтому фокус после закрытия
  // возвращаем сами: иначе человек, нажавший Enter на узле и Escape на
  // карточке, оказывался бы в начале страницы, потеряв место в дереве.
  const returnFocus = useReturnFocus()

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

  const toggleCard = useCallback((context: OrgNodeContext<OrgNode>) => {
    setOpenId((current) =>
      current === context.node.id ? null : context.node.id,
    )
  }, [])

  const openNode = openId === null ? null : nodes.find((n) => n.id === openId)

  return (
    <>
      <OrgTree<OrgNode>
        nodes={treeNodes}
        ariaLabel={t('org.title')}
        mode="readonly"
        defaultExpanded="all"
        labelOf={(node) => node.data.fullName}
        cardOf={(node) => node.data}
        onActivate={toggleCard}
      />

      {/* Поповер один на всё дерево: сорок поповеров, по одному на карточку, —
          это сорок порталов в разметке ради одного открытого. Якорем служит
          середина экрана, потому что карточка могла уехать за горизонтальную
          прокрутку, и поповер уехал бы вместе с ней. */}
      <Popover
        open={openNode !== undefined && openNode !== null}
        onOpenChange={(open) => {
          if (!open) setOpenId(null)
        }}
      >
        <PopoverAnchor className="fixed left-1/2 top-1/2" />
        <PopoverContent className="w-80 space-y-2" {...returnFocus}>
          {openNode == null ? null : (
            <>
              <p className="text-sm font-medium">
                {openNode.fullName ?? t('org.noName')}
              </p>
              <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
                <dt className="text-muted-foreground">{t('org.position')}</dt>
                <dd>{openNode.position ?? '—'}</dd>
                <dt className="text-muted-foreground">{t('org.subdivision')}</dt>
                <dd>{openNode.pssiName}</dd>
                {openNode.username ? (
                  <>
                    <dt className="text-muted-foreground">{t('org.instagram')}</dt>
                    <dd>@{openNode.username}</dd>
                  </>
                ) : null}
                {seesContacts ? <ContactLines accountId={openNode.id} /> : null}
              </dl>
            </>
          )}
        </PopoverContent>
      </Popover>
    </>
  )
}
