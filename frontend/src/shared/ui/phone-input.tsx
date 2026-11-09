import { useLayoutEffect, useRef, type ChangeEvent, type ComponentProps } from 'react'
import {
  KG_COUNTRY_CODE,
  formatKgPhoneInput,
  formatKgPhoneNational,
} from '@/shared/lib/phone'
import { caretAfterDigits, digitsBeforeCaret } from '@/shared/lib/masked-input'
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from './input-group'

type PhoneInputProps = Omit<
  ComponentProps<'input'>,
  'value' | 'onChange' | 'type' | 'inputMode' | 'defaultValue'
> & {
  /** Значение формы: "" или «+996 (XXX) XX-XX-XX» (в том числе недонабранное). */
  value: string
  /** Получает уже приведённое значение «+996 (XXX) XX-XX-XX». */
  onChange: (formatted: string) => void
}

/**
 * Поле кыргызского номера: «+996» стоит отдельно и не стирается, в поле —
 * «(XXX) XX-XX-XX».
 *
 * Значение переписывается маской на каждое нажатие, поэтому каретка ставится
 * заново по числу цифр перед ней: правка середины номера не уводит её в конец.
 * Остальные атрибуты (`id`, `autoComplete`, `aria-*` …) уходят во внутренний
 * `<input>` — по `id` с ним связан `<Label htmlFor>`.
 */
export function PhoneInput({ value, onChange, className, ...inputProps }: PhoneInputProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const pendingCaret = useRef<number | null>(null)
  const national = formatKgPhoneNational(value)

  useLayoutEffect(() => {
    const input = inputRef.current
    const caret = pendingCaret.current
    if (input === null || caret === null) return
    pendingCaret.current = null
    if (document.activeElement === input) input.setSelectionRange(caret, caret)
  }, [national])

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.target
    const raw = input.value
    const caretInRaw = input.selectionStart ?? raw.length
    const formatted = formatKgPhoneInput(
      raw,
      caretInRaw === raw.length ? { at: 'end', previous: national } : { at: 'middle' },
    )

    if (formatted === null) {
      // Цифр стало больше, чем в номере, — правка отклоняется: поле остаётся
      // прежним, React вернёт старое значение. Каретка встаёт туда, где стояла
      // до вставки.
      const caretBefore = Math.min(
        Math.max(caretInRaw - (raw.length - national.length), 0),
        national.length,
      )
      queueMicrotask(() => input.setSelectionRange(caretBefore, caretBefore))
      return
    }

    const nextNational = formatKgPhoneNational(formatted)
    const caret = caretAfterDigits(nextNational, digitsBeforeCaret(raw, caretInRaw))
    if (nextNational === national) {
      // Стёрли скобку или дефис: цифры те же, перерисовки не будет, а React
      // вернёт прежнее значение и уведёт каретку в конец. Ставим её после
      // этого возврата — на ту же цифру.
      queueMicrotask(() => input.setSelectionRange(caret, caret))
    } else {
      pendingCaret.current = caret
    }
    onChange(formatted)
  }

  return (
    <InputGroup className={className}>
      <InputGroupAddon>
        <InputGroupText className="tabular-nums text-foreground">{KG_COUNTRY_CODE}</InputGroupText>
      </InputGroupAddon>
      <InputGroupInput
        {...inputProps}
        ref={inputRef}
        type="tel"
        inputMode="tel"
        placeholder={inputProps.placeholder ?? '(XXX) XX-XX-XX'}
        value={national}
        onChange={handleChange}
      />
    </InputGroup>
  )
}
