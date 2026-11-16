import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import {
  AtSign,
  Briefcase,
  Building2,
  Calendar,
  Check,
  Loader2,
  Phone,
  Send,
  Trash2,
  TriangleAlert,
  X,
} from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { ApiError } from '@/shared/api'
import { APP_TIME_ZONE, formatBirthDate } from '@/shared/lib'
import {
  Badge,
  Button,
  Card,
  CardContent,
  DEFAULT_PAGE_SIZE,
  Pagination,
} from '@/shared/ui'
import { accountKeys, isLoginTakenError, isPhoneTakenError } from '@/entities/account'
import { ViewAccountPassword } from '@/entities/account-password'
import { useHasPermission } from '@/entities/session'
import {
  useApproveSubmission,
  useDeleteSubmission,
  useRejectSubmission,
  useSubmissions,
  type AccountSubmission,
  type SubmissionStatus,
} from '@/entities/submission'
import { useNameLabels } from '@/entities/config-option'

// Числовая дата — дд.мм.гггг на обоих языках: для ky-KG браузеры и Node
// выдают разный, местами путаный порядок (например «2026-12-03» для 12 марта).
const NUMERIC_DATE_LOCALE = 'ru-RU'

const STATUS_VARIANT: Record<
  SubmissionStatus,
  'default' | 'secondary' | 'destructive' | 'outline'
> = {
  // awaiting_code is filtered out server-side; kept for exhaustiveness.
  awaiting_code: 'outline',
  awaiting_telegram: 'outline',
  pending: 'default',
  approved: 'secondary',
  rejected: 'destructive',
}

const STATUS_LABEL: Record<SubmissionStatus, string> = {
  awaiting_code: 'submissions.status.awaiting_code',
  awaiting_telegram: 'submissions.status.awaiting_telegram',
  pending: 'submissions.status.pending',
  approved: 'submissions.status.approved',
  rejected: 'submissions.status.rejected',
}

// Statuses a moderator can act on: a request that never got its Telegram
// handshake is still a real request, and its author has been told to wait.
const ACTIONABLE_STATUSES: readonly SubmissionStatus[] = [
  'pending',
  'awaiting_telegram',
]

