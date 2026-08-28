import { useState } from 'react'
import { Loader2, Plus, Send, TriangleAlert, Trash2, X } from 'lucide-react'
import {
  Badge,
  Button,
  PageContainer,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@/shared/ui'
import { APP_TIME_ZONE } from '@/shared/lib/datetime'
import { useHasPermission } from '@/entities/session'
import { useRoles } from '@/entities/role'
import {
  useCancelMailing,
  useCreateMailing,
  useDeleteMailing,
  useMailings,
  useSendMailing,
  useUpdateMailing,
  type Mailing,
  type SaveMailingPayload,
} from '@/entities/mailing'
import { MailingForm } from '@/features/compose-mailing'
import { ScheduleTab } from './schedule-tab'
import { SystemTextsTab } from './system-texts-tab'

const STATUS_LABEL: Record<Mailing['status'], string> = {
  draft: 'Черновик',
  scheduled: 'Запланирована',
  sending: 'Отправляется',
  sent: 'Отправлена',
}

function formatMoment(iso: string): string {
  return new Intl.DateTimeFormat('ru-RU', {
    timeZone: APP_TIME_ZONE,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(iso))
}

/**
 * Итог отправки человеческим языком.
 *
 * Три числа, а не одно: «письмо ушло», «человеку некуда написать» и «Telegram не
 * принял» — разные беды с разным лечением, и свести их в «отправлено N» значит
 * заставить администратора гадать, куда делись остальные.
 */
function describeResult(mailing: Mailing): string {
  if (mailing.audienceCount === 0) {
    return 'Получателей не нашлось'
  }
  const parts = [`отправлено ${mailing.sentCount} из ${mailing.audienceCount}`]
  const noChat = mailing.audienceCount - mailing.reachableCount
  if (noChat > 0) parts.push(`без чата с ботом: ${noChat}`)
  if (mailing.failedCount > 0) parts.push(`не доставлено: ${mailing.failedCount}`)
  return parts.join(', ')
}

// Администратор выбирал «Кадровик», а не `hr` — код роли в списке читался бы
// как чужой технический мусор.
function describeAudience(
  mailing: Mailing,
  roleNames: Map<string, string>,
): string {
  if (mailing.audienceKind === 'all') return 'Всем сотрудникам'
  return [
    ...mailing.roleCodes.map((code) => roleNames.get(code) ?? code),
    ...mailing.subdivisions,
  ].join(', ')
}

function CustomMailingsTab() {
  const mailings = useMailings()
  const roles = useRoles()
  const canManage = useHasPermission('mailings.manage')
  const create = useCreateMailing()
  const update = useUpdateMailing()
  const remove = useDeleteMailing()
  const send = useSendMailing()
  const cancel = useCancelMailing()

  // null — форма закрыта; объект — правим его; 'new' — пишем новую. Состояние
  // одно, потому что открытых форм тоже одна.
  const [editing, setEditing] = useState<Mailing | 'new' | null>(null)
  // Текст рассылки человек писал руками, и восстановить его неоткуда — удаление
  // спрашивает подтверждение прямо в строке, без модального окна.
  const [confirmingDelete, setConfirmingDelete] = useState<number | null>(null)
  const saveError =
    create.error?.message ?? update.error?.message ?? null
  const actionError = send.error?.message ?? cancel.error?.message ?? null

  function save(payload: SaveMailingPayload): void {
    if (editing === 'new') {
      create.mutate(payload, { onSuccess: () => setEditing(null) })
      return
    }
    if (editing !== null) {
      update.mutate(
        { id: editing.id, payload },
        { onSuccess: () => setEditing(null) },
      )
    }
  }

  if (mailings.isLoading) {
    return (
      <div className="flex items-center gap-2 py-16 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" />
        Загружаем рассылки…
      </div>
    )
  }

  if (mailings.isError) {
    return (
      <div className="flex items-center gap-2 py-16 text-sm text-destructive">
        <TriangleAlert className="size-4 shrink-0" />
        {mailings.error.message}
      </div>
    )
  }

  const rows = mailings.data ?? []
  const roleNames = new Map(
    (roles.data ?? []).map((role) => [role.code, role.name]),
  )

  return (
    <div className="space-y-6">
      <p className="max-w-2xl text-sm text-muted-foreground">
        Свои письма сотрудникам через бота. Кому приходят системные напоминания —
        это не здесь, а галочками «Рассылки» на странице «Роли и доступы».
      </p>

        {editing !== null ? (
          <section className="rounded-lg border border-border p-4">
            <h3 className="mb-4 text-sm font-medium">
              {editing === 'new' ? 'Новая рассылка' : 'Правка рассылки'}
            </h3>
            <MailingForm
              mailing={editing === 'new' ? null : editing}
              saving={create.isPending || update.isPending}
              error={saveError}
              onSave={save}
              onCancel={() => setEditing(null)}
            />
          </section>
        ) : canManage ? (
          <Button onClick={() => setEditing('new')}>
            <Plus className="size-4" />
            Новая рассылка
          </Button>
        ) : null}

        {actionError ? (
          <p className="flex items-center gap-2 text-sm text-destructive">
            <TriangleAlert className="size-4 shrink-0" />
            {actionError}
          </p>
        ) : null}

        {rows.length === 0 ? (
          <p className="py-8 text-sm text-muted-foreground">
            Пока ни одной рассылки.
          </p>
        ) : (
          <ul className="space-y-3">
            {rows.map((mailing) => (
              <li
                key={mailing.id}
                className="rounded-lg border border-border p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{mailing.title}</span>
                      <Badge
                        variant={
                          mailing.status === 'sent' ? 'secondary' : 'outline'
                        }
                      >
                        {STATUS_LABEL[mailing.status]}
                      </Badge>
                    </div>
                    {/* Тело обрезается тремя строками: четыре тысячи символов
                        растянули бы список до нечитаемости. Целиком текст виден
                        в форме правки. */}
                    <p className="mt-1 line-clamp-3 whitespace-pre-wrap text-sm text-muted-foreground">
                      {mailing.body}
                    </p>
                    <p className="mt-2 text-xs text-muted-foreground">
                      {describeAudience(mailing, roleNames)}
                      {mailing.scheduledAt
                        ? ` · ${formatMoment(mailing.scheduledAt)}`
                        : ''}
                      {mailing.status === 'sent'
                        ? ` · ${describeResult(mailing)}`
                        : ''}
                    </p>
                  </div>

                  {canManage && mailing.status !== 'sent' ? (
                    <div className="flex shrink-0 flex-wrap gap-2">
                      <Button
                        size="sm"
                        disabled={send.isPending}
                        onClick={() => send.mutate(mailing.id)}
                      >
                        <Send className="size-4" />
                        Отправить сейчас
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          setConfirmingDelete(null)
                          setEditing(mailing)
                        }}
                      >
                        Изменить
                      </Button>
                      {mailing.status === 'scheduled' ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={cancel.isPending}
                          onClick={() => cancel.mutate(mailing.id)}
                        >
                          <X className="size-4" />
                          Отменить
                        </Button>
                      ) : null}
                      {confirmingDelete === mailing.id ? (
                        <>
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={remove.isPending}
                            onClick={() =>
                              remove.mutate(mailing.id, {
                                onSuccess: () => setConfirmingDelete(null),
                              })
                            }
                          >
                            <Trash2 className="size-4" />
                            Точно удалить
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => setConfirmingDelete(null)}
                          >
                            Не удалять
                          </Button>
                        </>
                      ) : (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setConfirmingDelete(mailing.id)}
                        >
                          <Trash2 className="size-4" />
                          Удалить
                        </Button>
                      )}
                    </div>
                  ) : null}
                </div>
              </li>
            ))}
        </ul>
      )}
    </div>
  )
}

export function MailingsPage() {
  return (
    <PageContainer
      title="Рассылки"
      description="Свои письма сотрудникам и тексты системных напоминаний."
    >
      <Tabs defaultValue="custom">
        <TabsList className="mb-4">
          <TabsTrigger value="custom">Свои</TabsTrigger>
          <TabsTrigger value="system">Системные тексты</TabsTrigger>
          <TabsTrigger value="schedule">Когда уходят</TabsTrigger>
        </TabsList>
        <TabsContent value="custom">
          <CustomMailingsTab />
        </TabsContent>
        <TabsContent value="system">
          <SystemTextsTab />
        </TabsContent>
        <TabsContent value="schedule">
          <ScheduleTab />
        </TabsContent>
      </Tabs>
    </PageContainer>
  )
}
