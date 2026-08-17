const MINUTES_IN_HOUR = 60;

/**
 * «3 ч 12 мин» — так длительность смены видят и сотрудник, и администратор.
 *
 * Одна реализация на проект намеренно: две копии разъехались бы при первой правке, и
 * одна и та же смена показывалась бы по-разному на двух экранах.
 */
export function formatDuration(milliseconds: number): string {
  const totalMinutes = Math.max(0, Math.floor(milliseconds / 60_000));
  const hours = Math.floor(totalMinutes / MINUTES_IN_HOUR);
  const minutes = totalMinutes % MINUTES_IN_HOUR;
  if (hours > 0 && minutes > 0) return `${hours} ч ${minutes} мин`;
  if (hours > 0) return `${hours} ч`;
  return `${minutes} мин`;
}
