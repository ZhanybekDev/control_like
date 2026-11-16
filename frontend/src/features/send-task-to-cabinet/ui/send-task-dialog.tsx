import { useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { FileText, ImageIcon, TriangleAlert } from 'lucide-react'
import {
  Button,
  DatePicker,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  SearchableSelect,
  Textarea,
  useToast,
} from '@/shared/ui'
import { uuidV4 } from '@/shared/lib'
import {
  PendingChip,
  usePendingUploads,
  useRoomMembers,
  useRooms,
  useSendTask,
  type CabinetRef,
} from '@/entities/chat'
import { byCabinetNumber, cabinetLabel } from '@/entities/cabinet'
import { fromDateInputValue } from '@/entities/task'
import { useNameLabels } from '@/entities/config-option'

// Те же пределы, что у сервера и у формы задачи на доске.
const MAX_TITLE = 200
const MAX_DESCRIPTION = 5000

/**
 * Задача сотруднику другого кабинета: создаётся и уходит в тред карточкой,
 * исполнитель узнаёт о ней сразу (колокольчик и Telegram).
 *
 * Из треда кабинет уже известен и не выбирается; со страницы задач — сначала
 * кабинет, потом человек из него: поручить можно только тому, кто там сидит.
 */
export function SendTaskDialog({
  open,
  onOpenChange,
  peer,
  onSent,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  peer?: CabinetRef
  onSent?: (cabinet: CabinetRef) => void
}) {
  const { t } = useTranslation()
  const names = useNameLabels()
  const { toast } = useToast()
  const send = useSendTask()
  const uploads = usePendingUploads()
  const mediaInput = useRef<HTMLInputElement>(null)
  const fileInput = useRef<HTMLInputElement>(null)

  const [pickedCabinet, setPickedCabinet] = useState('')
  const [assigneeId, setAssigneeId] = useState('')
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [deadline, setDeadline] = useState('')
  // Один clientId на одну задачу: повтор после обрыва связи вернёт уже
  // созданную, а не заведёт вторую такую же.
  const [clientId, setClientId] = useState(() => uuidV4())

  const rooms = useRooms(open && !peer)
  const cabinets = (rooms.data ?? [])
    .map((room) => room.peer)
    .sort(byCabinetNumber)
  const target: CabinetRef | null =
    peer ?? cabinets.find((cabinet) => String(cabinet.id) === pickedCabinet) ?? null

  const members = useRoomMembers(target?.id ?? 0, open && target !== null)
  const candidates = (members.data?.peer.members ?? []).flatMap((member) =>
    member.userId === null
      ? []
      : [
          {
            value: String(member.userId),
            label: member.name,
            ...(member.position ? { hint: names.position(member.position) } : {}),
          },
        ],
  )

  const failed = uploads.items.filter((item) => item.status === 'failed')
  const canSubmit =
    target !== null &&
    assigneeId !== '' &&
    title.trim() !== '' &&
    !uploads.busy &&
    failed.length === 0 &&
    !send.isPending

  function close() {
    for (const item of uploads.items) uploads.remove(item.key)
    setPickedCabinet('')
    setAssigneeId('')
    setTitle('')
    setDescription('')
    setDeadline('')
    setClientId(uuidV4())
    send.reset()
    onOpenChange(false)
  }

  function pick(element: HTMLInputElement | null, as: 'media' | 'file') {
    const files = element?.files ? [...element.files] : []
    if (element) element.value = ''
    if (files.length > 0) uploads.add(files, as)
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault()
    if (!canSubmit || target === null) return
    const ready = uploads.ready
    const keys = ready.map((item) => item.key)
    const attachmentIds = ready.flatMap((item) =>
      item.attachment ? [item.attachment.id] : [],
    )
    uploads.hold(keys)
    send.mutate(
      {
        peer: target.id,
        payload: {
          clientId,
          assigneeId: Number(assigneeId),
          title: title.trim(),
          ...(description.trim() ? { description: description.trim() } : {}),
          ...(deadline ? { deadline: fromDateInputValue(deadline) } : {}),
          ...(attachmentIds.length > 0 ? { attachmentIds } : {}),
        },
      },
      {
        onError: () => uploads.release(keys),
        onSuccess: () => {
          uploads.take(keys)
          toast({
            title: t('chat.sendTask.sent', {
              label: cabinetLabel(t, target),
            }),
          })
          onSent?.(target)
          close()
        },
      },
    )
  }

  return (
    <Dialog open={open} onOpenChange={(next) => (next ? onOpenChange(true) : close())}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t('chat.sendTask.title')}</DialogTitle>
          <DialogDescription>
            {peer
              ? t('chat.sendTask.hintTo', {
                  label: cabinetLabel(t, peer),
                })
              : t('chat.sendTask.hint')}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={onSubmit} className="space-y-4">
          {peer ? null : (
            <div className="space-y-1.5">
              <Label htmlFor="send-task-cabinet">{t('chat.sendTask.cabinet')}</Label>
              <SearchableSelect
                id="send-task-cabinet"
                value={pickedCabinet}
                onChange={(value) => {
                  setPickedCabinet(value)
                  setAssigneeId('')
                }}
                loading={rooms.isLoading}
                placeholder={t('chat.sendTask.pickCabinet')}
                searchPlaceholder={t('chat.findCabinet')}
                emptyMessage={t('cabinets.nothingFound')}
                options={cabinets.map((cabinet) => ({
                  value: String(cabinet.id),
                  label: cabinetLabel(t, cabinet),
                }))}
              />
              {rooms.isError ? (
                <p className="text-xs text-destructive">{rooms.error.message}</p>
              ) : null}
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="send-task-assignee">{t('chat.sendTask.assignee')}</Label>
            <SearchableSelect
              id="send-task-assignee"
              value={assigneeId}
              onChange={setAssigneeId}
              disabled={target === null || (members.isSuccess && candidates.length === 0)}
              loading={members.isLoading}
              placeholder={
                target === null ? t('chat.sendTask.cabinetFirst') : t('chat.sendTask.pickAssignee')
              }
              searchPlaceholder={t('activity.summary.searchName')}
              emptyMessage={t('tasks.create.nobodyFound')}
              options={candidates}
            />
            {members.isError ? (
              <p className="text-xs text-destructive">{members.error.message}</p>
            ) : null}
            {members.isSuccess && candidates.length === 0 ? (
              <p className="text-xs text-muted-foreground">{t('chat.sendTask.nobodySeated')}</p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="send-task-title">{t('chat.sendTask.taskTitle')}</Label>
            <Input
              id="send-task-title"
              value={title}
              maxLength={MAX_TITLE}
              onChange={(event) => setTitle(event.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="send-task-description">{t('chat.sendTask.description')}</Label>
            <Textarea
              id="send-task-description"
              value={description}
              maxLength={MAX_DESCRIPTION}
              rows={3}
              onChange={(event) => setDescription(event.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="send-task-deadline">{t('chat.sendTask.deadline')}</Label>
            <DatePicker
              id="send-task-deadline"
              className="w-full"
              allowEmpty
              value={deadline}
              onChange={setDeadline}
            />
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => mediaInput.current?.click()}
              >
                <ImageIcon />
                {t('chat.composer.photoOrVideo')}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => fileInput.current?.click()}
              >
                <FileText />
                {t('chat.composer.file')}
              </Button>
            </div>
            <input
              ref={mediaInput}
              type="file"
              accept="image/*,video/*,.heic,.heif"
              multiple
              hidden
              aria-label={t('chat.composer.photoOrVideo')}
              onChange={(event) => pick(event.currentTarget, 'media')}
            />
            <input
              ref={fileInput}
              type="file"
              multiple
              hidden
              aria-label={t('chat.composer.file')}
              onChange={(event) => pick(event.currentTarget, 'file')}
            />
            {uploads.items.length > 0 ? (
              <ul
                aria-label={t('chat.composer.attachments')}
                className="flex gap-2 overflow-x-auto pb-1"
              >
                {uploads.items.map((item) => (
                  <PendingChip
                    key={item.key}
                    item={item}
                    onRemove={() => uploads.remove(item.key)}
                  />
                ))}
              </ul>
            ) : null}
            {failed.map((item) => (
              <p key={item.key} role="alert" className="text-xs text-destructive">
                {item.name}: {item.error ?? t('chat.composer.uploadNetwork')}
              </p>
            ))}
          </div>

          {send.isError ? (
            <p className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
              <TriangleAlert aria-hidden className="size-4 shrink-0" />
              {send.error.message}
            </p>
          ) : null}

          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={close}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" disabled={!canSubmit} aria-busy={send.isPending}>
              {send.isPending ? t('chat.sendTask.sending') : t('chat.sendTask.submit')}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
