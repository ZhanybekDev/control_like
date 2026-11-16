import { useMemo, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { ClipboardList, FileText, ImageIcon, Loader2 } from 'lucide-react'
import { APP_TIME_ZONE, cn, nameColor } from '@/shared/lib'
import { useIntlLocale } from '@/shared/i18n'
import {
  Button,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@/shared/ui'
import { cabinetLabel } from '@/entities/cabinet'
import {
  FileCard,
  MediaTile,
  MediaViewer,
  PersonAvatar,
  useRoomMedia,
  useRoomMembers,
  useRoomTasks,
  whenLabel,
  type CabinetRef,
  type MediaSection,
  type MemberView,
  type TaskCardView,
} from '@/entities/chat'
import { useNameLabels } from '@/entities/config-option'

/**
 * Сведения о треде: кто сидит в обоих кабинетах (и кто сейчас в сети), задачи
 * треда и всё, что в нём пересылали, — фото и видео, файлы.
 */
export function RoomInfoSheet({
  peer,
  open,
  onOpenChange,
  renderTask,
}: {
  peer: number
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Живая карточка задачи с кнопками статусов — её рисует тред, у него она своя. */
  renderTask: (card: TaskCardView) => ReactNode
}) {
  const { t } = useTranslation()
  const members = useRoomMembers(peer, open)

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      {/* Ширину шторки задают правила стороны (`data-[side=right]:…`) — их и перекрываем. */}
      <SheetContent className="flex flex-col gap-0 p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-md">
        <SheetHeader className="border-b border-border px-4 py-3">
          <SheetTitle>{t('chat.info.title')}</SheetTitle>
          <SheetDescription>{t('chat.info.hint')}</SheetDescription>
        </SheetHeader>
        {open ? (
          <Tabs defaultValue="members" className="flex min-h-0 flex-1 flex-col gap-3 px-4 pt-3">
            {/* Длинные названия (по-кыргызски) на телефоне листаются, а не ломают строку. */}
            <TabsList className="w-full shrink-0 overflow-x-auto">
              <TabsTrigger value="members" className="flex-1 justify-center px-2">
                {t('chat.info.members')}
              </TabsTrigger>
              <TabsTrigger value="tasks" className="flex-1 justify-center px-2">
                {t('chat.info.tasks')}
              </TabsTrigger>
              <TabsTrigger value="media" className="flex-1 justify-center px-2">
                {t('chat.info.media')}
              </TabsTrigger>
              <TabsTrigger value="files" className="flex-1 justify-center px-2">
                {t('chat.info.files')}
              </TabsTrigger>
            </TabsList>
            <TabsContent value="members" className="min-h-0 flex-1 overflow-y-auto pb-4">
              {members.isLoading ? (
                <Loading />
              ) : members.isError ? (
                <p className="text-sm text-destructive">{members.error.message}</p>
              ) : members.data ? (
                <div className="space-y-5">
                  <CabinetMembers cabinet={members.data.peer.cabinet} members={members.data.peer.members} />
                  <CabinetMembers cabinet={members.data.me.cabinet} members={members.data.me.members} />
                </div>
              ) : null}
            </TabsContent>
            <TabsContent value="tasks" className="min-h-0 flex-1 overflow-y-auto pb-4">
              <RoomTaskList peer={peer} renderTask={renderTask} />
            </TabsContent>
            {(['media', 'files'] as const).map((section) => (
              <TabsContent key={section} value={section} className="min-h-0 flex-1 overflow-y-auto pb-4">
                <MediaSectionList peer={peer} section={section} />
              </TabsContent>
            ))}
          </Tabs>
        ) : null}
      </SheetContent>
    </Sheet>
  )
}

function Empty({ icon: Icon, text }: { icon: typeof ImageIcon; text: string }) {
  return (
    <div className="flex flex-col items-center gap-2 py-10 text-muted-foreground">
      <Icon aria-hidden className="size-7" strokeWidth={1.5} />
      <p className="text-sm">{text}</p>
    </div>
  )
}

function LoadMore({ onClick, busy }: { onClick: () => void; busy: boolean }) {
  const { t } = useTranslation()
  return (
    <div className="flex justify-center pt-3">
      <Button variant="outline" size="sm" onClick={onClick} disabled={busy}>
        {t('chat.info.loadMore')}
      </Button>
    </div>
  )
}

/** Задачи треда: кто и когда отправил карточку, сама карточка — живая. */
function RoomTaskList({
  peer,
  renderTask,
}: {
  peer: number
  renderTask: (card: TaskCardView) => ReactNode
}) {
  const { t } = useTranslation()
  const locale = useIntlLocale()
  const query = useRoomTasks(peer, true)
  const items = useMemo(() => query.data?.pages.flatMap((page) => page.items) ?? [], [query.data])

  if (query.isLoading) return <Loading />
  if (query.isError) return <p className="text-sm text-destructive">{query.error.message}</p>
  if (items.length === 0) return <Empty icon={ClipboardList} text={t('chat.info.noTasks')} />

  return (
    <>
      <ul className="space-y-4">
        {items.map((item) => (
          <li key={item.task.id} className="space-y-1.5">
            <p className="text-xs text-muted-foreground">
              {t('chat.info.taskSentBy', {
                name: item.author?.name ?? t('chat.formerEmployee'),
                when: whenLabel(item.createdAt, t, locale),
              })}
            </p>
            {renderTask(item.task)}
          </li>
        ))}
      </ul>
      {query.hasNextPage ? (
        <LoadMore onClick={() => void query.fetchNextPage()} busy={query.isFetchingNextPage} />
      ) : null}
    </>
  )
}

function Loading() {
  return (
    <div className="flex justify-center py-6">
      <Loader2 aria-hidden className="size-5 animate-spin text-muted-foreground" />
    </div>
  )
}

function CabinetMembers({ cabinet, members }: { cabinet: CabinetRef; members: MemberView[] }) {
  const { t } = useTranslation()
  const names = useNameLabels()
  return (
    <section>
      <h3 className="mb-1 text-xs font-medium text-muted-foreground">
        <span className={nameColor(cabinet.id).text}>
          {cabinetLabel(t, cabinet)}
        </span>{' '}
        · {t('cabinets.members', { count: members.length })}
      </h3>
      {members.length === 0 ? (
        <p className="py-2 text-sm text-muted-foreground">{t('chat.info.nobodySeated')}</p>
      ) : (
        <ul className="divide-y divide-border">
          {members.map((member) => (
            <li key={member.accountId} className="flex items-center gap-3 py-2">
              <PersonAvatar person={member} className="size-9 shrink-0 text-xs" />
              <span className="min-w-0 flex-1">
                <span
                  className={cn(
                    'block truncate text-sm font-medium',
                    member.userId === null ? undefined : nameColor(member.userId).text,
                  )}
                >
                  {member.name}
                </span>
                <span className="block truncate text-xs text-muted-foreground">
                  {member.userId === null ? t('chat.info.noLogin') : member.position && names.position(member.position)}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

const EMPTY: Record<MediaSection, { icon: typeof ImageIcon; key: string }> = {
  media: { icon: ImageIcon, key: 'chat.info.noMedia' },
  files: { icon: FileText, key: 'chat.info.noFiles' },
}

function MediaSectionList({ peer, section }: { peer: number; section: MediaSection }) {
  const { t } = useTranslation()
  const locale = useIntlLocale()
  const query = useRoomMedia(peer, section)
  const items = useMemo(() => query.data?.pages.flatMap((page) => page.items) ?? [], [query.data])
  const [viewing, setViewing] = useState<number | null>(null)

  if (query.isLoading) return <Loading />
  if (query.isError) return <p className="text-sm text-destructive">{query.error.message}</p>
  if (items.length === 0) {
    return <Empty icon={EMPTY[section].icon} text={t(EMPTY[section].key)} />
  }

  const more = query.hasNextPage ? (
    <LoadMore onClick={() => void query.fetchNextPage()} busy={query.isFetchingNextPage} />
  ) : null

  if (section === 'media') {
    return (
      <>
        <ul className="grid grid-cols-3 gap-1">
          {items.map((item, index) => (
            <li key={item.attachment.id} className="aspect-square">
              <MediaTile attachment={item.attachment} onOpen={() => setViewing(index)} fill className="rounded-md" />
            </li>
          ))}
        </ul>
        {more}
        <MediaViewer
          items={items.map((item) => item.attachment)}
          index={viewing}
          onIndexChange={setViewing}
          onClose={() => setViewing(null)}
        />
      </>
    )
  }

  return (
    <>
      <ul className="divide-y divide-border">
        {items.map((item) => (
          <li key={item.attachment.id} className={cn('flex flex-col gap-1 py-2.5')}>
            <span className="text-xs text-muted-foreground">
              {item.author?.name ?? t('chat.formerEmployee')} ·{' '}
              {new Date(item.createdAt).toLocaleString(locale, {
                day: 'numeric',
                month: 'short',
                hour: '2-digit',
                minute: '2-digit',
                timeZone: APP_TIME_ZONE,
              })}
            </span>
            <FileCard attachment={item.attachment} mine={false} />
          </li>
        ))}
      </ul>
      {more}
    </>
  )
}
