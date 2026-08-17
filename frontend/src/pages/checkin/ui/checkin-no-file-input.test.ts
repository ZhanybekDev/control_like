import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * Ключевое требование: сфотографироваться можно только в моменте.
 *
 * Это исполняемый тест, а не обещание в документации — любая попытка добавить файловое
 * поле, drag-and-drop или вставку из буфера на страницу отметки сломает сборку.
 *
 * Проверяются исходники, а не отрендеренное дерево: собранной разметки на этапе теста
 * нет, а рендерить всё дерево ради регекспа хрупко.
 */
const PAGE_DIR = join(process.cwd(), 'src/pages/checkin')

const FORBIDDEN: { label: string; pattern: RegExp }[] = [
  { label: 'файловое поле', pattern: /type\s*=\s*["'{]?\s*["']?file/i },
  { label: 'атрибут capture', pattern: /\bcapture\s*[=:]/i },
  { label: 'drag-and-drop', pattern: /\bon(Drop|DragOver|DragEnter)\b|["']drop["']/i },
  { label: 'вставка из буфера', pattern: /\bonPaste\b|["']paste["']/i },
  { label: 'выбор файла через API', pattern: /showOpenFilePicker|webkitdirectory|DataTransferItem/i },
  { label: 'чтение файла', pattern: /\bnew\s+FileReader\b/i },
]

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const full = join(dir, entry)
    if (statSync(full).isDirectory()) return sourceFiles(full)
    return /\.tsx?$/.test(entry) && !entry.includes('.test.') ? [full] : []
  })
}

describe('страница отметки: нет способа приложить готовый файл', () => {
  const files = sourceFiles(PAGE_DIR)

  it('исходники страницы найдены', () => {
    expect(files.length).toBeGreaterThan(0)
  })

  it.each(FORBIDDEN)('нет: $label', ({ pattern }) => {
    const offenders = files.filter((file) => pattern.test(readFileSync(file, 'utf8')))
    expect(offenders).toEqual([])
  })

  it('кадр берётся из живого видеопотока', () => {
    const source = readFileSync(join(PAGE_DIR, 'ui/use-camera.ts'), 'utf8')
    expect(source).toContain('navigator.mediaDevices.getUserMedia')
    expect(source).toContain("facingMode: 'user'")
    expect(source).toContain('drawImage')
    expect(source).toContain('toBlob')
  })

  it('камера работает на iOS и на десктопе', () => {
    // playsInline обязателен для iOS, иначе видео уходит в полный экран.
    // `exact` в facingMode роняет десктопный Telegram с OverconstrainedError.
    const page = readFileSync(join(PAGE_DIR, 'ui/checkin-page.tsx'), 'utf8')
    const camera = readFileSync(join(PAGE_DIR, 'ui/use-camera.ts'), 'utf8')
    expect(page).toContain('playsInline')
    expect(page).toContain('muted')
    // Ищем именно ограничение `exact: ...`, а не слово в комментарии, который как раз
    // объясняет, почему его тут быть не должно.
    expect(camera).not.toMatch(/\bexact\s*:/)
    expect(camera).toContain('track.stop()')
  })

  it('геопозиция не запрашивается вовсе', () => {
    // По решению пользователя местоположение не собирается: значит в исходниках страницы
    // не должно остаться ни обращения к geolocation, ни отправки координат.
    const sources = sourceFiles(PAGE_DIR)
      .map((file) => readFileSync(file, 'utf8'))
      .join('\n')

    expect(sources).not.toContain('navigator.geolocation')
    expect(sources).not.toMatch(/\blat\b\s*[:=]/)
  })

  it('оформление берёт цвета из темы Telegram', () => {
    const page = readFileSync(join(PAGE_DIR, 'ui/checkin-page.tsx'), 'utf8')
    expect(page).toContain('--tg-theme-bg-color')
    expect(page).toContain('--tg-theme-button-color')
  })
})
