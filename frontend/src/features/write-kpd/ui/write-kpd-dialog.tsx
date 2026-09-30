import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/shared/ui'
import type { MyDay } from '@/entities/kpd'
import { KpdDayForm } from './kpd-day-form'

/**
 * Написать или поправить свой КПД, не уходя со страницы.
 *
 * Раньше кнопка на Главной вела в раздел, и до поля человек добирался через
 * переход, загрузку списка дней и выбор сегодняшнего — четыре шага ради одного
 * абзаца, который он уже держал в голове.
 *
 * Форма внутри создаётся только при открытии: иначе черновик пережил бы отмену,
 * и в следующий раз человек увидел бы в поле текст, от которого только что
 * отказался.
 *
 * `trigger` принимается элементом, а не собирается здесь: `DialogTrigger asChild`
 * передаёт в него обработчик и ref, и компонент-обёртка, не пробрасывающая
 * props, молча оставила бы кнопку неработающей.
 */
export function WriteKpdDialog({
  today,
  trigger,
}: {
  today: MyDay
  trigger: ReactNode
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {today.report === null ? t('kpdCard.write') : t('kpdCard.edit')}
          </DialogTitle>
          <DialogDescription>{t('kpdCard.dialogHint')}</DialogDescription>
        </DialogHeader>
        {/* Курсор сразу в поле: человек нажал «Написать КПД», чтобы писать. */}
        {open ? (
          <KpdDayForm saved={today} autoFocus onSaved={() => setOpen(false)} />
        ) : null}
      </DialogContent>
    </Dialog>
  )
}
