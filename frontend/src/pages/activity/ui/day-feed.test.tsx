import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { DayEntry, DayPerson, DayReport } from '../api/activity-api'
import { DayFeed } from './day-feed'
import { pickOption } from '@/shared/lib/test-utils'

const entry = (overrides: Partial<DayEntry>): DayEntry => ({
  reportId: 1,
  accountId: 7,
  fullName: 'Иван Иванов',
  pssiName: 'Центральный аппарат',
  report: 'Разобрал заявки по контрактам',
  reportFormat: 'text',
  editedByAdmin: false,
  ...overrides,
})

type Missing = DayPerson & { linked: boolean }

const missing = (overrides: Partial<Missing>): Missing => ({
  accountId: 8,
  fullName: 'Марат Осмонов',
  pssiName: 'ПССИ Ош',
  linked: true,
  ...overrides,
})

const report = (overrides: Partial<DayReport>): DayReport => ({
  day: '2026-08-27',
  entries: [],
  missing: [],
  ...overrides,
})

const show = (data: DayReport) =>
  render(<DayFeed report={data} isPending={false} isError={false} />)

describe('DayFeed', () => {
  it('показывает один КПД обоим районам с явной отметкой командировки', async () => {
    const user = userEvent.setup()
    show(report({entries: [entry({pssiName: 'Центральный аппарат', homePssiName: 'ПССИ Свердловского района', secondedTo: 'Центральный аппарат'})]}))
    expect(screen.getAllByRole('listitem')).toHaveLength(1)
    for (const district of ['ПССИ Свердловского района', 'Центральный аппарат']) {
      await pickOption(user, screen.getByLabelText('Фильтр по ПССИ'), new RegExp(`^${district}$`))
      expect(screen.getAllByRole('listitem')).toHaveLength(1)
      expect(screen.getByText('Откомандирован в: Центральный аппарат')).toBeInTheDocument()
    }
  })

  it('назначение ограничивает написавших и не написавших одновременно', async () => {
    const user = userEvent.setup()
    show(report({
      entries: [
        entry({pssiName: 'ПССИ Свердловского района', secondedTo: 'Центральный аппарат'}),
        entry({reportId: 2, accountId: 9, fullName: 'Сотрудник дома'}),
      ],
      missing: [missing({secondedTo: 'Центральный аппарат'}), missing({accountId: 10, fullName: 'Другой без КПД'})],
    }))
    await pickOption(user, screen.getByLabelText('Куда откомандирован'), /^Центральный аппарат$/)
    expect(screen.getByText('Иван Иванов')).toBeInTheDocument()
    expect(screen.getByText('Марат Осмонов')).toBeInTheDocument()
    expect(screen.queryByText('Сотрудник дома')).not.toBeInTheDocument()
    expect(screen.queryByText('Другой без КПД')).not.toBeInTheDocument()
  })
  it('should_show_who_wrote_what', () => {
    show(report({ entries: [entry({})] }))

    expect(screen.getByText('Иван Иванов')).toBeInTheDocument()
    expect(screen.getByText('Разобрал заявки по контрактам')).toBeInTheDocument()
  })

  // Порядок задаёт сервер (по алфавиту — времени сдачи больше нет). Лента его
  // не пересортировывает: два порядка на одни данные разъехались бы.
  it('should_keep_the_order_the_server_sent', () => {
    show(
      report({
        entries: [
          entry({ reportId: 1, accountId: 7, fullName: 'Айгуль Токтосунова' }),
          entry({ reportId: 2, accountId: 8, fullName: 'Яков Яковлев' }),
        ],
      }),
    )

    const names = screen
      .getAllByRole('listitem')
      .map((item) => item.textContent ?? '')
    expect(names[0]).toContain('Айгуль Токтосунова')
    expect(names[1]).toContain('Яков Яковлев')
  })

  // Карточки КПД — единственный список на странице. Не написавшие идут бэджами:
  // два десятка имён через запятую читаются как один абзац.
  it('should_keep_those_without_kpd_out_of_the_card_list', () => {
    show(
      report({
        entries: [entry({})],
        missing: [missing({})],
      }),
    )

    expect(screen.getAllByRole('listitem')).toHaveLength(1)
    expect(screen.getByText('Марат Осмонов')).toBeInTheDocument()
  })

  it('should_open_the_full_report_in_a_dialog', async () => {
    const user = userEvent.setup()
    show(report({ entries: [entry({ report: 'Полный текст отчёта' })] }))

    await user.click(screen.getByRole('button', { name: /Иван Иванов/ }))

    expect(await screen.findByRole('dialog')).toHaveTextContent(
      'Полный текст отчёта',
    )
  })

  it('should_show_the_same_neutral_status_with_or_without_telegram', () => {
    show(
      report({
        missing: [
          missing({ accountId: 8, fullName: 'Марат Осмонов', linked: false }),
          missing({ accountId: 9, fullName: 'Айгуль Токтосунова', linked: true }),
        ],
      }),
    )

    const badges = screen.getAllByTitle('ПССИ Ош')
    expect(badges).toHaveLength(2)
    expect(badges[0].className).toBe(badges[1].className)
    for (const badge of badges) {
      expect(badge).toHaveClass('bg-background', 'text-foreground')
      expect(badge.querySelector('svg')).toBeNull()
    }
    expect(screen.getByRole('region', { name: 'Не сдали КПД (2)' })).toBeInTheDocument()
    expect(screen.queryByText(/Telegram/i)).not.toBeInTheDocument()
  })

  it('should_say_the_day_is_empty_when_nobody_wrote', () => {
    show(report({ missing: [missing({})] }))

    expect(screen.getByText(/КПД никто не написал|в этот день/i)).toBeInTheDocument()
  })

  // Переписанный руководителем текст не должен выглядеть авторским.
  it('should_mark_a_report_edited_by_an_admin', () => {
    show(report({ entries: [entry({ editedByAdmin: true })] }))

    expect(screen.getAllByText(/правил администратор/i).length).toBeGreaterThan(0)
  })
})
