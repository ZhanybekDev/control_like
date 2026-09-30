import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router-dom'
import { ClipboardList } from 'lucide-react'
import { requestFailureText } from '@/shared/api'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/shared/ui'
import {
  TaskCard,
  unacceptedCount,
  useTasks,
  type TaskBox,
} from '@/entities/task'
import { Notice, Screen } from './screen'

/**
 * Свои задания: мне выданные и мной выданные. Ставить новые — на сайте, здесь
 * их смотрят, двигают по статусам и обсуждают. Вкладка — в адресе экрана,
 * чтобы «назад» из задания возвращал на ту же.
 */
export function MiniAppTasks() {
  const { t } = useTranslation()
  const [params, setParams] = useSearchParams()
  const box: TaskBox = params.get('box') === 'outbox' ? 'outbox' : 'inbox'

  return (
    <Screen title={t('nav.tasks')}>
      <Tabs
        value={box}
        onValueChange={(value) => setParams({ box: value }, { replace: true })}
      >
        <TabsList className="w-full">
          <TabsTrigger value="inbox" className="flex-1">
            <BoxLabel box="inbox" label={t('tasks.inbox')} />
          </TabsTrigger>
          <TabsTrigger value="outbox" className="flex-1">
            <BoxLabel box="outbox" label={t('tasks.outbox')} />
          </TabsTrigger>
        </TabsList>
        <TabsContent value="inbox" className="mt-4">
          <TaskList box="inbox" />
        </TabsContent>
        <TabsContent value="outbox" className="mt-4">
          <TaskList box="outbox" />
        </TabsContent>
      </Tabs>
    </Screen>
  )
}

function BoxLabel({ box, label }: { box: TaskBox; label: string }) {
  const count = unacceptedCount(useTasks(box).data ?? [])
  return (
    <>
      {label}
      {count > 0 ? (
        <span className="rounded-full bg-primary/10 px-1.5 text-xs font-semibold text-primary tabular-nums">
          {count}
        </span>
      ) : null}
    </>
  )
}

function TaskList({ box }: { box: TaskBox }) {
  const { t } = useTranslation()
  const query = useTasks(box)

  if (query.isPending) {
    return <Notice icon="spinner">{t('common.loadingShort')}</Notice>
  }
  if (query.isError) {
    return (
      <Notice
        icon="alert"
        action={{ label: t('common.retry'), onClick: () => void query.refetch() }}
      >
        {requestFailureText(query.error, t)}
      </Notice>
    )
  }
  if (query.data.length === 0) {
    return (
      <div className="flex flex-col items-center gap-2 py-12 text-center text-muted-foreground">
        <ClipboardList className="size-8" aria-hidden />
        <p>{box === 'inbox' ? t('tasks.emptyInbox') : t('tasks.emptyOutbox')}</p>
      </div>
    )
  }
  return (
    <div className="flex flex-col gap-2">
      {query.data.map((task) => (
        <TaskCard key={task.id} task={task} box={box} />
      ))}
    </div>
  )
}
