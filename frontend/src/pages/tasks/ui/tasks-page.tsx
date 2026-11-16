import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ClipboardList, Loader2, TriangleAlert } from 'lucide-react'
import {
  PageContainer,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@/shared/ui'
import { cn } from '@/shared/lib'
import {
  TASK_STATUSES,
  TaskCard,
  unacceptedCount,
  useTasks,
  type TaskBox,
  type TaskStatus,
} from '@/entities/task'
import { CreateTaskDialog } from '@/features/create-task'
import { SendTaskButton } from '@/features/send-task-to-cabinet'

const ALL = 'Все'
type Filter = typeof ALL | TaskStatus

function TaskList({
  box,
  filter,
  onFilter,
}: {
  box: TaskBox
  filter: Filter
  onFilter: (value: Filter) => void
}) {
  const { t } = useTranslation()
  const query = useTasks(box)

  if (query.isLoading) {
    return (
      <div className="flex items-center gap-2 py-8 text-muted-foreground">
        <Loader2 className="size-4 animate-spin" /> {t('common.loadingShort')}
      </div>
    )
  }

  if (query.isError) {
    return (
      <div className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
        <TriangleAlert className="size-4 shrink-0" />
        {query.error.message}
      </div>
    )
  }

  const tasks = query.data ?? []
  const visible = filter === ALL ? tasks : tasks.filter((t) => t.status === filter)

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-1.5">
        {([ALL, ...TASK_STATUSES] as Filter[]).map((value) => (
          <button
            key={value}
            type="button"
            onClick={() => onFilter(value)}
            className={cn(
              'rounded-md border px-2.5 py-1 text-xs font-medium transition-colors',
              filter === value
                ? 'border-transparent bg-primary text-primary-foreground'
                : 'border-border/70 text-muted-foreground hover:bg-muted',
            )}
          >
            {value === ALL
              ? t('tasks.filterAll')
              : t(`tasks.status.${value}`, { defaultValue: value })}
          </button>
        ))}
      </div>

      {tasks.length === 0 ? (
        <div className="flex flex-col items-center gap-2 py-16 text-center text-muted-foreground">
          <ClipboardList className="size-8" />
          <p>
            {box === 'inbox'
              ? t('tasks.emptyInbox')
              : t('tasks.emptyOutbox')}
          </p>
        </div>
      ) : visible.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted-foreground">
          {t('tasks.noneWithStatus', {
            status:
              filter === ALL
                ? t('tasks.filterAll')
                : t(`tasks.status.${filter}`, { defaultValue: filter }),
          })}
        </p>
      ) : (
        <div className="flex flex-col gap-2">
          {visible.map((task) => (
            <TaskCard key={task.id} task={task} box={box} />
          ))}
        </div>
      )}
    </div>
  )
}

function TabLabel({ label, box }: { label: string; box: TaskBox }) {
  const query = useTasks(box)
  const count = unacceptedCount(query.data ?? [])

  return (
    <>
      {label}
      {count > 0 ? (
        <span className="rounded-full bg-primary/10 px-1.5 text-xs font-semibold text-primary">
          {count}
        </span>
      ) : null}
    </>
  )
}

export function TasksPage() {
  const { t } = useTranslation()
  // Held here because Radix unmounts the inactive tab, which would reset a
  // filter chosen inside it on every tab switch.
  const [filter, setFilter] = useState<Filter>(ALL)

  return (
    <PageContainer
      title={t('nav.tasks')}
      description={t('tasks.subtitle')}
    >
      <div className="flex flex-col gap-6">
        <div className="flex flex-wrap gap-2">
          <CreateTaskDialog mode="given" />
          <CreateTaskDialog mode="received" />
          <SendTaskButton />
        </div>

        <Tabs defaultValue="inbox">
          <TabsList>
            <TabsTrigger value="inbox">
              <TabLabel label={t('tasks.inbox')} box="inbox" />
            </TabsTrigger>
            <TabsTrigger value="outbox">
              <TabLabel label={t('tasks.outbox')} box="outbox" />
            </TabsTrigger>
          </TabsList>

          <TabsContent value="inbox">
            <TaskList box="inbox" filter={filter} onFilter={setFilter} />
          </TabsContent>
          <TabsContent value="outbox">
            <TaskList box="outbox" filter={filter} onFilter={setFilter} />
          </TabsContent>
        </Tabs>
      </div>
    </PageContainer>
  )
}