function formatReceivedAt(iso: string): string {
  return new Date(iso).toLocaleString(NUMERIC_DATE_LOCALE, {
    timeZone: APP_TIME_ZONE,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

// Submissions moderation block (modal body on the monitoring dashboard):
// incoming user registration requests with admin approve/reject/delete actions.
export function SubmissionsReview() {
  const { t } = useTranslation()
  const qc = useQueryClient()
  const isAdmin = useHasPermission('accounts.manage')
  const submissions = useSubmissions()
  const approve = useApproveSubmission()
  const reject = useRejectSubmission()
  const remove = useDeleteSubmission()
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState<number>(DEFAULT_PAGE_SIZE)

  const all = submissions.data ?? []
  const pageCount = Math.max(1, Math.ceil(all.length / pageSize))
  const currentPage = Math.min(page, pageCount)
  const start = (currentPage - 1) * pageSize
  const pageItems = all.slice(start, start + pageSize)

  // A page-size change resets to the first page so the visible range stays
  // predictable instead of landing mid-list.
  const setPageSizeFromStart = (value: number) => {
    setPageSize(value)
    setPage(1)
  }

  // Id of the row whose action is currently in flight (null when idle), so only
  // that card shows a spinner and every action is locked while one runs.
  const pendingId = approve.isPending
    ? approve.variables
    : reject.isPending
      ? reject.variables
      : remove.isPending
        ? remove.variables
        : null

  // Approving an already-registered login returns 409 — surface that distinctly.
  // The phone of another active employee is a 409 too, with its own code, and so
  // is an Instagram login that equals someone else's login key.
  const actionError = approve.isError
    ? isPhoneTakenError(approve.error)
      ? t('fields.phoneTaken')
      : isLoginTakenError(approve.error)
        ? t('fields.loginTaken')
        : approve.error instanceof ApiError && approve.error.status === 409
          ? t('submissions.duplicate')
          : approve.error.message
    : reject.isError
      ? reject.error.message
      : remove.isError
        ? remove.error.message
        : null

  function onApprove(id: number) {
    approve.mutate(id, {
      // The new account must show up on the accounts page immediately.
      onSuccess: () => qc.invalidateQueries({ queryKey: accountKeys.all }),
    })
  }

  return (
    <div className="space-y-4">
      {actionError ? (
        <p className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          <TriangleAlert className="size-4 shrink-0" />
          {actionError}
        </p>
      ) : null}

      {submissions.isPending ? (
        <div className="flex justify-center py-12">
          <Loader2 className="size-6 animate-spin text-muted-foreground" />
        </div>
      ) : submissions.isError ? (
        <p className="flex items-center gap-2 text-sm text-destructive">
          <TriangleAlert className="size-4 shrink-0" />
          {submissions.error.message}
        </p>
      ) : all.length === 0 ? (
        <p className="rounded-lg border border-dashed py-10 text-center text-muted-foreground">
          {t('submissions.empty')}
        </p>
      ) : (
        <>
          <div className="grid gap-4">
            {pageItems.map((item) => (
              <SubmissionCard
                key={item.id}
                item={item}
                disabled={pendingId !== null}
                busy={pendingId === item.id}
                canModerate={isAdmin}
                onApprove={() => onApprove(item.id)}
                onReject={() => reject.mutate(item.id)}
                onDelete={() => remove.mutate(item.id)}
              />
            ))}
          </div>
          <Pagination
            page={currentPage}
            pageCount={pageCount}
            pageSize={pageSize}
            rangeStart={start + 1}
            rangeEnd={Math.min(start + pageSize, all.length)}
            total={all.length}
            onPageChange={setPage}
            onPageSizeChange={setPageSizeFromStart}
          />
        </>
      )}
    </div>
  )
}

function SubmissionCard({
  item,
  disabled,
  busy,
  canModerate,
  onApprove,
  onReject,
  onDelete,
}: {
  item: AccountSubmission
  disabled: boolean
  busy: boolean
  canModerate: boolean
  onApprove: () => void
  onReject: () => void
  onDelete: () => void
}) {
  const { t } = useTranslation()
  const names = useNameLabels()
  return (
    <Card>
      <CardContent className="space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-0.5">
            <p className="font-medium">{item.fullName}</p>
            <p className="text-sm text-muted-foreground">
              {t('submissions.receivedAt', { date: formatReceivedAt(item.createdAt) })}
            </p>
          </div>
          <Badge variant={STATUS_VARIANT[item.status]} className="font-normal">
            {t(STATUS_LABEL[item.status])}
          </Badge>
        </div>

        <dl className="grid gap-x-4 gap-y-1.5 text-sm sm:grid-cols-2">
          <Field icon={<AtSign className="size-4" />} value={`@${item.instagramUsername}`} />
          <Field icon={<Phone className="size-4" />} value={item.whatsapp} />
          <Field icon={<Building2 className="size-4" />} value={item.pssiName && names.subdivision(item.pssiName)} />
          <Field icon={<Briefcase className="size-4" />} value={item.position && names.position(item.position)} />
          {item.birthDate ? (
            <Field
              icon={<Calendar className="size-4" />}
              value={formatBirthDate(item.birthDate)}
            />
          ) : null}
          {item.telegramUsername ? (
            <Field
              icon={<Send className="size-4" />}
              value={`@${item.telegramUsername}`}
            />
          ) : null}
        </dl>

        {item.status === 'awaiting_telegram' ? (
          <p className="flex items-center gap-2 rounded-lg border border-dashed px-3 py-2 text-xs text-muted-foreground">
            <TriangleAlert className="size-4 shrink-0" />
            {t('submissions.noTelegram')}
          </p>
        ) : null}

        {canModerate ? <ViewAccountPassword kind="submission" id={item.id} /> : null}
        {canModerate ? (
          <div className="flex flex-wrap gap-2 pt-1">
            {ACTIONABLE_STATUSES.includes(item.status) ? (
              <>
                <Button size="sm" onClick={onApprove} disabled={disabled}>
                  {busy ? <Loader2 className="animate-spin" /> : <Check />}
                  {t('submissions.accept')}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={onReject}
                  disabled={disabled}
                >
                  <X />
                  {t('submissions.reject')}
                </Button>
              </>
            ) : null}
            <Button
              size="sm"
              variant="ghost"
              onClick={onDelete}
              disabled={disabled}
              aria-label={t('common.delete')}
            >
              <Trash2 className="text-destructive" />
              {t('common.delete')}
            </Button>
          </div>
        ) : null}
      </CardContent>
    </Card>
  )
}

function Field({ icon, value }: { icon: ReactNode; value: string }) {
  return (
    <div className="flex items-center gap-2">
      <span className="text-muted-foreground">{icon}</span>
      <span className="truncate">{value}</span>
    </div>
  )
}
