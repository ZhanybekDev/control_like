import {
  useEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type FormEvent,
  type KeyboardEvent,
} from 'react'
import { useTranslation } from 'react-i18next'
import {
  ClipboardList,
  FileText,
  ImageIcon,
  Paperclip,
  Pencil,
  Reply,
  SendHorizontal,
  TriangleAlert,
  X,
} from 'lucide-react'
import { ClientEvent, realtimeSocket } from '@/shared/api'
import { uuidV4 } from '@/shared/lib'
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupTextarea,
} from '@/shared/ui'
import {
  PendingChip,
  useEditMessage,
  useSendMessage,
  type PendingUpload,
  type PendingUploads,
  type SendPayload,
  type UploadAs,
} from '@/entities/chat'

export type ComposerContext =
  | { mode: 'reply'; messageId: number; title: string; preview: string }
  | {
      mode: 'edit'
      messageId: number
      title: string
      preview: string
      body: string
      /** Подпись к файлам можно стереть; текст сообщения — нет. */
      bodyOptional: boolean
    }

// Сервер показывает «печатает» 5 секунд; сигнал раз в 3 держит строку ровно.
const TYPING_THROTTLE_MS = 3000
// Столько же вложений принимает сервер в одном сообщении.
const MAX_ATTACHMENTS_PER_MESSAGE = 10
const MAX_TEXTAREA_ROWS = 6

function chunk<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = []
  for (let i = 0; i < items.length; i += size) chunks.push(items.slice(i, i + size))
  return chunks
}

/**
 * Готовые вложения раскладываются по сообщениям так, как их принимает
 * сервер: фото и видео — альбомами до 10, файлы — пачками до 10. Подпись
 * уходит с первым сообщением.
 */
export function planMessages(
  body: string,
  ready: PendingUpload[],
  replyToId: number | undefined,
): Omit<SendPayload, 'clientId'>[] {
  const media = ready.filter((item) => item.shape !== 'file')
  const files = ready.filter((item) => item.shape === 'file')
  const groups = [
    ...chunk(media, MAX_ATTACHMENTS_PER_MESSAGE),
    ...chunk(files, MAX_ATTACHMENTS_PER_MESSAGE),
  ]
  if (groups.length === 0) {
    return [{ body, ...(replyToId ? { replyToId } : {}) }]
  }
  return groups.map((group, index) => ({
    ...(index === 0 && body ? { body } : {}),
    ...(index === 0 && replyToId ? { replyToId } : {}),
    attachmentIds: group.map((item) => item.attachment?.id as string),
  }))
}

