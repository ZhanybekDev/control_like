import { useRoles } from '@/entities/role'
import { useTranslation } from 'react-i18next'
import {
  useSetAccountRole,
  type Account,
  type AccountRole,
} from '@/entities/account'

const selectClass =
  'h-8 rounded-lg border border-input bg-transparent px-2 text-sm outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60 dark:bg-input/30'

// Редактор роли в строке таблицы «Пользователи». Список вариантов приходит с
// сервера: роли заводит администратор на странице «Роли и доступы», и жёсткий
// перечень здесь разошёлся бы с базой на первой же новой роли.
//
// Свою роль менять нельзя — сервер откажет, и выпадающий список заблокирован,
// чтобы человек не упирался в отказ. Роль владельца системы не меняет никто, и
// список у него заблокирован по той же причине: администраторы в роли `admin`
// равны и могли бы разжаловать друг друга, а владелец — тот, кого это не
// касается.
export function AccountRoleSelect({
  account,
  currentUsername,
}: {
  account: Account
  currentUsername: string | undefined
}) {
  const { t } = useTranslation()
  const setRole = useSetAccountRole()
  const roles = useRoles()
  const loginUsername = account.telegramUsername ?? account.username
  const isSelf = currentUsername != null && loginUsername === currentUsername
  const options = roles.data ?? []
  // Роль аккаунта без логина не задана — показываем ту, что назначается новым
  // логинам, потому что именно её человек и получит, когда логин появится.
  const role: AccountRole =
    account.role ?? options.find((item) => item.isDefault)?.code ?? ''

  return (
    <div className="flex flex-col gap-1">
      <select
        className={selectClass}
        aria-label={t('accounts.role.selectAria', {
          name: account.fullName || account.username,
        })}
        value={role}
        disabled={
          isSelf || account.isOwner || setRole.isPending || roles.isLoading
        }
        title={
          isSelf
            ? t('accounts.role.selfLocked')
            : account.isOwner
              ? t('accounts.role.ownerLocked')
              : t('fields.role')
        }
        onChange={(event) =>
          setRole.mutate({
            id: account.id,
            role: event.target.value,
          })
        }
      >
        {options.map((item) => (
          <option key={item.id} value={item.code}>
            {item.name}
          </option>
        ))}
      </select>
      {setRole.isError ? (
        <span className="text-xs text-destructive">
          {setRole.error.message}
        </span>
      ) : null}
    </div>
  )
}
