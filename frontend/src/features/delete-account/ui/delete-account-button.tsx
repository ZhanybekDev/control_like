import { Trash2 } from 'lucide-react'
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
  const remove = useDeleteAccount()
  const isOwner = account.isOwner === true

  function onClick() {
    if (isOwner) return
    if (!window.confirm(`Удалить @${account.username}?`)) return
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
            isOwner ? 'Удалить нельзя: владелец системы' : 'Удалить'
          }
          disabled={remove.isPending}
          aria-disabled={isOwner || undefined}
          onClick={onClick}
        >
          <Trash2 />
        </Button>
      </TooltipTrigger>
      <TooltipContent>
        {isOwner ? 'Владелец системы — удалить нельзя' : 'Удалить'}
      </TooltipContent>
    </Tooltip>
  )
}
