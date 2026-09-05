import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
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
  shiftId: 2,
  writesKpd: true,
  fullName: 'Марат Осмонов',
  pssiName: 'ПССИ Ош',
  checkinTime: '09:14',
  checkoutTime: '18:30',
  duration: '9 ч 16 мин',
  isOpen: false,
  flags: [],
  flagsTitle: '',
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

  // Отметившийся без КПД — тот же человек и тот же день, просто рассказать о нём
  // пока нечего. А не пришедшего в ленту звать некуда: у него нет ни времени, ни
  // отчёта, карточке нечем наполниться.
  it('should_keep_the_absent_out_of_the_card_list', () => {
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

    const cards = screen.getAllByRole('listitem')
    const absent = screen.getByRole('region', { name: /Не отмечались вовсе/ })

    expect(cards).toHaveLength(2)
    expect(cards[0]).toHaveTextContent('Иван Иванов')
    expect(cards[1]).toHaveTextContent('Марат Осмонов')
    expect(absent).toHaveTextContent('Айнура Калыева')
  })

  // Почти половина КПД длиннее четырёхсот символов. Читать их прокруткой внутри
  // карточки значит держать второй скролл поверх горизонтальной дорожки, поэтому
  // карточка открывает отчёт целиком в диалоге.
  it('should_open_the_full_report_in_a_dialog', async () => {
    const user = userEvent.setup()
    show(
      report({
        entries: [
          entry({
            fullName: 'Иван Иванов',
            report: 'Очень длинный отчёт про весь рабочий день',
          }),
        ],
      }),
    )

    await user.click(
      screen.getByRole('button', { name: 'Открыть отчёт: Иван Иванов' }),
    )

    const dialog = await screen.findByRole('dialog')
    expect(dialog).toHaveTextContent('Иван Иванов')
    expect(dialog).toHaveTextContent('Очень длинный отчёт про весь рабочий день')
  })

  // У того, кто КПД ещё не написал, открывать нечего: кнопка обещала бы текст,
  // которого нет.
  it('should_not_offer_to_open_a_report_that_does_not_exist', () => {
    show(report({ withoutReport: [missing({ fullName: 'Марат Осмонов' })] }))

    expect(
      screen.queryByRole('button', { name: /Открыть отчёт/ }),
    ).not.toBeInTheDocument()
  })

  // Водитель отмечает день так же, но рассказывать ему нечего. Пустая карточка
  // без пояснения читалась бы как «забыл написать», и руководитель пошёл бы
  // спрашивать отчёт, которого от человека не ждут.
  it('should_say_when_a_report_is_not_expected_from_this_person', () => {
    show(
      report({
        withoutReport: [
          missing({ accountId: 8, fullName: 'Марат Осмонов', writesKpd: false }),
          missing({ accountId: 9, fullName: 'Иван Иванов', writesKpd: true }),
        ],
      }),
    )

    const exempt = screen.getByText('Марат Осмонов').closest('li')
    const expected = screen.getByText('Иван Иванов').closest('li')

    expect(exempt?.textContent).toContain('КПД по должности не требуется')
    expect(expected?.textContent).not.toContain('не требуется')
  })

  // Два случая, которые нельзя лечить одинаково: без Telegram напоминание не
  // доходит физически (чинит администратор), а с Telegram — дошло, но человек не
  // написал. Раньше их различала только скобка в конце имени внутри сплошного
  // абзаца; теперь различает цвет, и подпись обязана остаться для тех, кто цвет
  // не видит.
  it('should_mark_those_without_telegram_apart_from_the_rest', () => {
    show(
      report({
        absent: [
          {
            accountId: 9,
            fullName: 'Айнура Калыева',
            pssiName: 'ПССИ Нарын',
            linked: true,
          },
          {
            accountId: 10,
            fullName: 'Азамат Апыев',
            pssiName: 'ПССИ Ош',
            linked: false,
          },
        ],
      }),
    )

    const linked = screen.getByText('Айнура Калыева').closest('[data-slot="badge"]')
    const unlinked = screen.getByText('Азамат Апыев').closest('[data-slot="badge"]')

    expect(linked?.className).toContain('emerald')
    expect(linked?.textContent).not.toContain('нет Telegram')
    expect(unlinked?.className).toContain('destructive')
    // Признак не только цветом: подпись читается с экрана, счётчик — глазами.
    expect(unlinked?.textContent).toContain('нет Telegram')
    expect(
      screen.getByText(/Красным — 1 без Telegram/),
    ).toBeInTheDocument()
  })

  // Ради этого порядок и переделан: руководитель смотрит, кто сдал первым, а кто
  // тянул до вечера. Не сдавшие идут после всех — им ещё предстоит написать.
  it('should_put_those_without_a_report_after_everyone_who_wrote', () => {
    show(
      report({
        entries: [
          entry({ shiftId: 1, accountId: 7, fullName: 'Иван Иванов' }),
          entry({ shiftId: 2, accountId: 9, fullName: 'Айнура Калыева' }),
        ],
        withoutReport: [missing({})],
      }),
    )

    expect(
      screen.getAllByRole('listitem').map((card) => card.textContent),
    ).toEqual([
      expect.stringContaining('Иван Иванов'),
      expect.stringContaining('Айнура Калыева'),
      expect.stringContaining('Марат Осмонов'),
    ])
  })

  it('should_mark_an_open_shift_in_the_without_report_list', () => {
    show(
      report({
        withoutReport: [
          missing({ isOpen: true, checkoutTime: null, duration: null }),
        ],
      }),
    )

    expect(screen.getByText(/ещё на смене/)).toBeInTheDocument()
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
    show(report({ withoutReport: [missing({})] }))

    expect(screen.getByText(/КПД не сдал никто/i)).toBeInTheDocument()
    expect(screen.queryByText(/никто не отмечался/i)).not.toBeInTheDocument()
  })

  // Отчёта нет — значит время единственное, что известно про этот день. Ради ответа
  // на «во сколько он пришёл» в список и смотрят.
  it('should_show_when_a_person_without_a_report_came_and_left', () => {
    show(report({ withoutReport: [missing({})] }))

    const card = screen.getByRole('listitem')

    expect(card).toHaveTextContent('09:14 → 18:30')
    expect(card).toHaveTextContent('9 ч 16 мин')
  })

  // Опоздал и не написал — как раз тот, к кому идут с разговором. Прятать от него
  // пометку только потому, что отчёта нет, значит терять её на самом нужном человеке.
  it('should_still_flag_a_late_arrival_that_has_no_report', () => {
    show(
      report({
        withoutReport: [missing({ flags: ['late'], flagsTitle: 'опоздание' })],
      }),
    )

    expect(screen.getByText('опоздание')).toBeInTheDocument()
  })

  // Одна шапка и ничего больше: объяснять словами, что текста нет, значит занимать
  // место ровно тем, чего не хватает.
  it('should_show_nothing_but_the_time_when_there_is_no_report_yet', () => {
    show(report({ withoutReport: [missing({})] }))

    const card = screen.getByRole('listitem')

    expect(card).toHaveTextContent('Марат Осмонов')
    expect(card.textContent).not.toMatch(/КПД|отч[её]т/i)
  })

  it('should_report_a_failure_instead_of_rendering_nothing', () => {
    render(<DayFeed report={undefined} isPending={false} isError />)

    expect(screen.getByText(/Не удалось загрузить день/i)).toBeInTheDocument()
  })
})
