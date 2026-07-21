import { Trash2 } from 'lucide-react'
import { Button, Tooltip, TooltipContent, TooltipTrigger } from '@/shared/ui'
import { useDeleteAccount, type Account } from '@/entities/account'

export function DeleteAccountButton({ account }: { account: Account }) {
  const remove = useDeleteAccount()

  function onClick() {
    if (!window.confirm(`Удалить @${account.username}?`)) return
    void remove.mutate(account.id)
  }

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          size="icon-sm"
          variant="ghost"
          className="text-destructive hover:text-destructive"
          aria-label="Удалить"
          disabled={remove.isPending}
          onClick={onClick}
        >
          <Trash2 />
        </Button>
      </TooltipTrigger>
      <TooltipContent>Удалить</TooltipContent>
    </Tooltip>
  )
}
