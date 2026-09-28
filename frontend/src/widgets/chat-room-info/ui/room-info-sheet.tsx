import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { FileText, ImageIcon, Loader2 } from 'lucide-react'
import { APP_TIME_ZONE, cn } from '@/shared/lib'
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
import {
  FileCard,
  MediaTile,
  MediaViewer,
  PersonAvatar,
  usePresenceStore,
  useRoomMedia,
  useRoomMembers,
  type CabinetRef,
  type MediaSection,
  type MemberView,
} from '@/entities/chat'

/**
 * Сведения о треде: кто сидит в обоих кабинетах (и кто сейчас в сети) и всё,
 * что в треде пересылали, — фото и видео, файлы.
 */
export function RoomInfoSheet({
  peer,
  open,
  onOpenChange,
}: {
  peer: number
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { t } = useTranslation()
  // Тот же запрос, что у шапки треда: «кто в сети» он же и засевает.
  const members = useRoomMembers(peer, open)

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="flex w-full flex-col gap-0 p-0 sm:max-w-md">
        <SheetHeader className="border-b border-border px-4 py-3">
          <SheetTitle>{t('chat.info.title')}</SheetTitle>
          <SheetDescription>{t('chat.info.hint')}</SheetDescription>
        </SheetHeader>
        {open ? (
          <Tabs defaultValue="members" className="flex min-h-0 flex-1 flex-col gap-3 px-4 pt-3">
            <TabsList className="self-start">
              <TabsTrigger value="members">{t('chat.info.members')}</TabsTrigger>
              <TabsTrigger value="media">{t('chat.info.media')}</TabsTrigger>
              <TabsTrigger value="files">{t('chat.info.files')}</TabsTrigger>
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

function Loading() {
  return (
    <div className="flex justify-center py-6">
      <Loader2 aria-hidden className="size-5 animate-spin text-muted-foreground" />
    </div>
  )
}

function CabinetMembers({ cabinet, members }: { cabinet: CabinetRef; members: MemberView[] }) {
  const { t } = useTranslation()
  const online = usePresenceStore((state) => state.online)
  return (
    <section>
      <h3 className="mb-1 text-xs font-medium text-muted-foreground">
        {t('cabinets.label', { number: cabinet.number, name: cabinet.name })} ·{' '}
        {t('cabinets.members', { count: members.length })}
      </h3>
      {members.length === 0 ? (
        <p className="py-2 text-sm text-muted-foreground">{t('chat.info.nobodySeated')}</p>
      ) : (
        <ul className="divide-y divide-border">
          {members.map((member) => {
            const isOnline = member.userId !== null && online[member.userId] === true
            return (
              <li key={member.accountId} className="flex items-center gap-3 py-2">
                <span className="relative shrink-0">
                  <PersonAvatar person={member} className="size-9 text-xs" />
                  {isOnline ? (
                    <span
                      aria-label={t('chat.online')}
                      className="absolute -right-0.5 -bottom-0.5 size-3 rounded-full border-2 border-background bg-emerald-500"
                    />
                  ) : null}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{member.name}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {member.userId === null
                      ? t('chat.info.noLogin')
                      : member.position || (isOnline ? t('chat.online') : '')}
                  </span>
                </span>
              </li>
            )
          })}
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
    const Empty = EMPTY[section].icon
    return (
      <div className="flex flex-col items-center gap-2 py-10 text-muted-foreground">
        <Empty aria-hidden className="size-7" strokeWidth={1.5} />
        <p className="text-sm">{t(EMPTY[section].key)}</p>
      </div>
    )
  }

  const more = query.hasNextPage ? (
    <div className="flex justify-center pt-3">
      <Button
        variant="outline"
        size="sm"
        onClick={() => void query.fetchNextPage()}
        disabled={query.isFetchingNextPage}
      >
        {t('chat.info.loadMore')}
      </Button>
    </div>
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
