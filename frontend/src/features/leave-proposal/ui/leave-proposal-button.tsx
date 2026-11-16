import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, Lightbulb, Loader2, TriangleAlert } from 'lucide-react'
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Label,
  Textarea,
} from '@/shared/ui'
import { useCreateProposal } from '@/entities/proposal'

// Кнопка «Оставить предложение» и её модалка — одно поле описания, уходящее в
// очередь администратора.
//
// Раньше кнопка висела плавающей в правом нижнем углу и закрывала собой угол
// таблицы. Теперь её место — общая шапка, поэтому позиционирование ушло из
// компонента наружу: где стоять, решает раскладка, а не сама кнопка.
export function LeaveProposalButton({
  className,
  variant = 'outline',
}: {
  className?: string
  variant?: 'default' | 'outline' | 'ghost'
} = {}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const [sent, setSent] = useState(false)
  const [description, setDescription] = useState('')
  const create = useCreateProposal()

  function onOpenChange(next: boolean) {
    setOpen(next)
    if (!next) {
      setDescription('')
      setSent(false)
      create.reset()
    }
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault()
    const value = description.trim()
    if (!value) return
    create.mutate(value, {
      onSuccess: () => {
        setDescription('')
        setSent(true)
      },
    })
  }

  return (
    <>
      <Button
        type="button"
        variant={variant}
        size="sm"
        onClick={() => setOpen(true)}
        aria-label={t('proposals.leave')}
        className={className}
      >
        <Lightbulb />
        {/* Подпись скрыта на узком экране: рядом ещё профиль и кнопка меню, и
            полный текст вытесняет их за край. Имя кнопки для скринридера при
            этом не меняется — оно задано aria-label. */}
        <span className="hidden sm:inline" aria-hidden="true">
          {t('proposals.leave')}
        </span>
      </Button>

      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('proposals.predlozhenie')}</DialogTitle>
            <DialogDescription>
              {t('proposals.opishiteIdeyuIliUluchshenie')}
            </DialogDescription>
          </DialogHeader>

          {sent ? (
            <div className="flex flex-col items-center gap-3 py-6 text-center">
              <div className="flex size-11 items-center justify-center rounded-full bg-primary/10 text-primary">
                <Check className="size-6" />
              </div>
              <p className="text-sm text-muted-foreground">
                {t('proposals.spasiboPredlozhenieOtpravleno')}
              </p>
              <Button type="button" onClick={() => onOpenChange(false)}>
                {t('common.close')}
              </Button>
            </div>
          ) : (
            <form onSubmit={onSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="proposal-description">{t('misc.opisanie')}</Label>
                <Textarea
                  id="proposal-description"
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  rows={5}
                  placeholder={t('proposals.placeholder')}
                  autoFocus
                />
              </div>

              {create.isError ? (
                <div className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
                  <TriangleAlert className="size-4 shrink-0" />
                  {create.error.message}
                </div>
              ) : null}

              <Button
                type="submit"
                className="w-full"
                disabled={create.isPending || !description.trim()}
              >
                {create.isPending ? (
                  <Loader2 className="animate-spin" />
                ) : (
                  <Lightbulb />
                )}
                {create.isPending ? t('common.sending') : t('common.send')}
              </Button>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}
