import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { SearchableSelect } from './searchable-select'

const many = (count: number) =>
  Array.from({ length: count }, (_, index) => ({
    value: `v${index}`,
    label: `Вариант ${index}`,
  }))

const PEOPLE = [
  { value: '1', label: 'Иван Иванов', hint: 'Специалист · 19999999999991' },
  { value: '2', label: 'Пётр Петров', hint: 'Инспектор · 19999999999992' },
]

describe('SearchableSelect', () => {
  it('should_show_the_placeholder_until_something_is_picked', () => {
    render(
      <SearchableSelect
        value=""
        onChange={() => {}}
        options={PEOPLE}
        ariaLabel="Сотрудник"
        placeholder="Выберите сотрудника"
      />,
    )

    expect(screen.getByLabelText('Сотрудник')).toHaveTextContent(
      'Выберите сотрудника',
    )
  })

  it('should_report_the_value_not_the_label_to_the_caller', async () => {
    const onChange = vi.fn()
    render(
      <SearchableSelect
        value=""
        onChange={onChange}
        options={PEOPLE}
        ariaLabel="Сотрудник"
      />,
    )
    const user = userEvent.setup()

    await user.click(screen.getByLabelText('Сотрудник'))
    await user.click(screen.getByRole('option', { name: /Пётр Петров/ }))

    expect(onChange).toHaveBeenCalledWith('2')
    // Выбор закрывает список: оставлять его открытым значит закрывать соседние поля.
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  })

  it('should_keep_a_value_that_is_no_longer_among_the_options', () => {
    render(
      <SearchableSelect
        value="Расформированный отдел"
        onChange={() => {}}
        options={[{ value: 'Аппарат', label: 'Аппарат' }]}
        ariaLabel="Подразделение"
      />,
    )

    // Иначе правка старой записи молча стёрла бы её подразделение.
    expect(screen.getByLabelText('Подразделение')).toHaveTextContent(
      'Расформированный отдел',
    )
  })

  it('should_show_a_saved_value_while_the_options_are_still_loading', () => {
    render(
      <SearchableSelect
        value="Аппарат"
        onChange={() => {}}
        options={[]}
        loading
        ariaLabel="Подразделение"
      />,
    )

    // «Загрузка…» поверх заполненного поля читается как пустая форма, и человек
    // начинает вводить заново.
    expect(screen.getByLabelText('Подразделение')).toHaveTextContent('Аппарат')
  })

  it('should_hide_the_search_box_on_a_short_list', async () => {
    render(
      <SearchableSelect
        value=""
        onChange={() => {}}
        options={PEOPLE}
        ariaLabel="Сотрудник"
      />,
    )
    const user = userEvent.setup()
    await user.click(screen.getByLabelText('Сотрудник'))

    expect(screen.queryByLabelText('Поиск…')).not.toBeInTheDocument()
  })

  it('should_filter_by_label_once_the_list_is_long', async () => {
    render(
      <SearchableSelect
        value=""
        onChange={() => {}}
        options={many(12)}
        ariaLabel="Вариант"
      />,
    )
    const user = userEvent.setup()
    await user.click(screen.getByLabelText('Вариант'))
    await user.type(screen.getByLabelText('Поиск…'), 'ант 7')

    expect(screen.getByRole('option', { name: 'Вариант 7' })).toBeInTheDocument()
    expect(
      screen.queryByRole('option', { name: 'Вариант 3' }),
    ).not.toBeInTheDocument()
  })

  it('should_search_the_hint_too_so_a_pin_finds_a_person', async () => {
    render(
      <SearchableSelect
        value=""
        onChange={() => {}}
        options={[...PEOPLE, ...many(10)]}
        ariaLabel="Сотрудник"
      />,
    )
    const user = userEvent.setup()
    await user.click(screen.getByLabelText('Сотрудник'))
    await user.type(screen.getByLabelText('Поиск…'), '19999999999992')

    expect(
      screen.getByRole('option', { name: /Пётр Петров/ }),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('option', { name: /Иван Иванов/ }),
    ).not.toBeInTheDocument()
  })

  it('should_match_regardless_of_case', async () => {
    render(
      <SearchableSelect
        value=""
        onChange={() => {}}
        options={[...PEOPLE, ...many(10)]}
        ariaLabel="Сотрудник"
      />,
    )
    const user = userEvent.setup()
    await user.click(screen.getByLabelText('Сотрудник'))
    await user.type(screen.getByLabelText('Поиск…'), 'ИВАНОВ')

    expect(
      screen.getByRole('option', { name: /Иван Иванов/ }),
    ).toBeInTheDocument()
  })

  it('should_say_so_when_nothing_matches', async () => {
    render(
      <SearchableSelect
        value=""
        onChange={() => {}}
        options={many(12)}
        ariaLabel="Вариант"
        emptyMessage="Ничего не найдено"
      />,
    )
    const user = userEvent.setup()
    await user.click(screen.getByLabelText('Вариант'))
    await user.type(screen.getByLabelText('Поиск…'), 'такого нет')

    expect(screen.getByText('Ничего не найдено')).toBeInTheDocument()
    expect(screen.queryAllByRole('option')).toHaveLength(0)
  })

  it('should_be_operable_from_the_keyboard_alone', async () => {
    const onChange = vi.fn()
    render(
      <SearchableSelect
        value=""
        onChange={onChange}
        options={PEOPLE}
        ariaLabel="Сотрудник"
      />,
    )
    const user = userEvent.setup()

    await user.tab()
    expect(screen.getByLabelText('Сотрудник')).toHaveFocus()

    await user.keyboard('{ArrowDown}')
    expect(screen.getByRole('listbox')).toBeInTheDocument()

    await user.keyboard('{ArrowDown}{Enter}')
    expect(onChange).toHaveBeenCalledWith('2')
  })

  it('should_close_on_escape_and_return_focus_to_the_field', async () => {
    render(
      <SearchableSelect
        value=""
        onChange={() => {}}
        options={PEOPLE}
        ariaLabel="Сотрудник"
      />,
    )
    const user = userEvent.setup()
    await user.click(screen.getByLabelText('Сотрудник'))
    await user.keyboard('{Escape}')

    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Сотрудник')).toHaveFocus()
  })

  it('should_close_when_the_pointer_goes_elsewhere', async () => {
    render(
      <div>
        <SearchableSelect
          value=""
          onChange={() => {}}
          options={PEOPLE}
          ariaLabel="Сотрудник"
        />
        <button type="button">Другое поле</button>
      </div>,
    )
    const user = userEvent.setup()
    await user.click(screen.getByLabelText('Сотрудник'))
    await user.click(screen.getByRole('button', { name: 'Другое поле' }))

    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  })

  it('should_escape_a_clipping_parent_by_rendering_in_a_portal', async () => {
    // Карточки форм (`Card`) скрывают всё за своим краем — внутри такого
    // родителя список обрезался ровно по нижней границе карточки.
    const { container } = render(
      <div className="overflow-hidden">
        <SearchableSelect
          value=""
          onChange={() => {}}
          options={PEOPLE}
          ariaLabel="Сотрудник"
        />
      </div>,
    )
    const user = userEvent.setup()
    await user.click(screen.getByLabelText('Сотрудник'))

    const list = screen.getByRole('listbox')
    expect(list).toBeInTheDocument()
    // Панель уехала из обрезающего родителя в body.
    expect(container.contains(list)).toBe(false)
    expect(document.body.contains(list)).toBe(true)
  })

  it('should_stay_in_place_inside_a_dialog', async () => {
    // В диалоге портал в body неприменим: Radix держит там ловушку фокуса и
    // гасит указатель, а обрезать внутри диалога некому.
    const { container } = render(
      <div role="dialog">
        <SearchableSelect
          value=""
          onChange={() => {}}
          options={PEOPLE}
          ariaLabel="Сотрудник"
        />
      </div>,
    )
    const user = userEvent.setup()
    await user.click(screen.getByLabelText('Сотрудник'))

    expect(container.contains(screen.getByRole('listbox'))).toBe(true)
  })

  it('should_still_be_pickable_inside_a_dialog', async () => {
    const onChange = vi.fn()
    render(
      <div role="dialog">
        <SearchableSelect
          value=""
          onChange={onChange}
          options={PEOPLE}
          ariaLabel="Сотрудник"
        />
      </div>,
    )
    const user = userEvent.setup()
    await user.click(screen.getByLabelText('Сотрудник'))
    await user.click(screen.getByRole('option', { name: /Пётр Петров/ }))

    expect(onChange).toHaveBeenCalledWith('2')
  })

  it('should_not_open_when_disabled', async () => {
    render(
      <SearchableSelect
        value=""
        onChange={() => {}}
        options={PEOPLE}
        ariaLabel="Сотрудник"
        disabled
      />,
    )
    const user = userEvent.setup()
    await user.click(screen.getByLabelText('Сотрудник'))

    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  })

  it('should_start_the_search_fresh_on_every_open', async () => {
    render(
      <SearchableSelect
        value=""
        onChange={() => {}}
        options={many(12)}
        ariaLabel="Вариант"
      />,
    )
    const user = userEvent.setup()

    await user.click(screen.getByLabelText('Вариант'))
    await user.type(screen.getByLabelText('Поиск…'), 'Вариант 7')
    await user.keyboard('{Escape}')
    await user.click(screen.getByLabelText('Вариант'))

    // Прошлый запрос, оставшийся в поле, прячет половину списка от того, кто
    // открыл его заново и ничего не набирал.
    expect(screen.getByLabelText('Поиск…')).toHaveValue('')
    expect(screen.getByRole('option', { name: 'Вариант 3' })).toBeInTheDocument()
  })
})
