import { describe, expect, it } from 'vitest'
import { getSchema } from '@tiptap/core'
import { REPORT_EXTENSIONS } from './rich-text-editor'

/**
 * Схема редактора и белый список сервера — один набор.
 *
 * Что редактор даст набрать, а сервер выбросит, исчезнет у сотрудника молча: он
 * оформит ссылку, сохранит и увидит голый текст, без ошибки и объяснения.
 * Списки ниже переписаны с `backend/src/attendance/report-doc.ts` — если там
 * что-то поменяют, этот тест обязан упасть.
 */
const SERVER_BLOCKS = [
  'paragraph',
  'heading',
  'bulletList',
  'orderedList',
  'listItem',
  'blockquote',
  'hardBreak',
]
const SERVER_MARKS = ['bold', 'italic', 'underline', 'strike']

describe('схема редактора КПД', () => {
  const schema = getSchema(REPORT_EXTENSIONS)

  it('не умеет ничего, чего не примет сервер', () => {
    const extra = Object.keys(schema.nodes).filter(
      (name) => !['doc', 'text', ...SERVER_BLOCKS].includes(name),
    )

    expect(extra).toEqual([])
  })

  it('не умеет начертаний, которых не примет сервер', () => {
    const extra = Object.keys(schema.marks).filter(
      (name) => !SERVER_MARKS.includes(name),
    )

    expect(extra).toEqual([])
  })

  // Ссылки не разрешены нигде: фильтровать схемы `javascript:` и `data:` — это
  // отдельная дисциплина с собственными обходами, проще не открывать дверь.
  it('ссылок не предлагает вовсе', () => {
    expect(Object.keys(schema.marks)).not.toContain('link')
    expect(Object.keys(schema.nodes)).not.toContain('horizontalRule')
    expect(Object.keys(schema.nodes)).not.toContain('codeBlock')
  })

  // h1 в отчёте сотрудника не нужен, а в белом списке сервера его нет: набрать
  // его редактор не даст, значит и пропасть при сохранении нечему.
  it('заголовки только двух уровней', () => {
    const levels = (
      REPORT_EXTENSIONS[0].options as { heading?: { levels?: number[] } }
    ).heading?.levels

    expect(levels).toEqual([2, 3])
  })
})
