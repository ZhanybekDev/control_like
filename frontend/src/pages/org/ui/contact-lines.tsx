import { useTranslation } from 'react-i18next'
import { useAccounts } from '@/entities/account'
import { useHasPermission } from '@/entities/session'
import { TelegramLink, WhatsappLink } from '@/shared/ui'

/**
 * Телефон и Telegram коллеги — дописываются в справку о человеке.
 *
 * Ядро дерева их не знает и знать не может: карточка приходит маршрутом
 * оргструктуры, а контакты лежат в справочнике сотрудников за отдельным правом.
 * Поэтому это слот страницы (`renderExtraDetails`), а не поле узла.
 */
function Lines({ accountId }: { accountId: number }) {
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
 * Контакты показываются тому, у кого есть право на справочник.
 *
 * Право проверяется здесь, а не внутри: условного вызова хука не бывает,
 * поэтому условным делается сам компонент со справочником. Нет права — он не
 * смонтирован, и запроса, который вернул бы 403, не случается вовсе.
 */
export function ContactLines({ accountId }: { accountId: number }) {
  const seesContacts = useHasPermission('accounts.view')
  return seesContacts ? <Lines accountId={accountId} /> : null
}
