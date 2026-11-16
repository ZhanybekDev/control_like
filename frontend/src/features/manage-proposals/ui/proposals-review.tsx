import { Loader2, TriangleAlert } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/shared/lib'
import {
  useProposals,
  useUpdateProposalStatus,
  type ProposalStatus,
} from '@/entities/proposal'

const selectClass =
  'h-8 rounded-lg border border-input bg-transparent px-2 text-sm outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60 dark:bg-input/30'

const STATUS_TINT: Record<ProposalStatus, string> = {
  in_progress: 'border-l-amber-500',
  accepted: 'border-l-emerald-500',
  rejected: 'border-l-destructive',
}

function formatSentAt(iso: string): string {
  return new Date(iso).toLocaleString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

// Admin review list: every proposal with its author, when it was sent, and a
// status control (В работе / Принято / Отклонено). Rendered inside the
// «Предложения» modal on the Configuration page.
export function ProposalsReview() {
  const { t } = useTranslation()
  const { data, isLoading, isError } = useProposals()
  const update = useUpdateProposalStatus()
  const proposals = data ?? []

  if (isLoading) {
    return (
      <div className="flex justify-center py-8">
        <Loader2 className="size-5 animate-spin text-muted-foreground" />
      </div>
    )
  }

  if (isError) {
    return (
      <div className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
        <TriangleAlert className="size-4 shrink-0" />
        {t('proposals.neUdalosZagruzitPredlozheniya')}
      </div>
    )
  }

  if (proposals.length === 0) {
    return (
      <p className="py-8 text-center text-sm text-muted-foreground">
        {t('proposals.pokaNetPredlozheniy')}
      </p>
    )
  }

  return (
    <ul className="space-y-3">
      {proposals.map((proposal) => (
        <li
          key={proposal.id}
          className={cn(
            'space-y-2 rounded-lg border border-l-4 bg-card/50 p-3',
            STATUS_TINT[proposal.status],
          )}
        >
          <p className="whitespace-pre-wrap text-sm">{proposal.description}</p>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-muted-foreground">
              {proposal.author.fullName ?? proposal.author.username} ·{' '}
              {formatSentAt(proposal.createdAt)}
            </span>
            <select
              className={selectClass}
              value={proposal.status}
              disabled={update.isPending}
              aria-label={t('proposals.statusAria', { id: proposal.id })}
              onChange={(event) =>
                update.mutate({
                  id: proposal.id,
                  status: event.target.value as ProposalStatus,
                })
              }
            >
              <option value="in_progress">{t('proposals.vRabote')}</option>
              <option value="accepted">{t('proposals.prinyato')}</option>
              <option value="rejected">{t('proposals.otkloneno')}</option>
            </select>
          </div>
        </li>
      ))}
    </ul>
  )
}
