import { describe, expect, it } from 'vitest'
import { chatPath } from './content'

describe('chatPath', () => {
  it('should_address_a_thread_by_the_cabinet_number', () => {
    expect(chatPath('1')).toBe('/chats/1')
  })

  it('should_encode_a_number_with_a_letter_so_the_route_param_decodes_back', () => {
    expect(chatPath('7а')).toBe('/chats/7%D0%B0')
    expect(decodeURIComponent(chatPath('7а'))).toBe('/chats/7а')
  })
})
