import { find } from 'linkifyjs'

// Ссылкой становится только то, что безопасно открыть: веб-адрес и почта.
// Остальные схемы (javascript:, file:, intent:) остаются текстом.
const SAFE_HREF = /^(https?:|mailto:)/i

export interface TextSegment {
  text: string
  href: string | null
}

/**
 * Текст сообщения, разрезанный на обычные куски и ссылки. Ссылку узнаёт
 * linkifyjs: адреса со схемой и без неё («t.me/ssi», «ssi.kg/docs») и почту,
 * с отсечением хвостовой пунктуации — точка в конце фразы в ссылку не входит.
 */
export function splitLinks(text: string): TextSegment[] {
  const segments: TextSegment[] = []
  let cursor = 0
  for (const link of find(text, { defaultProtocol: 'https' })) {
    if (!SAFE_HREF.test(link.href)) continue
    if (link.start > cursor) {
      segments.push({ text: text.slice(cursor, link.start), href: null })
    }
    segments.push({ text: link.value, href: link.href })
    cursor = link.end
  }
  if (cursor < text.length) segments.push({ text: text.slice(cursor), href: null })
  return segments
}
