import { describe, expect, it } from 'vitest'
import { pluralDays } from './plural'

describe('pluralDays', () => {
  it('should_return_singular_for_one', () => {
    expect(pluralDays(1)).toBe('день')
  })

  it('should_return_few_form_for_two_to_four', () => {
    expect(pluralDays(2)).toBe('дня')
    expect(pluralDays(3)).toBe('дня')
    expect(pluralDays(4)).toBe('дня')
  })

  it('should_return_many_form_for_five_to_twenty', () => {
    expect(pluralDays(5)).toBe('дней')
    expect(pluralDays(11)).toBe('дней')
    expect(pluralDays(20)).toBe('дней')
  })

  // Переход через 20 — место, где наивная реализация ломается.
  it('should_restart_forms_after_twenty', () => {
    expect(pluralDays(21)).toBe('день')
    expect(pluralDays(22)).toBe('дня')
    expect(pluralDays(25)).toBe('дней')
    expect(pluralDays(101)).toBe('день')
  })
})
