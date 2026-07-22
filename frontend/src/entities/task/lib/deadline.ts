/**
 * A deadline is a *day*, chosen in a `<input type="date">`, but stored as an
 * instant. Naively converting `'2026-08-01'` with `new Date()` yields UTC
 * midnight — the very start of the due day — so the task would count as overdue
 * for the whole day it is actually due, and viewers west of UTC would even see
 * the previous date rendered.
 *
 * Both directions therefore work in local time, and a deadline means the end of
 * the chosen day.
 */

const pad = (value: number): string => String(value).padStart(2, '0')

// ISO instant → the YYYY-MM-DD a date input expects, in the viewer's timezone.
export function toDateInputValue(deadline: string | null): string {
  if (!deadline) return ''
  const date = new Date(deadline)
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

// YYYY-MM-DD → the last instant of that day, local time, as an ISO string.
export function fromDateInputValue(value: string): string {
  const [year, month, day] = value.split('-').map(Number)
  return new Date(year, month - 1, day, 23, 59, 59, 999).toISOString()
}
