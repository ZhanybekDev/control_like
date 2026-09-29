import { describe, expect, it } from 'vitest'
import { shortPersonName } from './person-name'

describe('shortPersonName', () => {
  it('should_keep_the_surname_and_shorten_name_and_patronymic', () => {
    expect(shortPersonName('Осмонова Айгуль Мелисовна')).toBe('А. М. Осмонова')
  })

  it('should_shorten_a_name_without_patronymic', () => {
    expect(shortPersonName('Сталбеков Баатырбек')).toBe('Б. Сталбеков')
  })

  it('should_not_turn_uulu_or_kyzy_into_an_initial', () => {
    expect(shortPersonName('Асанов Бакыт Асан уулу')).toBe('Б. А. Асанов')
    expect(shortPersonName('Асанова Айжан Асан кызы')).toBe('А. А. Асанова')
  })

  it('should_leave_a_single_word_as_is', () => {
    expect(shortPersonName('admin')).toBe('admin')
    expect(shortPersonName('  ')).toBe('')
  })
})
