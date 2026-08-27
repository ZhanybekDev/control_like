import type { ReactNode } from 'react'

/**
 * Показ отчёта: обычный текст или документ редактора.
 *
 * `dangerouslySetInnerHTML` здесь НЕТ и быть не должно. Отчёт пишет один
 * сотрудник, а читает руководитель — вставка чужой разметки в его страницу это
 * исполнение чужого кода в сессии человека с полными правами. Документ рисуется
 * React-элементами по белому списку узлов: текст остаётся текстом, и угловые
 * скобки внутри него доедут до читателя символами.
 *
 * Белый список здесь и на сервере (`backend/src/attendance/report-doc.ts`) —
 * один набор.
 */
type Mark = 'bold' | 'italic' | 'underline' | 'strike'

interface TextNode {
  type: 'text'
  text: string
  marks?: Mark[]
}

interface BlockNode {
  type: string
  attrs?: { level?: number }
  content?: Node[]
}

type Node = TextNode | BlockNode

const MARK_TAGS: Record<Mark, (children: ReactNode) => ReactNode> = {
  bold: (children) => <strong>{children}</strong>,
  italic: (children) => <em>{children}</em>,
  underline: (children) => <u>{children}</u>,
  strike: (children) => <s>{children}</s>,
}

function renderNodes(nodes: Node[]): ReactNode[] {
  return nodes.map((node, index) => (
    <RenderNode key={index} node={node} />
  ))
}

function RenderNode({ node }: { node: Node }): ReactNode {
  if (node.type === 'text') {
    const text = (node as TextNode).text
    const marks = (node as TextNode).marks ?? []
    // Начертания оборачивают текст по очереди: порядок не важен, важно, что
    // ничего, кроме известных четырёх, обернуть нельзя.
    return marks.reduce<ReactNode>(
      (wrapped, mark) => MARK_TAGS[mark]?.(wrapped) ?? wrapped,
      text,
    )
  }

  const block = node as BlockNode
  const children = renderNodes(block.content ?? [])

  switch (block.type) {
    case 'paragraph':
      return <p>{children}</p>
    case 'heading':
      return block.attrs?.level === 3 ? (
        <h3 className="mt-3 font-semibold">{children}</h3>
      ) : (
        <h2 className="mt-3 text-base font-semibold">{children}</h2>
      )
    case 'bulletList':
      return <ul className="list-disc pl-5">{children}</ul>
    case 'orderedList':
      return <ol className="list-decimal pl-5">{children}</ol>
    case 'listItem':
      return <li>{children}</li>
    case 'blockquote':
      return (
        <blockquote className="border-l-2 pl-3 text-muted-foreground">
          {children}
        </blockquote>
      )
    case 'hardBreak':
      return <br />
    default:
      // Неизвестный узел не рисуется вовсе. Сервер такие выбрасывает, но фронт
      // не обязан верить ответу на слово.
      return null
  }
}

export function ReportBody({
  report,
  format,
  className,
}: {
  report: string
  format: 'text' | 'doc'
  className?: string
}) {
  if (format === 'text') {
    return (
      <p className={className} style={{ whiteSpace: 'pre-wrap' }}>
        {report}
      </p>
    )
  }

  let content: Node[] = []
  try {
    const parsed: unknown = JSON.parse(report)
    if (
      typeof parsed === 'object' &&
      parsed !== null &&
      Array.isArray((parsed as { content?: unknown }).content)
    ) {
      content = (parsed as { content: Node[] }).content
    }
  } catch {
    // Битый документ в базе — показываем как есть, а не пустоту: текст
    // сотрудника важнее аккуратности вывода, и по нему видно, что случилось.
    return (
      <p className={className} style={{ whiteSpace: 'pre-wrap' }}>
        {report}
      </p>
    )
  }

  return <div className={className}>{renderNodes(content)}</div>
}
