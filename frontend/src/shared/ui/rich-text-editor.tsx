import { EditorContent, useEditor, type Editor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import {
  Bold,
  Heading2,
  Heading3,
  Italic,
  List,
  ListOrdered,
  Quote,
  Strikethrough,
  Underline,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/shared/lib'

/**
 * Поле КПД с форматированием.
 *
 * СХЕМА НАСТРОЕНА РОВНО ПОД БЕЛЫЙ СПИСОК СЕРВЕРА
 * (`backend/src/kpd/report-doc.ts`). `StarterKit` умеет больше: ссылки,
 * код, горизонтальные линии, заголовки шести уровней. Всё лишнее выключено, и
 * это не вкусовщина: что редактор даст набрать, а сервер выбросит, исчезнет у
 * сотрудника молча — он оформит ссылку, сохранит и увидит голый текст, без
 * ошибки и объяснения. Пропавшее хуже запрещённого.
 *
 * Компонент грузится лениво тем, кто открыл его на правку, — ProseMirror не
 * должен приезжать человеку, который просто читает свои отчёты.
 */
/**
 * Схема редактора — ровно белый список сервера.
 *
 * Вынесена отдельно, чтобы её можно было проверить как данные, не поднимая
 * редактор: ProseMirror в jsdom требует DOM-API, которых там нет, а расхождение
 * наборов ловится и без отрисовки.
 */
export const REPORT_EXTENSIONS = [
  StarterKit.configure({
    link: false,
    code: false,
    codeBlock: false,
    horizontalRule: false,
    heading: { levels: [2, 3] },
  }),
]

export function RichTextEditor({
  value,
  onChange,
  ariaLabel,
  autoFocus = false,
}: {
  /** Документ редактора; пустая строка — начать с чистого листа. */
  value: string
  onChange: (doc: string) => void
  ariaLabel: string
  /**
   * Поставить курсор в конец текста сразу после появления редактора.
   *
   * Нужно там, где редактор и есть цель открытия — в диалоге «Написать КПД»:
   * человек нажал кнопку, чтобы писать, и лишний клик по полю тут ничего не
   * решает. На странице, где редактор лишь часть экрана, фокус не отбирают.
   */
  autoFocus?: boolean
}) {
  const { t } = useTranslation()
  const editor = useEditor({
    extensions: REPORT_EXTENSIONS,
    content: parseDoc(value),
    autofocus: autoFocus ? 'end' : false,
    editorProps: {
      attributes: {
        'aria-label': ariaLabel,
        role: 'textbox',
        'aria-multiline': 'true',
        class:
          'min-h-64 w-full rounded-b-md border border-t-0 bg-transparent px-3 py-2 text-sm outline-none [&_h2]:mt-3 [&_h2]:text-base [&_h2]:font-semibold [&_h3]:mt-3 [&_h3]:font-semibold [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_blockquote]:border-l-2 [&_blockquote]:pl-3',
      },
    },
    onUpdate: ({ editor: current }) => {
      onChange(JSON.stringify(current.getJSON()))
    },
  })

  if (!editor) return null

  return (
    <div>
      <div className="flex flex-wrap gap-1 rounded-t-md border bg-muted/40 p-1">
        <Tool
          editor={editor}
          label={t('ui.editor.bold')}
          active={editor.isActive('bold')}
          onClick={() => editor.chain().focus().toggleBold().run()}
        >
          <Bold className="size-4" />
        </Tool>
        <Tool
          editor={editor}
          label={t('ui.editor.italic')}
          active={editor.isActive('italic')}
          onClick={() => editor.chain().focus().toggleItalic().run()}
        >
          <Italic className="size-4" />
        </Tool>
        <Tool
          editor={editor}
          label={t('ui.editor.underline')}
          active={editor.isActive('underline')}
          onClick={() => editor.chain().focus().toggleUnderline().run()}
        >
          <Underline className="size-4" />
        </Tool>
        <Tool
          editor={editor}
          label={t('ui.editor.strike')}
          active={editor.isActive('strike')}
          onClick={() => editor.chain().focus().toggleStrike().run()}
        >
          <Strikethrough className="size-4" />
        </Tool>
        <Tool
          editor={editor}
          label={t('ui.editor.heading')}
          active={editor.isActive('heading', { level: 2 })}
          onClick={() =>
            editor.chain().focus().toggleHeading({ level: 2 }).run()
          }
        >
          <Heading2 className="size-4" />
        </Tool>
        <Tool
          editor={editor}
          label={t('ui.editor.subheading')}
          active={editor.isActive('heading', { level: 3 })}
          onClick={() =>
            editor.chain().focus().toggleHeading({ level: 3 }).run()
          }
        >
          <Heading3 className="size-4" />
        </Tool>
        <Tool
          editor={editor}
          label={t('ui.editor.bulletList')}
          active={editor.isActive('bulletList')}
          onClick={() => editor.chain().focus().toggleBulletList().run()}
        >
          <List className="size-4" />
        </Tool>
        <Tool
          editor={editor}
          label={t('ui.editor.orderedList')}
          active={editor.isActive('orderedList')}
          onClick={() => editor.chain().focus().toggleOrderedList().run()}
        >
          <ListOrdered className="size-4" />
        </Tool>
        <Tool
          editor={editor}
          label={t('ui.editor.quote')}
          active={editor.isActive('blockquote')}
          onClick={() => editor.chain().focus().toggleBlockquote().run()}
        >
          <Quote className="size-4" />
        </Tool>
      </div>
      <EditorContent editor={editor} />
    </div>
  )
}

function Tool({
  label,
  active,
  onClick,
  children,
}: {
  editor: Editor
  label: string
  active: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={active}
      title={label}
      onClick={onClick}
      className={cn(
        'rounded p-1.5 hover:bg-muted',
        active && 'bg-muted text-foreground',
      )}
    >
      {children}
    </button>
  )
}

/** Документ из базы или пустой лист. Битый JSON не должен ронять редактор. */
function parseDoc(value: string): object | undefined {
  if (value === '') return undefined
  try {
    return JSON.parse(value) as object
  } catch {
    return undefined
  }
}
