/** Браузер не умеет класть картинку в буфер обмена (старый Firefox, WebView). */
export class ImageClipboardUnsupported extends Error {
  constructor() {
    super('Этот браузер не умеет копировать картинки')
    this.name = 'ImageClipboardUnsupported'
  }
}

async function toPng(url: string): Promise<Blob> {
  const response = await fetch(url, { credentials: 'include' })
  if (!response.ok) throw new Error(`Фото не загрузилось: ${response.status}`)
  const bitmap = await createImageBitmap(await response.blob())
  const canvas = document.createElement('canvas')
  canvas.width = bitmap.width
  canvas.height = bitmap.height
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Canvas 2D недоступен')
  context.drawImage(bitmap, 0, 0)
  bitmap.close()
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (png) => (png ? resolve(png) : reject(new Error('Не удалось закодировать PNG'))),
      'image/png',
    ),
  )
}

/**
 * Фото — в буфер обмена. Хранится оно в WebP, а буфер принимает картинки
 * только PNG, поэтому перекодируется. Обещание, а не готовый Blob, отдаётся
 * в `ClipboardItem` сразу: Safari разрешает запись только в пределах клика,
 * а загрузка и перекодирование его переживают.
 */
export async function copyImageToClipboard(url: string): Promise<void> {
  if (typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) {
    throw new ImageClipboardUnsupported()
  }
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': toPng(url) })])
}
