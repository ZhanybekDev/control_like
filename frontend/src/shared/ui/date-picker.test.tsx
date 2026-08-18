import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { clearDate, pickDate } from '@/shared/lib/test-utils'
import { DatePicker } from './date-picker'

describe('DatePicker', () => {
  it('should_refuse_to_be_typed_into', async () => {
    const onChange = vi.fn()
    render(<DatePicker value="" onChange={onChange} ariaLabel="Дата рождения" />)
    const user = userEvent.setup()

    const field = screen.getByLabelText('Дата рождения')
    await user.type(field, '17082026')

    // Набранная дата — это разбор чужого формата и догадки о неполном вводе.
    expect(field).toHaveValue('')
    expect(onChange).not.toHaveBeenCalled()
    expect(field).toHaveAttribute('readonly')
  })

  it('should_show_the_value_in_a_human_format', () => {
    render(
      <DatePicker value="2026-08-17" onChange={() => {}} ariaLabel="Срок" />,
    )

    expect(screen.getByLabelText('Срок')).toHaveValue('17.08.2026')
  })

  it('should_open_the_calendar_from_the_field_itself', async () => {
    render(<DatePicker value="" onChange={() => {}} ariaLabel="Срок" />)
    const user = userEvent.setup()

    // Поле только для чтения обязано открывать календарь: иначе клик по нему
    // не делает ничего, и это выглядит поломкой.
    await user.click(screen.getByLabelText('Срок'))

    expect(screen.getByRole('button', { name: 'Сегодня' })).toBeInTheDocument()
  })

  it('should_open_the_calendar_from_the_keyboard', async () => {
    render(<DatePicker value="" onChange={() => {}} ariaLabel="Срок" />)
    const user = userEvent.setup()

    await user.tab()
    expect(screen.getByLabelText('Срок')).toHaveFocus()
    await user.keyboard('{Enter}')

    expect(screen.getByRole('button', { name: 'Сегодня' })).toBeInTheDocument()
  })

  it('should_report_a_date_picked_through_year_and_month', async () => {
    const onChange = vi.fn()
    render(
      <DatePicker value="" onChange={onChange} ariaLabel="Дата рождения" />,
    )
    const user = userEvent.setup()

    // Дата рождения — тот случай, ради которого заголовок переключает год: без
    // него до 1990-го пришлось бы листать месяцы четыреста раз.
    await pickDate(user, screen.getByLabelText('Дата рождения'), '1990-06-15')

    expect(onChange).toHaveBeenCalledWith('1990-06-15')
  })

  it('should_clear_an_optional_date_from_the_calendar', async () => {
    const onChange = vi.fn()
    render(
      <DatePicker
        value="2026-08-17"
        onChange={onChange}
        ariaLabel="Срок"
        allowEmpty
      />,
    )

    await clearDate(userEvent.setup(), screen.getByLabelText('Срок'))

    expect(onChange).toHaveBeenCalledWith('')
  })

  it('should_not_offer_clearing_a_required_date', async () => {
    render(<DatePicker value="2026-08-17" onChange={() => {}} ariaLabel="Срок" />)
    const user = userEvent.setup()
    await user.click(screen.getByLabelText('Срок'))

    expect(
      screen.queryByRole('button', { name: 'Очистить дату' }),
    ).not.toBeInTheDocument()
  })

  it('should_stay_shut_when_disabled', async () => {
    render(
      <DatePicker value="" onChange={() => {}} ariaLabel="Срок" disabled />,
    )
    const user = userEvent.setup()
    await user.click(screen.getByLabelText('Срок'))

    expect(
      screen.queryByRole('button', { name: 'Сегодня' }),
    ).not.toBeInTheDocument()
  })

  it('should_open_on_the_month_of_the_stored_value', async () => {
    render(
      <DatePicker value="1990-06-15" onChange={() => {}} ariaLabel="Дата рождения" />,
    )
    const user = userEvent.setup()
    await user.click(screen.getByLabelText('Дата рождения'))

    // Иначе поиск июня 1990-го начинался бы с текущего месяца каждый раз.
    expect(screen.getByRole('button', { name: '1990' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Июнь' })).toBeInTheDocument()
  })
})
