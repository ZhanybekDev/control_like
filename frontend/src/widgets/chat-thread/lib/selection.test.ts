import { describe, expect, it } from 'vitest'
import type { AttachmentView, ChatMessage } from '@/entities/chat'
import { chatAttachment, chatMessage } from '@/entities/chat/lib/test-fixtures'
import {
  forwardSource,
  hasParts,
  isPicked,
  selectedCount,
  selectedParts,
  selectWhole,
  toggleAttachment,
  toggleMessage,
  type MessageSelection,
} from './selection'

const attachment = (id: string, kind: AttachmentView['kind'] = 'image') =>
  chatAttachment({ id, kind })

const message = (id: number, over: Partial<ChatMessage> = {}) => chatMessage({ id, ...over })

const TEXT = message(1)
const ALBUM = message(2, {
  kind: 'media',
  body: 'Подпись альбома',
  attachments: [attachment('a1'), attachment('a2'), attachment('a3')],
})
const PHOTO = message(3, { kind: 'media', body: '', attachments: [attachment('p1')] })

describe('hasParts', () => {
  it('should_split_only_albums_and_file_stacks', () => {
    expect(hasParts(ALBUM)).toBe(true)
    const files = [attachment('f1', 'file'), attachment('f2', 'file')]
    expect(hasParts(message(4, { kind: 'file', attachments: files }))).toBe(true)
    expect(hasParts(PHOTO)).toBe(false)
    expect(hasParts(TEXT)).toBe(false)
    // У задачи вложения — приложение к карточке, выбирается она целиком.
    const taskPhotos = [attachment('t1'), attachment('t2')]
    expect(hasParts(message(5, { kind: 'task', attachments: taskPhotos }))).toBe(false)
  })
})

describe('toggleAttachment', () => {
  it('should_start_selection_with_just_this_photo', () => {
    const next = toggleAttachment(null, ALBUM, 'a2')
    expect(next).toEqual(new Map([[2, new Set(['a2'])]]))
    expect(isPicked(next, 2, 'a2')).toBe(true)
    expect(isPicked(next, 2, 'a1')).toBe(false)
  })

  it('should_leave_the_rest_when_one_is_unticked_from_a_whole_album', () => {
    expect(toggleAttachment(new Map([[2, null]]), ALBUM, 'a1')).toEqual(
      new Map([[2, new Set(['a2', 'a3'])]]),
    )
  })

  it('should_become_the_whole_album_once_every_photo_is_ticked', () => {
    let selection = toggleAttachment(null, ALBUM, 'a1')
    selection = toggleAttachment(selection, ALBUM, 'a2')
    selection = toggleAttachment(selection, ALBUM, 'a3')
    expect(selection).toEqual(new Map([[2, null]]))
  })

  it('should_end_selection_when_the_last_mark_is_removed', () => {
    expect(toggleAttachment(new Map([[2, new Set(['a2'])]]), ALBUM, 'a2')).toBeNull()
    const withText: MessageSelection = new Map<number, ReadonlySet<string> | null>([
      [1, null],
      [2, new Set(['a2'])],
    ])
    expect(toggleAttachment(withText, ALBUM, 'a2')).toEqual(new Map([[1, null]]))
  })
})

describe('toggleMessage / selectWhole', () => {
  it('should_take_a_partial_album_whole_and_drop_a_whole_one', () => {
    const partial: MessageSelection = new Map([[2, new Set(['a2'])]])
    expect(toggleMessage(partial, ALBUM)).toEqual(new Map([[2, null]]))
    expect(toggleMessage(new Map([[2, null]]), ALBUM)).toBeNull()
  })

  it('should_add_whole_messages_to_what_was_selected', () => {
    const partial: MessageSelection = new Map([[2, new Set(['a2'])]])
    expect(selectWhole(partial, [1, 3])).toEqual(
      new Map<number, ReadonlySet<string> | null>([
        [2, new Set(['a2'])],
        [1, null],
        [3, null],
      ]),
    )
    expect(selectWhole(null, [])).toBeNull()
  })
})

describe('what the selection bar does with it', () => {
  const selection: MessageSelection = new Map<number, ReadonlySet<string> | null>([
    [2, new Set(['a3', 'a1'])],
    [1, null],
    [3, null],
  ])
  const inThreadOrder = [TEXT, ALBUM, PHOTO]

  it('should_count_photos_of_an_album_one_by_one', () => {
    expect(selectedCount(selection, inThreadOrder)).toBe(4)
    expect(selectedCount(new Map([[2, null]]), [ALBUM])).toBe(3)
  })

  it('should_forward_whole_messages_in_thread_order_and_picked_photos_in_album_order', () => {
    expect(forwardSource(selection, inThreadOrder)).toEqual({
      messageIds: [1, 2, 3],
      parts: [{ messageId: 2, attachmentIds: ['a1', 'a3'] }],
    })
    expect(forwardSource(new Map([[1, null]]), inThreadOrder)).toEqual({ messageIds: [1] })
  })

  it('should_copy_a_partial_album_without_its_caption', () => {
    const [, album] = selectedParts(selection, inThreadOrder)
    expect(album.body).toBe('')
    expect(album.attachments.map((item) => item.id)).toEqual(['a1', 'a3'])
    expect(selectedParts(selection, inThreadOrder)).toHaveLength(3)
  })
})
