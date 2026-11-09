// Где должна стоять каретка после того, как маска переписала значение поля.
//
// Управляемый input, значение которого переписывается на каждое нажатие,
// уводит каретку в конец, и исправить третью цифру номера значило бы набрать
// остальные заново. Переформатирование переживает не смещение в символах, а
// число цифр перед кареткой: сохрани его — и каретка останется на той же
// цифре, как бы ни сдвинулись скобки и дефисы.
export function caretAfterDigits(formatted: string, digitsBefore: number): number {
  if (digitsBefore <= 0) return 0
  let seen = 0
  for (let index = 0; index < formatted.length; index += 1) {
    if (/\d/.test(formatted[index])) {
      seen += 1
      if (seen === digitsBefore) return index + 1
    }
  }
  return formatted.length
}

/** Сколько цифр стоит перед `caret` в `value`. */
export function digitsBeforeCaret(value: string, caret: number): number {
  return value.slice(0, caret).replace(/\D/g, '').length
}
