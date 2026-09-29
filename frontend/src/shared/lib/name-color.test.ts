import { describe, expect, it } from 'vitest'
import { nameColor } from './name-color'

describe('nameColor', () => {
  it('should_give_the_same_id_the_same_colour_every_time', () => {
    expect(nameColor(5)).toBe(nameColor(5))
  })

  it('should_give_neighbouring_ids_different_colours', () => {
    const texts = Array.from({ length: 8 }, (_, index) => nameColor(index + 1).text)
    expect(new Set(texts).size).toBe(8)
  })

  it('should_wrap_around_the_palette', () => {
    expect(nameColor(9)).toBe(nameColor(1))
  })

  it('should_offer_an_inverse_tone_for_an_inverted_bubble', () => {
    expect(nameColor(3)).toMatchObject({
      text: 'text-name-4',
      inverseText: 'text-name-4-inverse',
      border: 'border-name-4',
      inverseBorder: 'border-name-4-inverse',
    })
  })
})
