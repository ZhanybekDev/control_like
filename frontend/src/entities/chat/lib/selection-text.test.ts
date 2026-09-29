import { describe, expect, it } from 'vitest'
import { i18next, INTL_LOCALES } from '@/shared/i18n'
import type { ChatMessage } from '../model/types'
import { selectionText } from './content'
import { chatMessage } from './test-fixtures'

const t = i18next.getFixedT('ru')
const cabinets = new Map([
  [1, { id: 1, number: '1', name: 'Приёмная' }],
  [3, { id: 3, number: '3', name: 'Бухгалтерия' }],
])

const message = (over: Partial<ChatMessage>) =>
  chatMessage({ roomId: 7, body: '', createdAt: '2026-09-29T08:05:00.000Z', ...over })

describe('selectionText', () => {
  it('should_copy_one_message_as_is', () => {
    expect(selectionText([message({ body: 'Счёт готов' })], t, INTL_LOCALES.ru, cabinets)).toBe(
      'Счёт готов',
    )
  })

  it('should_sign_each_of_several_with_author_cabinet_and_time', () => {
    const text = selectionText(
      [
        message({ body: 'Счёт готов' }),
        message({
          id: 2,
          body: 'Спасибо',
          author: { userId: 8, name: 'Осмонова Айгуль', accountId: 8, hasAvatar: false },
          authorCabinetId: 3,
          createdAt: '2026-09-29T08:07:00.000Z',
        }),
      ],
      t,
      INTL_LOCALES.ru,
      cabinets,
    )
    expect(text).toBe(
      'Асанов Бакыт · каб. 1, 29.09.2026, 14:05\nСчёт готов\n\n' +
        'Осмонова Айгуль · каб. 3, 29.09.2026, 14:07\nСпасибо',
    )
  })

  it('should_name_a_photo_without_caption', () => {
    const photo = message({
      kind: 'media',
      attachments: [
        {
          id: 'a1',
          kind: 'image',
          status: 'ready',
          name: 'photo.webp',
          mime: 'image/webp',
          size: 1,
          width: 10,
          height: 10,
          durationMs: null,
          hasThumb: true,
          hasPoster: false,
          failureReason: null,
        },
      ],
    })
    expect(selectionText([photo], t, INTL_LOCALES.ru, cabinets)).toBe('📷 Фото')
  })
})
