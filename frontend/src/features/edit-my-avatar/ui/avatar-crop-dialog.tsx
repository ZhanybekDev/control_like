import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loader2, Minus, Plus, TriangleAlert } from 'lucide-react'
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/shared/ui'

/**
 * Кадрирование аватара: круглая рамка, перетаскивание и приближение.
 *
 * Написано на canvas, а не на библиотеке: задача узкая — один квадратный кроп
 * без поворота и без свободных пропорций, — и внешняя зависимость обошлась бы
 * дороже сотни строк математики, которую всё равно пришлось бы понимать при
 * первой же правке.
 *
 * Кадр всегда покрывает рамку целиком: минимальный масштаб — `cover`, а сдвиг
 * ограничен так, чтобы за круг не выехал пустой угол. Поэтому пустых полей на
 * готовом аватаре не бывает по построению, а не по внимательности человека.
 */

// Сторона рамки на экране. Готовый кадр крупнее: на ретине аватар 64 CSS-пикселя
// занимает 128 физических, и сохранять ровно то, что видно, значило бы отдать
// мыло.
const BOX = 288
const OUTPUT = 512
const JPEG_QUALITY = 0.9
const MAX_ZOOM = 4

interface Offset {
  x: number
  y: number
}

/** Сдвиг, при котором рамка остаётся полностью закрытой изображением. */
function clampOffset(offset: Offset, drawWidth: number, drawHeight: number): Offset {
  const limitX = Math.max(0, (drawWidth - BOX) / 2)
  const limitY = Math.max(0, (drawHeight - BOX) / 2)
  return {
    x: Math.min(limitX, Math.max(-limitX, offset.x)),
    y: Math.min(limitY, Math.max(-limitY, offset.y)),
  }
}

