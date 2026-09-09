import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { DayEntry, DayPerson, DayReport } from '../api/activity-api'
import { DayFeed } from './day-feed'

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

type Missing = DayPerson & { writesKpd: boolean; linked: boolean }

const missing = (overrides: Partial<Missing>): Missing => ({
  accountId: 8,
  fullName: 'Марат Осмонов',
  pssiName: 'ПССИ Ош',
  writesKpd: true,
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

  // Пустая карточка у того, кто КПД не сдаёт, выглядела бы так же, как у
  // забывшего написать. Разница существенная: одного надо спросить, другого нет.
  it('should_say_when_a_report_is_not_expected_from_this_person', () => {
    show(report({ missing: [missing({ writesKpd: false })] }))

    const badge = screen.getByTitle(/по должности/i)
    expect(badge).toHaveTextContent('Марат Осмонов')
  })

  // Без привязанного Telegram напоминание до человека физически не дойдёт: это
  // чинит администратор, а не разговор с сотрудником.
  it('should_mark_those_without_telegram_apart_from_the_rest', () => {
    show(
      report({
        missing: [
          missing({ accountId: 8, fullName: 'Марат Осмонов', linked: false }),
          missing({ accountId: 9, fullName: 'Айгуль Токтосунова', linked: true }),
        ],
      }),
    )

    expect(screen.getByTitle(/нет Telegram/i)).toHaveTextContent('Марат Осмонов')
    expect(screen.getByText(/без Telegram/i)).toBeInTheDocument()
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
