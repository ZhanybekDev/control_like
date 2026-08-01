import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { Loader2, TriangleAlert } from 'lucide-react'
import { PageContainer } from '@/shared/ui'
import { APP_TIME_ZONE } from '@/shared/lib'
import { FundStatus } from '@/widgets/fund-status'
import { useAccounts, useMyAccount } from '@/entities/account'
import { useFundContributions, useFundSettings } from '@/entities/fund'

const MONTHS_PREPOSITIONAL = [
  'январе',
  'феврале',
  'марте',
  'апреле',
  'мае',
  'июне',
  'июле',
  'августе',
  'сентябре',
  'октябре',
  'ноябре',
  'декабре',
] as const

// Период — 'YYYY-MM' в зоне приложения, как на бэкенде: считать через UTC
// нельзя, иначе первые часы месяца попадут в предыдущий период.
function currentPeriod(now: Date): string {
  const [year, month] = new Intl.DateTimeFormat('en-CA', {
    timeZone: APP_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
  })
    .format(now)
    .split('-')
  return `${year}-${month}`
}

function periodLabel(period: string): string {
  const [year, month] = period.split('-').map(Number)
  return `${MONTHS_PREPOSITIONAL[month - 1]} ${year}`
}

export function FundPage() {
  const period = useMemo(() => currentPeriod(new Date()), [])

  const accountsQuery = useAccounts()
  const myAccountQuery = useMyAccount()
  const settingsQuery = useFundSettings()
  const contributionsQuery = useFundContributions(period)

  const pssiName = myAccountQuery.data?.pssiName ?? null

  const members = useMemo(
    () =>
      (accountsQuery.data ?? []).filter(
        (account) => account.isActive && account.pssiName === pssiName,
      ),
    [accountsQuery.data, pssiName],
  )

  const amount = useMemo(() => {
    const own = (settingsQuery.data ?? []).find(
      (setting) => setting.pssiName === pssiName,
    )
    return own?.amount ?? null
  }, [settingsQuery.data, pssiName])

  const pending =
    accountsQuery.isPending ||
    myAccountQuery.isPending ||
    settingsQuery.isPending ||
    contributionsQuery.isPending

  // Профиль проверяется раньше остальных запросов и отдельно от них: для логина
  // без привязанного аккаунта сервер отвечает 403 и на список взносов, и на
  // настройки (см. callerPssiName), поэтому общая проверка «что-то упало»
  // перехватила бы этот случай и выдала невнятную ошибку вместо объяснения.
  const profileFailed = myAccountQuery.isError
  const dataFailed =
    accountsQuery.isError ||
    settingsQuery.isError ||
    contributionsQuery.isError

  if (pending) {
    return (
      <PageContainer title="Сбор">
        <div className="flex items-center gap-2 py-8 text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> Загрузка…
        </div>
      </PageContainer>
    )
  }

  if (profileFailed) {
    return (
      <PageContainer title="Сбор">
        <div className="flex items-center gap-2 py-8 text-destructive">
          <TriangleAlert className="size-4 shrink-0" />
          Не удалось загрузить ваш профиль.
        </div>
      </PageContainer>
    )
  }

  // Логин без привязанного профиля не относится ни к одному ПССИ — показывать
  // ему чужой сбор неправильно, а угадывать подразделение нечем. Проверка
  // стоит ДО dataFailed: остальные запросы для такого логина закономерно
  // отвечают 403, и это не сбой, а следствие отсутствия подразделения.
  if (pssiName === null) {
    return (
      <PageContainer title="Сбор">
        <p className="py-8 text-muted-foreground">
          Ваш логин не привязан к профилю сотрудника, поэтому ПССИ неизвестно.{' '}
          <Link to="/" className="font-medium text-primary hover:underline">
            Откройте профиль
          </Link>
          , чтобы проверить данные.
        </p>
      </PageContainer>
    )
  }

  if (dataFailed) {
    return (
      <PageContainer title="Сбор">
        <div className="flex items-center gap-2 py-8 text-destructive">
          <TriangleAlert className="size-4 shrink-0" />
          Не удалось загрузить данные сбора.
        </div>
      </PageContainer>
    )
  }

  if (amount === null) {
    return (
      <PageContainer
        title="Сбор"
        description={`Подразделение «${pssiName}».`}
      >
        <p className="py-8 text-muted-foreground">
          Сбор для вашего подразделения ещё не настроен — администратор задаёт
          сумму и QR в разделе «Конфигурация».
        </p>
      </PageContainer>
    )
  }

  return (
    <PageContainer
      title="Сбор"
      description={`${amount} сом с человека в ${periodLabel(period)} · ПССИ «${pssiName}».`}
    >
      <FundStatus
        members={members}
        contributions={contributionsQuery.data}
        amount={amount}
      />
    </PageContainer>
  )
}
