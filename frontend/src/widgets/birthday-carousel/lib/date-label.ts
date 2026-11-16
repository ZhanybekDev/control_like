// Родительный падеж — «15 июня», а не «15 июнь»: его даёт сам Intl в формате
// «число + месяц». Кыргызская локаль на том же формате пишет «15-июнь».
// Именительные формы живут в shared/lib/months: это разные слова.

// Число и месяц: шапка карточки и заглушка «сегодня» пишут дату одинаково.
// Дата строится в UTC и печатается в UTC — иначе часовой пояс браузера сдвинул
// бы её на соседний день.
export function dayLabel(day: number, month: number, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(2000, month - 1, day)))
}
