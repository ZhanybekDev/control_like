import { Trash2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button, Tooltip, TooltipContent, TooltipTrigger } from '@/shared/ui'
import { useDeleteAccount, type Account } from '@/entities/account'

// Владельца системы удалить нельзя: удаление гасит его логин, а это то же
// понижение, только через другую кнопку — сервер откажет.
//
// Кнопка у него помечена `aria-disabled`, а НЕ `disabled`: браузер не шлёт
// события наведения на отключённый элемент, и подсказка — единственное, что
// объясняет причину, — до человека бы не дошла. Те же грабли уже прошли с
// кнопкой «Продлить» у неполного договора.
export function DeleteAccountButton({ account }: { account: Account }) {
  const { t } = useTranslation()
  const remove = useDeleteAccount()
  const isOwner = account.isOwner === true

  function onClick() {
    if (isOwner) return
    if (!window.confirm(t('accounts.delete.confirm', { name: account.username })))
      return
    void remove.mutate(account.id)
  }

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          size="icon-sm"
          variant="ghost"
          className="text-destructive hover:text-destructive aria-disabled:opacity-50"
          aria-label={
            isOwner ? t('accounts.delete.ownerBlocked') : t('common.delete')
          }
          disabled={remove.isPending}
          aria-disabled={isOwner || undefined}
          onClick={onClick}
        >
          <Trash2 />
        </Button>
      </TooltipTrigger>
      <TooltipContent>
        {isOwner ? t('accounts.delete.ownerTooltip') : t('common.delete')}
      </TooltipContent>
    </Tooltip>
  )
}
