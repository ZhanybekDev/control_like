import { useTranslation } from 'react-i18next'
import { PageContainer } from '@/shared/ui'
import { useMyKpdToday } from '@/entities/kpd'
import { BirthdayCarousel } from '@/widgets/birthday-carousel'
import { KpdCard } from '@/widgets/kpd-card'
import { VideoReportCard } from '@/widgets/video-report-card'

/**
 * Главная. Карточка «Обо мне» отсюда уехала на `/profile`, а на её место встала
 * лента дней рождения коллег по своему ПССИ.
 *
 * КПД сдают по-разному: судисполнитель — видеоотчётами о выездах, остальные —
 * текстом. Способ решает сервер (`mode`), а карточки собирает страница, а не
 * одна другую. Пока ответа нет, стоит `KpdCard`: она сама рисует загрузку и
 * отказ того же запроса и в загрузке формы не показывает — у судисполнителя
 * не мелькнёт поле для текста.
 */
export function HomePage() {
  const { t } = useTranslation()
  const today = useMyKpdToday()

  return (
    <PageContainer title={t('nav.home')}>
      {today.data?.mode === 'video' ? <VideoReportCard /> : <KpdCard />}
      <BirthdayCarousel />
    </PageContainer>
  )
}