export function AvatarCropDialog({
  file,
  open,
  onCancel,
  onCropped,
  busy = false,
}: {
  /** Выбранный файл, уже приведённый к JPEG (HEIC браузер не нарисует). */
  file: File | null
  open: boolean
  onCancel: () => void
  onCropped: (cropped: File) => void
  busy?: boolean
}) {
  const { t } = useTranslation()
  // Загруженный кадр хранится вместе с файлом, из которого получен: пока новый
  // не декодировался, показывать прежний нельзя, а гасить его отдельным
  // setState прямо в эффекте — это лишний каскадный рендер.
  const [loaded, setLoaded] = useState<{
    file: File
    img: HTMLImageElement
  } | null>(null)
  const [zoom, setZoom] = useState(1)
  const [offset, setOffset] = useState<Offset>({ x: 0, y: 0 })
  const [error, setError] = useState<string | null>(null)
  const dragRef = useRef<{ x: number; y: number } | null>(null)

  // Объектная ссылка живёт ровно столько, сколько открыт диалог: не отозвав её,
  // мы держали бы в памяти полный кадр с телефона на каждое открытие.
  useEffect(() => {
    if (!file) return
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      setLoaded({ file, img })
      setZoom(1)
      setOffset({ x: 0, y: 0 })
      setError(null)
    }
    img.onerror = () => setError('Не удалось открыть изображение.')
    img.src = url
    return () => URL.revokeObjectURL(url)
  }, [file])

  const image = loaded !== null && loaded.file === file ? loaded.img : null
  const baseScale =
    image === null ? 1 : Math.max(BOX / image.width, BOX / image.height)
  const scale = baseScale * zoom
  const drawWidth = image === null ? 0 : image.width * scale
  const drawHeight = image === null ? 0 : image.height * scale

  function move(next: Offset): void {
    setOffset(clampOffset(next, drawWidth, drawHeight))
  }

  function changeZoom(next: number): void {
    const clamped = Math.min(MAX_ZOOM, Math.max(1, next))
    setZoom(clamped)
    // Пересчитываем сдвиг тем же ограничителем: после отдаления прежний сдвиг
    // мог бы вывести край изображения внутрь рамки.
    if (image !== null) {
      const nextScale = baseScale * clamped
      setOffset((current) =>
        clampOffset(current, image.width * nextScale, image.height * nextScale),
      )
    }
  }

  function crop(): void {
    if (!image || !file) return
    const canvas = document.createElement('canvas')
    canvas.width = OUTPUT
    canvas.height = OUTPUT
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      setError('Браузер не дал холст для обрезки.')
      return
    }

    // Обратный перевод экранной рамки в координаты оригинала: сколько его
    // пикселей видно и с какой точки они начинаются.
    const visible = BOX / scale
    const sourceX = (image.width - visible) / 2 - offset.x / scale
    const sourceY = (image.height - visible) / 2 - offset.y / scale
    ctx.drawImage(
      image,
      sourceX,
      sourceY,
      visible,
      visible,
      0,
      0,
      OUTPUT,
      OUTPUT,
    )

    canvas.toBlob(
      (blob) => {
        if (!blob) {
          setError('Не удалось сохранить обрезанный кадр.')
          return
        }
        onCropped(
          new File([blob], file.name.replace(/\.[^.]+$/, '') + '.jpg', {
            type: 'image/jpeg',
          }),
        )
      },
      'image/jpeg',
      JPEG_QUALITY,
    )
  }

  return (
    <Dialog open={open} onOpenChange={(next) => (next ? undefined : onCancel())}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Обрезать фото</DialogTitle>
          <DialogDescription>
            Потяните снимок, чтобы выбрать видимую часть, и приблизьте ползунком.
            В аватар попадёт то, что внутри круга.
          </DialogDescription>
        </DialogHeader>

        {error !== null ? (
          <p className="flex items-start gap-2 text-sm text-destructive">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" />
            {error}
          </p>
        ) : null}

        <div className="flex flex-col items-center gap-4">
          <div
            className="relative touch-none overflow-hidden rounded-lg bg-muted"
            style={{ width: BOX, height: BOX }}
            onPointerDown={(event) => {
              event.currentTarget.setPointerCapture(event.pointerId)
              dragRef.current = {
                x: event.clientX - offset.x,
                y: event.clientY - offset.y,
              }
            }}
            onPointerMove={(event) => {
              const start = dragRef.current
              if (!start) return
              move({ x: event.clientX - start.x, y: event.clientY - start.y })
            }}
            onPointerUp={() => (dragRef.current = null)}
            onPointerCancel={() => (dragRef.current = null)}
            onWheel={(event) => changeZoom(zoom - event.deltaY / 500)}
          >
            {image !== null ? (
              <img
                src={image.src}
                alt=""
                aria-hidden
                draggable={false}
                className="absolute left-1/2 top-1/2 max-w-none select-none"
                style={{
                  width: drawWidth,
                  height: drawHeight,
                  transform: `translate(calc(-50% + ${offset.x}px), calc(-50% + ${offset.y}px))`,
                }}
              />
            ) : (
              <span className="flex size-full items-center justify-center">
                <Loader2 className="size-5 animate-spin" />
              </span>
            )}
            {/* Затемнение за кругом — подсказка о том, что именно попадёт в
                аватар. Клики оно не перехватывает: тянуть нужно сам снимок. */}
            <span
              aria-hidden
              className="pointer-events-none absolute inset-0 rounded-lg"
              style={{
                background:
                  'radial-gradient(circle at center, transparent 0, transparent 49.5%, rgba(0,0,0,0.55) 50%)',
              }}
            />
          </div>

          <div className="flex w-full max-w-72 items-center gap-3">
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={t('avatar.zoomOut')}
              onClick={() => changeZoom(zoom - 0.2)}
            >
              <Minus />
            </Button>
            <input
              type="range"
              aria-label={t('avatar.zoom')}
              min={1}
              max={MAX_ZOOM}
              step={0.01}
              value={zoom}
              onChange={(event) => changeZoom(Number(event.target.value))}
              className="h-1 flex-1 cursor-pointer appearance-none rounded-full bg-muted accent-primary"
            />
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={t('avatar.zoomIn')}
              onClick={() => changeZoom(zoom + 0.2)}
            >
              <Plus />
            </Button>
          </div>
        </div>

        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onCancel} disabled={busy}>
            Отмена
          </Button>
          <Button type="button" onClick={crop} disabled={image === null || busy}>
            {busy ? <Loader2 className="size-4 animate-spin" /> : null}
            Сохранить фото
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
