import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { DoorOpen } from 'lucide-react'
import { Button } from '@/shared/ui'
import { useChatMe } from '@/entities/chat'
import { SendTaskDialog } from './send-task-dialog'

/**
 * «Задача в кабинет» на доске задач: та же задача, что из треда, только
 * кабинет выбирается в диалоге. Без своего кабинета чата нет — нет и кнопки.
 */
export function SendTaskButton() {
  const { t } = useTranslation()
  const me = useChatMe()
  const [open, setOpen] = useState(false)
  if (!me.data?.cabinet) return null
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        <DoorOpen />
        {t('chat.sendTask.trigger')}
      </Button>
      <SendTaskDialog open={open} onOpenChange={setOpen} />
    </>
  )
}
