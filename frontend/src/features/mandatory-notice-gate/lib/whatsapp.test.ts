import { describe, expect, it } from 'vitest'
import { isWhatsappGroupInvite, splitByPhone, whatsappNumber } from './whatsapp'

describe('whatsappNumber', () => {
  it('should_take_the_number_from_chat_links', () => {
    expect(whatsappNumber('https://wa.me/996551356350')).toBe('996551356350')
    expect(whatsappNumber('https://wa.me/996551356350?text=hi')).toBe('996551356350')
    expect(
      whatsappNumber('https://api.whatsapp.com/send?phone=996551356350&text=x'),
    ).toBe('996551356350')
  })

  it('should_return_null_for_other_links', () => {
    expect(whatsappNumber('https://chat.whatsapp.com/GsJHN6SEYus50ox7IIwxwE')).toBeNull()
    expect(whatsappNumber('https://example.com/996551356350')).toBeNull()
  })
})

describe('isWhatsappGroupInvite', () => {
  it('should_recognize_group_invite_links', () => {
    expect(isWhatsappGroupInvite('https://chat.whatsapp.com/GsJHN6SEYus50ox7IIwxwE')).toBe(true)
    expect(isWhatsappGroupInvite('https://chat.whatsapp.com/GsJHN6SEYus50ox7IIwxwE?mode=ac_t')).toBe(true)
  })

  it('should_not_treat_chats_channels_or_other_links_as_invites', () => {
    expect(isWhatsappGroupInvite('https://wa.me/996551356350')).toBe(false)
    expect(isWhatsappGroupInvite('https://whatsapp.com/channel/0029Va')).toBe(false)
    expect(isWhatsappGroupInvite('https://chat.whatsapp.com/')).toBe(false)
    expect(isWhatsappGroupInvite('http://chat.whatsapp.com/GsJHN6SEYus50ox7IIwxwE')).toBe(false)
    expect(isWhatsappGroupInvite('https://example.com/chat.whatsapp.com/abc')).toBe(false)
  })
})

describe('splitByPhone', () => {
  it('should_find_the_number_written_with_spaces_or_dashes', () => {
    expect(
      splitByPhone('Отправьте на WhatsApp +996 551 356 350, затем…', '996551356350'),
    ).toEqual([
      { kind: 'text', text: 'Отправьте на WhatsApp ' },
      { kind: 'phone', text: '+996 551 356 350' },
      { kind: 'text', text: ', затем…' },
    ])
    expect(splitByPhone('996-551-356-350', '996551356350')).toEqual([
      { kind: 'phone', text: '996-551-356-350' },
    ])
  })

  it('should_leave_text_without_the_number_whole', () => {
    expect(splitByPhone('Номер 99655135635099', '996551356350')).toEqual([
      { kind: 'text', text: 'Номер 99655135635099' },
    ])
  })
})
