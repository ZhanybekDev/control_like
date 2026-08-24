import { PageContainer } from '@/shared/ui'
import { BirthdayCarousel } from '@/widgets/birthday-carousel'

/**
 * Главная. Карточка «Обо мне» отсюда уехала на `/profile`, а на её место встала
 * лента дней рождения коллег по своему ПССИ.
 */
export function HomePage() {
  return (
    <PageContainer title="Главная">
      <BirthdayCarousel />
    </PageContainer>
  )
}
