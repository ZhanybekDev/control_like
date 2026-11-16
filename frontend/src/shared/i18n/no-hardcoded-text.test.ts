import { describe, expect, it } from 'vitest'

/**
 * Надписи интерфейса — только через переводы (ru.json / ky.json): иначе на
 * кыргызском сайте остаётся русский текст. Тест ищет кириллицу в коде вне
 * комментариев и тестов.
 *
 * Разрешённое ниже — не надписи: значения, которые хранит база (статусы
 * заданий, «Центральный аппарат»), таблицы букв, текст рассылки, который
 * копируют коллегам, и сообщения для разработчиков. Новая строка сюда — только
 * если она тоже не видна пользователю; надпись — в переводы.
 */
const ALLOWED: Record<string, readonly string[]> = {
  // Статусы заданий — значения из базы; подписи — taskStatusLabel().
  'entities/task/model/types.ts': ["'Новое'", "'В работе'", "'Выполнено'", "'Принято'"],
  'entities/task/ui/status-badge.tsx': ['Новое:', "'В работе':", 'Выполнено:', 'Принято:'],
  'entities/task/lib/permissions.ts': ["'Принято'", "'Выполнено'"],
  'entities/task/lib/is-overdue.ts': ["'Принято'"],
  'entities/task/lib/unaccepted-count.ts': ["'Принято'"],
  'features/task-status/ui/task-status-actions.tsx': ["status: 'Принято'"],
  'pages/tasks/ui/tasks-page.tsx': ["const ALL = 'Все'"],
  // Значение подразделения в базе.
  'shared/lib/pssi.ts': ["'Центральный аппарат'", "'У'", "'у'", "'О'", "'о'", "'Н'", "'н'", '[ҮүӨөҢң]'],
  'pages/org/ui/constants.ts': ["'Центральный аппарат'"],
  'shared/lib/person-name.ts': ["'уулу', 'кызы'"],
  // Названия языков пишутся на самих языках.
  'shared/i18n/config.ts': ["'Русский'", "'Кыргызча'"],
  // Транслитерация названия роли в её код.
  'features/manage-roles/ui/create-role-dialog.tsx': ["а: 'a'", "и: 'i'", "с: 's'", "ъ: ''"],
  // Текст сообщения, которое копируют и отправляют коллегам.
  'features/subscribe-reminder/ui/copy-non-subscribers-button.tsx': ['SUBSCRIBE_GREETING =', 'SUBSCRIBE_REQUEST ='],
  // Сообщения для разработчиков (инварианты, console.warn).
  'shared/ui/toast-context.ts': ['useToast:'],
  'pages/miniapp/model/session.ts': ['useMiniAppSession'],
  'widgets/org-tree/model/status.ts': ['[OrgTree]', 'предупреждение никогда'],
  'widgets/org-tree/model/build-tree.ts': ['[OrgTree]', 'Связь узла'],
  'widgets/org-tree/model/use-tree-layout.ts': ['Оргструктура: узел'],
  'widgets/org-tree/model/layout.ts': ['Оргструктура: узел'],
  'widgets/org-tree/model/use-org-tree.ts': ['[OrgTree]'],
}

/** Тестовые помощники и данные — не интерфейс. */
const SKIPPED = /(\.test\.tsx?|test-utils\.tsx|test-fixtures\.ts|\.d\.ts)$/

const CYRILLIC = /[А-Яа-яЁёҮүӨөҢң]/

const sources = import.meta.glob<string>('/src/**/*.{ts,tsx}', {
  query: '?raw',
  import: 'default',
  eager: true,
})

function codeLines(source: string): string[] {
  const withoutBlocks = source.replace(/\/\*[\s\S]*?\*\//g, (block) =>
    block.replace(/[^\n]/g, ''),
  )
  return withoutBlocks
    .split('\n')
    .map((line) => line.replace(/(^|[^:])\/\/.*$/, '$1'))
}

describe('надписи интерфейса', () => {
  it('не пишутся по-русски прямо в коде — только через переводы', () => {
    const found: string[] = []
    for (const [path, source] of Object.entries(sources)) {
      const file = path.replace(/^\/src\//, '')
      if (SKIPPED.test(file)) continue
      const allowed = ALLOWED[file] ?? []
      codeLines(source).forEach((line, index) => {
        if (!CYRILLIC.test(line)) return
        if (allowed.some((fragment) => line.includes(fragment))) return
        found.push(`${file}:${index + 1}: ${line.trim()}`)
      })
    }
    expect(found).toEqual([])
  })
})
