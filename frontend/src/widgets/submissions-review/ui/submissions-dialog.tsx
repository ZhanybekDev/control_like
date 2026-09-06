import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Inbox } from 'lucide-react'
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/shared/ui'
import { useSubmissions } from '@/entities/submission'
import { SubmissionsReview } from './submissions-review'

// The «Заявки» modal (same body as the monitoring dashboard tile), triggered by
// a button — used on the Users page so admins can moderate registration requests
// where they manage users.
export function SubmissionsDialog() {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const submissions = useSubmissions()
  // Counts everything awaiting a decision — including requests whose author never
  // confirmed Telegram, since they are told their request is being reviewed.
  const pending = (submissions.data ?? []).filter(
    (item) => item.status === 'pending' || item.status === 'awaiting_telegram',
  ).length

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          <Inbox />
          {t('submissions.zayavki')}
          {pending > 0 ? (
            <Badge variant="secondary" className="ml-1 font-normal">
              {pending}
            </Badge>
          ) : null}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t('submissions.zayavki')}</DialogTitle>
          <DialogDescription>
            {t('submissions.zayavkiNaDobavleniePolzovateley')}
          </DialogDescription>
        </DialogHeader>
        <SubmissionsReview />
      </DialogContent>
    </Dialog>
  )
}
