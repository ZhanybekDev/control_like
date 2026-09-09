/**
 * Отчёт и документ редактора — перевод в обе стороны.
 *
 * Живёт в сущности, а не рядом с одним экраном: КПД пишут в разделе «Мой КПД» и
 * в диалоге на Главной, и две копии этих функций разошлись бы на первой правке.
 */

/** Старый текстовый отчёт как документ из абзацев — чтобы его можно было править. */
export function textToDoc(text: string): string {
  if (text.trim() === '') return ''
  return JSON.stringify({
    type: 'doc',
    content: text.split(/\n+/).map((line) => ({
      type: 'paragraph',
      content: line === '' ? [] : [{ type: 'text', text: line }],
    })),
  })
}

/**
 * Текст внутри документа.
 *
 * Длину меряем по нему, а не по объёму разметки: пустой абзац весит десятки
 * символов и прошёл бы проверку минимальной длины, ничего не сказав читателю.
 * Это зеркало `reportDocText` на сервере — решает всё равно он.
 */
export function docText(doc: string): string {
  if (doc === '') return ''
  try {
    const parsed: unknown = JSON.parse(doc)
    const parts: string[] = []
    const walk = (node: unknown): void => {
      if (typeof node !== 'object' || node === null) return
      const record = node as { text?: unknown; content?: unknown }
      if (typeof record.text === 'string') parts.push(record.text)
      if (Array.isArray(record.content)) record.content.forEach(walk)
    }
    walk(parsed)
    // Склейка без разделителей — счёт заведомо НЕ БОЛЬШЕ серверного: тот
    // добавляет перевод строки между блоками. Ошибаться здесь можно только в
    // эту сторону: кнопка загорится чуть позже, чем сервер готов принять, но
    // никогда не пообещает того, в чём он откажет. Через пробел было наоборот —
    // абзац из двух кусков с разным начертанием давал лишний символ.
    return parts.join('').trim()
  } catch {
    return doc.trim()
  }
}
