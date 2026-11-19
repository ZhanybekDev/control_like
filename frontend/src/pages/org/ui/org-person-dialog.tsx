import { useMemo } from 'react'
import { useAccount } from '@/entities/account'
import { localizedName, useNameLabels } from '@/entities/config-option'
import { useOrgPersonCard } from '@/entities/org'
import { useHasPermission } from '@/entities/session'
import { AccountDetailsDialog } from '@/features/account-details'

/**
 * Карточка человека из окна блока или ПССИ.
 *
 * Публичная карточка оргструктуры нужна всегда: из неё берутся блоки, где
 * стоит человек. С `accounts.view` дополнительно приходит полная карточка
 * `Account` — с контактами, а с `accounts.manage` окно само покажет служебную
 * часть. Без права `/accounts/:id` не запрашивается вовсе.
 *
 * `accountId` после закрытия не обнуляется — окно закрывается флагом `open`,
 * и во время анимации закрытия в нём остаётся та же карточка, а не пустая
 * шапка.
 *
 * С правом окно ждёт оба ответа: показать публичную форму, пока грузится
 * полная, значило бы на секунду показать администратору не ту карточку. Ошибка
 * полной карточки (403, 404) показывается как есть, без тихого отката на
 * публичную форму.
 */
export function OrgPersonDialog({
  accountId,
  open,
  onClose,
}: {
  accountId: number | null
  open: boolean
  onClose: () => void
}) {
  const names = useNameLabels()
  const canView = useHasPermission('accounts.view')
  const card = useOrgPersonCard(accountId, open)
  const full = useAccount(accountId, canView && open)

  const units = useMemo(
    () =>
      card.data?.units.map((unit) =>
        localizedName(unit.name, unit, names.language),
      ),
    [card.data, names.language],
  )

  const account = canView
    ? card.data && full.data
      ? full.data
      : null
    : (card.data ?? null)
  const loading = open && (card.isPending || (canView && full.isPending))
  const error = card.error ?? (canView ? full.error : null)

  return (
    <AccountDetailsDialog
      source="org"
      account={account}
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
      orgUnits={units}
      loading={loading}
      error={error}
    />
  )
}
