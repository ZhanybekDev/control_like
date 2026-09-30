import { describe, expect, it } from 'vitest'
import type { PendingUpload } from '@/entities/chat'
import { planMessages } from './message-composer'

function ready(key: string, shape: PendingUpload['shape']): PendingUpload {
  return {
    key,
    name: `${key}.bin`,
    shape,
    previewUrl: null,
    progress: 1,
    status: 'ready',
    attachment: {
      id: `att-${key}`,
      kind: shape === 'file' ? 'file' : shape,
      status: 'ready',
      name: `${key}.bin`,
      mime: 'application/octet-stream',
      size: 1,
      width: null,
      height: null,
      durationMs: null,
      hasThumb: false,
      hasPoster: false,
      failureReason: null,
    },
    error: null,
  }
}

describe('planMessages', () => {
  it('should_send_plain_text_as_one_message_with_its_reply', () => {
    expect(planMessages('Привет', [], 9)).toEqual([{ body: 'Привет', replyToId: 9 }])
  })

  it('should_put_photos_and_files_into_separate_messages_with_the_caption_on_the_first', () => {
    const plan = planMessages('Подпись', [ready('a', 'image'), ready('b', 'file'), ready('c', 'video')], 9)
    expect(plan).toEqual([
      { body: 'Подпись', replyToId: 9, attachmentIds: ['att-a', 'att-c'] },
      { attachmentIds: ['att-b'] },
    ])
  })

  it('should_split_more_than_ten_photos_into_albums_of_ten', () => {
    const photos = Array.from({ length: 12 }, (_, index) => ready(String(index), 'image'))
    const plan = planMessages('', photos, undefined)
    expect(plan.map((item) => item.attachmentIds?.length)).toEqual([10, 2])
    expect(plan[0]).not.toHaveProperty('body')
  })
})
