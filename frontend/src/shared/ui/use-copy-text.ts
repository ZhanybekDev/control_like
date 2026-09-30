import { useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { useToast } from './toast-context'

/**
 * Копирование текста в буфер. Не вышло (браузер не дал доступа, вкладка не в
 * фокусе) — тост с ошибкой, а не тишина: иначе человек думает, что скопировал.
 * `copied` — заголовок тоста об успехе; не задан — успех без тоста.
 */
export function useCopyText(): (text: string, copied?: string) => void {
  const { t } = useTranslation()
  const { toast } = useToast()
  return useCallback(
    (text: string, copied?: string) => {
      const failed = () => toast({ variant: 'destructive', title: t('common.copyFailed') })
      if (!navigator.clipboard) {
        failed()
        return
      }
      navigator.clipboard.writeText(text).then(() => {
        if (copied) toast({ title: copied })
      }, failed)
    },
    [t, toast],
  )
}
