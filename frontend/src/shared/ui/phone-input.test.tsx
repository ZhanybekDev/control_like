import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { PhoneInput } from './phone-input'
import { Label } from './label'

function Harness({ initial = '' }: { initial?: string }) {
  const [phone, setPhone] = useState(initial)
  return (
    <>
      <Label htmlFor="phone">Телефон</Label>
      <PhoneInput id="phone" value={phone} onChange={setPhone} autoComplete="tel" />
      <output data-testid="value">{phone}</output>
    </>
  )
}

const field = () => screen.getByLabelText('Телефон') as HTMLInputElement

describe('PhoneInput', () => {
  it('shows the fixed +996 prefix outside the editable field', () => {
    render(<Harness />)

    expect(screen.getByText('+996')).toBeInTheDocument()
    expect(field()).toHaveValue('')
    expect(field()).toHaveAttribute('type', 'tel')
    expect(field()).toHaveAttribute('inputmode', 'tel')
    expect(field()).toHaveAttribute('autocomplete', 'tel')
  })

  it('masks typed digits and hands the form the full number', async () => {
    render(<Harness />)

    await userEvent.type(field(), '509311322')

    expect(field()).toHaveValue('(509) 31-13-22')
    expect(screen.getByTestId('value')).toHaveTextContent('+996 (509) 31-13-22')
  })

  // «+996» стоит аддоном, но номер по привычке набирают с кодом страны — в
  // поле он попадает целиком. Десятая цифра, дописанная в конец, показывает,
  // что «996» было кодом страны, а не оператором.
  it.each([
    ['+996509311322'],
    ['996509311322'],
    ['+996 509 311 322'],
    ['00996509311322'],
    ['0509311322'],
    ['509311322'],
    ['+996 (509) 31-13-22'],
  ])('types %s character by character into the same number', async (typed) => {
    render(<Harness />)

    await userEvent.type(field(), typed)

    expect(field()).toHaveValue('(509) 31-13-22')
    expect(screen.getByTestId('value')).toHaveTextContent('+996 (509) 31-13-22')
  })

  it('keeps an operator code 996 typed without the country code', async () => {
    render(<Harness />)

    await userEvent.type(field(), '996123456')

    expect(field()).toHaveValue('(996) 12-34-56')
  })

  // Обрезка до девяти цифр сделала бы из лишней цифры чужой валидный номер.
  // Здесь видно, что номер неполный: кнопка неактивна, ошибка формата видна.
  it('turns a tenth digit after an operator code 996 into a visibly incomplete number', async () => {
    render(<Harness initial="+996996123456" />)

    await userEvent.type(field(), '7')

    expect(field()).toHaveValue('(123) 45-67')
  })

  it('ignores a tenth digit typed at the end of a full number', async () => {
    render(<Harness initial="+996509311322" />)

    await userEvent.type(field(), '5')

    expect(field()).toHaveValue('(509) 31-13-22')
    expect(screen.getByTestId('value')).toHaveTextContent('+996509311322')
  })

  // Вставленная в полный номер цифра не выталкивает последнюю и не меняет код.
  it('refuses a digit inserted into the middle of a full number', async () => {
    render(<Harness initial="+996996123456" />)

    await userEvent.type(field(), '7', { initialSelectionStart: 7, initialSelectionEnd: 7 })

    expect(field()).toHaveValue('(996) 12-34-56')
    expect(screen.getByTestId('value')).toHaveTextContent('+996996123456')
  })

  it('inserts a digit into the middle of an incomplete number', async () => {
    render(<Harness initial="+99650931132" />)

    await userEvent.type(field(), '7', { initialSelectionStart: 3, initialSelectionEnd: 3 })

    expect(field()).toHaveValue('(507) 93-11-32')
  })

  // Стёртая первая цифра не утаскивает за собой следующий за ней ноль: иначе
  // заменить код «509» на «709» было бы нельзя.
  it('keeps a zero that became first after deleting the first digit', async () => {
    render(<Harness initial="+996509311322" />)

    await userEvent.type(field(), '{Backspace}7', {
      initialSelectionStart: 2,
      initialSelectionEnd: 2,
    })

    expect(field()).toHaveValue('(709) 31-13-22')
  })

  // Ноль, ставший первым после правки середины, не срезается последующей
  // правкой конца: иначе номер сдвинулся бы влево на цифру.
  it('keeps a zero that became first when the end is edited later', async () => {
    render(<Harness initial="+996509311322" />)

    await userEvent.type(field(), '{Backspace}', {
      initialSelectionStart: 2,
      initialSelectionEnd: 2,
    })
    expect(field()).toHaveValue('(093) 11-32-2')

    const end = field().value.length
    await userEvent.type(field(), '{Backspace}', {
      initialSelectionStart: end,
      initialSelectionEnd: end,
    })
    expect(field()).toHaveValue('(093) 11-32')
    expect(screen.getByTestId('value')).toHaveTextContent('+996 (093) 11-32')

    await userEvent.type(field(), '7')
    expect(field()).toHaveValue('(093) 11-32-7')
    expect(screen.getByTestId('value')).toHaveTextContent('+996 (093) 11-32-7')
  })

  it('still drops the local zero of a number pasted over the whole field', async () => {
    render(<Harness initial="+99609311322" />)

    await userEvent.tripleClick(field())
    await userEvent.paste('0700111222')

    expect(field()).toHaveValue('(700) 11-12-22')
    expect(screen.getByTestId('value')).toHaveTextContent('+996 (700) 11-12-22')
  })

  it.each([
    ['+996509311322'],
    ['+996 509 311 322'],
    ['+996 (509) 31-13-22'],
    ['0509311322'],
    ['996509311322'],
    ['00996509311322'],
    ['509311322'],
  ])('formats a pasted %s the same way', async (pasted) => {
    render(<Harness />)

    await userEvent.click(field())
    await userEvent.paste(pasted)

    expect(field()).toHaveValue('(509) 31-13-22')
    expect(screen.getByTestId('value')).toHaveTextContent('+996 (509) 31-13-22')
  })

  it('refuses a paste with more digits than a number has', async () => {
    render(<Harness />)

    await userEvent.click(field())
    await userEvent.paste('5093113225')

    expect(field()).toHaveValue('')
    expect(screen.getByTestId('value')).toHaveTextContent('')
  })

  // Правка середины номера не уводит каретку в конец.
  it('keeps the caret on the edited digit', () => {
    render(<Harness initial="+99650931132" />)
    const input = field()
    input.focus()

    // Вставили «7» после «(50»: в DOM — «(5079) 31-13-2», каретка после «7».
    fireEvent.change(input, {
      target: { value: '(5079) 31-13-2', selectionStart: 4, selectionEnd: 4 },
    })

    expect(input).toHaveValue('(507) 93-11-32')
    expect(input.selectionStart).toBe(4)
  })

  it('shows a stored canonical number in the mask', () => {
    render(<Harness initial="+996700111222" />)

    expect(field()).toHaveValue('(700) 11-12-22')
  })
})
