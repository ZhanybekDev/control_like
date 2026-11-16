import { i18next } from '@/shared/i18n'

/** Браузер не умеет класть картинку в буфер обмена (старый Firefox, WebView). */
export class ImageClipboardUnsupported extends Error {
  constructor() {
    super(i18next.t('chat.copyImage.unsupported'))
    this.name = 'ImageClipboardUnsupported'
  }
}

async function toPng(url: string): Promise<Blob> {
  const response = await fetch(url, { credentials: 'include' })
  if (!response.ok) throw new Error(i18next.t('chat.copyImage.fetchFailed', { status: response.status }))
  const bitmap = await createImageBitmap(await response.blob())
  const canvas = document.createElement('canvas')
  canvas.width = bitmap.width
  canvas.height = bitmap.height
  const context = canvas.getContext('2d')
  if (!context) throw new Error(i18next.t('chat.copyImage.noCanvas'))
  context.drawImage(bitmap, 0, 0)
  bitmap.close()
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (png) => (png ? resolve(png) : reject(new Error(i18next.t('chat.copyImage.encodeFailed')))),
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
