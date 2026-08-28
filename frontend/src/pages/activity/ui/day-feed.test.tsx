import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import type {
  DayEntry,
  DayReport,
  DayWithoutReport,
} from '../api/activity-api'
import { DayFeed } from './day-feed'

const entry = (overrides: Partial<DayEntry>): DayEntry => ({
  shiftId: 1,
  accountId: 7,
  fullName: 'Иван Иванов',
  pssiName: 'Центральный аппарат',
  checkinTime: '09:02',
  checkoutTime: '18:14',
  duration: '8 ч 12 мин',
  isOpen: false,
  flags: [],
  flagsTitle: '',
  report: 'Разобрал заявки по контрактам',
  reportFormat: 'text',
  ...overrides,
})

const missing = (
  overrides: Partial<DayWithoutReport>,
): DayWithoutReport => ({
  accountId: 8,
  fullName: 'Марат Осмонов',
  pssiName: 'ПССИ Ош',
  checkinTime: '09:14',
  checkoutTime: '18:30',
  duration: '9 ч 16 мин',
  isOpen: false,
  ...overrides,
})

const report = (overrides: Partial<DayReport>): DayReport => ({
  day: '2026-08-27',
  entries: [],
  withoutReport: [],
  absent: [],
  ...overrides,
})

const show = (data: DayReport) =>
  render(<DayFeed report={data} isPending={false} isError={false} />)

describe('DayFeed', () => {
  it('should_show_who_wrote_what_and_when_they_came', () => {
    show(report({ entries: [entry({})] }))

    expect(screen.getByText('Иван Иванов')).toBeInTheDocument()
    expect(screen.getByText(/09:02/)).toHaveTextContent('18:14')
    expect(screen.getByText(/09:02/)).toHaveTextContent('8 ч 12 мин')
    expect(
      screen.getByText('Разобрал заявки по контрактам'),
    ).toBeInTheDocument()
  })

  // Смена без ухода — не «ушёл в null», а «ещё на смене».
  it('should_say_the_shift_is_still_running_instead_of_a_blank_checkout', () => {
    show(
      report({
        entries: [entry({ isOpen: true, checkoutTime: null, duration: null })],
      }),
    )

    expect(screen.getByText(/ещё на смене/)).toBeInTheDocument()
  })

  it('should_show_the_flags_of_a_shift', () => {
    show(
      report({
        entries: [entry({ flags: ['late'], flagsTitle: 'опоздание' })],
      }),
    )

    expect(screen.getByText('опоздание')).toBeInTheDocument()
  })

  // Два разных разговора: с первым про отчёт, со вторым про приход. Один общий список
  // смешал бы их и обесценил оба.
  it('should_keep_the_two_kinds_of_missing_apart', () => {
    show(
      report({
        entries: [entry({})],
        withoutReport: [missing({})],
        absent: [
          {
            accountId: 9,
            fullName: 'Айнура Калыева',
            pssiName: 'ПССИ Нарын',
            linked: true,
          },
        ],
      }),
    )

    const withoutReport = screen.getByRole('region', { name: /Без отчёта/ })
    const absent = screen.getByRole('region', { name: /Не отмечались вовсе/ })

    expect(withoutReport).toHaveTextContent('Марат Осмонов')
    expect(withoutReport).not.toHaveTextContent('Айнура Калыева')
    expect(absent).toHaveTextContent('Айнура Калыева')
  })

  it('should_mark_an_open_shift_in_the_without_report_list', () => {
    show(
      report({
        withoutReport: [
          missing({ isOpen: true, checkoutTime: null, duration: null }),
        ],
      }),
    )

    expect(screen.getByText(/смена ещё идёт/)).toBeInTheDocument()
  })

  // Без Telegram человек отметиться физически не может — это техника, а не дисциплина,
  // и идти к нему с разговором про КПД бессмысленно.
  it('should_mark_an_employee_who_cannot_check_in_at_all', () => {
    show(
      report({
        absent: [
          {
            accountId: 9,
            fullName: 'Айнура Калыева',
            pssiName: 'ПССИ Нарын',
            linked: false,
          },
        ],
      }),
    )

    expect(screen.getByText(/нет Telegram/)).toBeInTheDocument()
  })

  it('should_say_plainly_that_nobody_checked_in', () => {
    show(
      report({
        absent: [
          {
            accountId: 9,
            fullName: 'Айнура Калыева',
            pssiName: 'ПССИ Нарын',
            linked: true,
          },
        ],
      }),
    )

    expect(screen.getByText(/никто не отмечался/i)).toBeInTheDocument()
    expect(screen.getByText(/Айнура Калыева/)).toBeInTheDocument()
  })

  // День, когда пришли, но никто не написал, — не то же самое, что день без людей.
  it('should_distinguish_nobody_wrote_from_nobody_came', () => {
    show(
      report({
        withoutReport: [missing({})],
      }),
    )

    expect(screen.getByText(/КПД не сдал никто/i)).toBeInTheDocument()
    expect(screen.queryByText(/никто не отмечался/i)).not.toBeInTheDocument()
  })

  // Отчёта нет — значит время прихода единственное, что известно про этот день.
  // Ради ответа на «во сколько он пришёл» в список и смотрят.
  it('should_show_when_a_person_without_a_report_came_and_left', () => {
    show(report({ withoutReport: [missing({})] }))

    const block = screen.getByRole('region', { name: /Без отчёта/ })

    expect(block).toHaveTextContent('09:14 → 18:30')
    expect(block).toHaveTextContent('9 ч 16 мин')
  })

  it('should_show_only_the_arrival_while_the_shift_is_still_running', () => {
    show(
      report({
        withoutReport: [
          missing({ isOpen: true, checkoutTime: null, duration: null }),
        ],
      }),
    )

    const block = screen.getByRole('region', { name: /Без отчёта/ })

    expect(block).toHaveTextContent('с 09:14')
    expect(block).not.toHaveTextContent('→')
  })

  it('should_report_a_failure_instead_of_rendering_nothing', () => {
    render(<DayFeed report={undefined} isPending={false} isError />)

    expect(screen.getByText(/Не удалось загрузить день/i)).toBeInTheDocument()
  })
})