export function MessageComposer({
  peer,
  roomId,
  uploads,
  context,
  onCancelContext,
  onSent,
  onCreateTask,
  observedRoomId,
}: {
  peer: number
  roomId: number
  uploads: PendingUploads
  context: ComposerContext | null
  onCancelContext: () => void
  /** После отправки — прокрутить тред вниз. */
  onSent: () => void
  /** Кнопка «Задача» — открыть отправку задачи в этот кабинет. */
  onCreateTask?: () => void
  observedRoomId?: number
}) {
  const { t } = useTranslation()
  const send = useSendMessage(peer, observedRoomId)
  const edit = useEditMessage(peer, observedRoomId)
  const input = useRef<HTMLTextAreaElement>(null)
  const mediaInput = useRef<HTMLInputElement>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const lastTyping = useRef(0)

  const [draft, setDraft] = useState('')
  const [stashedDraft, setStashedDraft] = useState('')
  const [appliedContext, setAppliedContext] = useState('')
  const [sendError, setSendError] = useState<string | null>(null)

  const editing = context?.mode === 'edit'
  const replyToId = context?.mode === 'reply' ? context.messageId : undefined

  // Смена контекста — во время рендера, а не эффектом: иначе один кадр
  // показывал бы поле правки со старым черновиком.
  const contextKey = context ? `${context.mode}:${context.messageId}` : ''
  if (contextKey !== appliedContext) {
    const wasEditing = appliedContext.startsWith('edit:')
    setAppliedContext(contextKey)
    if (context?.mode === 'edit') {
      if (!wasEditing) setStashedDraft(draft)
      setDraft(context.body)
    } else if (wasEditing) {
      setDraft(stashedDraft)
      setStashedDraft('')
    }
  }

  useEffect(() => {
    if (contextKey) input.current?.focus()
  }, [contextKey])

  const pending = send.isPending || edit.isPending
  const hasUploads = uploads.items.length > 0
  const canSend = editing
    ? !pending && (context.bodyOptional || draft.trim() !== '') && draft.trim() !== context.body
    : !pending && !uploads.busy && (draft.trim() !== '' || uploads.ready.length > 0)

  function notifyTyping(value: string) {
    if (observedRoomId !== undefined) return
    if (value.trim() === '') return
    const now = Date.now()
    if (now - lastTyping.current < TYPING_THROTTLE_MS) return
    lastTyping.current = now
    realtimeSocket().emit(ClientEvent.Typing, { roomId })
  }

  async function submit() {
    if (!canSend) return
    setSendError(null)
    if (context?.mode === 'edit') {
      edit.mutate(
        { id: context.messageId, body: draft.trim() },
        {
          onSuccess: onCancelContext,
          onError: (error) => setSendError(error.message),
        },
      )
      return
    }
    const ready = uploads.ready
    const keys = ready.map((item) => item.key)
    uploads.hold(keys)
    try {
      for (const payload of planMessages(draft.trim(), ready, replyToId)) {
        await send.mutateAsync({ ...payload, clientId: uuidV4() })
      }
      uploads.take(keys)
      setDraft('')
      lastTyping.current = 0
      onCancelContext()
      onSent()
    } catch (error) {
      uploads.release(keys)
      setSendError(error instanceof Error ? error.message : String(error))
    }
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault()
    void submit()
  }

  // Enter — отправить, Shift+Enter — новая строка; Esc — выйти из ответа/правки.
  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Escape' && context) {
      event.preventDefault()
      onCancelContext()
      return
    }
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault()
      void submit()
    }
  }

  function onPaste(event: ClipboardEvent<HTMLTextAreaElement>) {
    const files = [...event.clipboardData.files]
    if (files.length > 0) {
      event.preventDefault()
      uploads.add(files)
    }
  }

  function pick(element: HTMLInputElement | null, as: UploadAs) {
    const files = element?.files ? [...element.files] : []
    if (element) element.value = ''
    if (files.length > 0) uploads.add(files, as)
  }

  const failed = uploads.items.filter((item) => item.status === 'failed')
  const error = sendError
  const rows = Math.min(MAX_TEXTAREA_ROWS, Math.max(1, draft.split('\n').length))

  return (
    <div className="shrink-0 border-t border-border/70 bg-background px-3 pt-2 pb-3">
      {context ? (
        <div className="mb-2 flex items-center gap-3 rounded-lg border-l-2 border-primary bg-muted/60 py-1.5 pr-1 pl-3">
          {editing ? (
            <Pencil aria-hidden className="size-4 shrink-0 text-primary" />
          ) : (
            <Reply aria-hidden className="size-4 shrink-0 text-primary" />
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-medium text-primary">{context.title}</p>
            <p className="truncate text-xs text-muted-foreground">{context.preview}</p>
          </div>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={editing ? t('chat.composer.cancelEdit') : t('chat.composer.cancelReply')}
            onClick={onCancelContext}
          >
            <X />
          </Button>
        </div>
      ) : null}

      {hasUploads && !editing ? (
        <ul
          aria-label={t('chat.composer.attachments')}
          className="mb-2 flex gap-2 overflow-x-auto pb-1"
        >
          {uploads.items.map((item) => (
            <PendingChip key={item.key} item={item} onRemove={() => uploads.remove(item.key)} />
          ))}
        </ul>
      ) : null}

      {failed.map((item) => (
        <p key={item.key} role="alert" className="mb-2 text-xs text-destructive">
          {item.name}: {item.error ?? t('chat.composer.uploadNetwork')}
        </p>
      ))}
      {error ? (
        <p role="alert" className="mb-2 flex items-center gap-1.5 text-xs text-destructive">
          <TriangleAlert aria-hidden className="size-3.5 shrink-0" />
          {error}
        </p>
      ) : null}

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
      <form onSubmit={onSubmit}>
        <InputGroup className="items-end bg-background">
          {editing ? null : (
            <InputGroupAddon align="inline-start">
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <InputGroupButton size="icon-sm" aria-label={t('chat.composer.attach')}>
                    <Paperclip />
                  </InputGroupButton>
                </DropdownMenuTrigger>
                <DropdownMenuContent side="top" align="start" className="w-52">
                  <DropdownMenuItem onSelect={() => mediaInput.current?.click()}>
                    <ImageIcon />
                    {t('chat.composer.photoOrVideo')}
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => fileInput.current?.click()}>
                    <FileText />
                    {t('chat.composer.file')}
                  </DropdownMenuItem>
                  {onCreateTask ? (
                    <DropdownMenuItem onSelect={onCreateTask}>
                      <ClipboardList />
                      {t('chat.composer.task')}
                    </DropdownMenuItem>
                  ) : null}
                </DropdownMenuContent>
              </DropdownMenu>
            </InputGroupAddon>
          )}

          <InputGroupTextarea
            ref={input}
            aria-label={t('chat.composer.message')}
            value={draft}
            rows={rows}
            onChange={(event) => {
              setDraft(event.target.value)
              notifyTyping(event.target.value)
            }}
            onPaste={editing ? undefined : onPaste}
            onKeyDown={onKeyDown}
            placeholder={
              editing
                ? t('chat.composer.editPlaceholder')
                : hasUploads
                  ? t('chat.composer.captionPlaceholder')
                  : t('chat.composer.placeholder')
            }
            className="field-sizing-content max-h-40 min-h-9"
          />

          <InputGroupAddon align="inline-end">
            <InputGroupButton
              type="submit"
              variant="default"
              size="icon-sm"
              disabled={!canSend}
              aria-busy={pending || uploads.busy}
              aria-label={editing ? t('common.save') : t('chat.composer.send')}
            >
              <SendHorizontal />
            </InputGroupButton>
          </InputGroupAddon>
        </InputGroup>
      </form>
    </div>
  )
}
