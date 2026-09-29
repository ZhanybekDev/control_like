// Client-side preparation of any picked image before upload: iPhone HEIC is
// decoded, everything is downscaled and re-encoded as a small JPEG.
//
// Shared by the employee avatar editor and the public CV questionnaire — both
// post to endpoints that cap the stored image at 3 MB, and both would otherwise
// reject a modern phone photo straight from the camera roll.

// The picked file is always converted to a small JPEG before upload, so this
// only guards against absurdly large inputs (before any processing).
export const MAX_IMAGE_INPUT_BYTES = 30 * 1024 * 1024

// Longest edge and JPEG quality of the stored image after downscaling.
const IMAGE_MAX_EDGE = 1024
const IMAGE_JPEG_QUALITY = 0.85

export function isHeic(file: File): boolean {
  return (
    /\.(heic|heif)$/i.test(file.name) ||
    file.type === 'image/heic' ||
    file.type === 'image/heif'
  )
}

// Draws a blob onto a canvas capped at IMAGE_MAX_EDGE and re-encodes it as JPEG,
// keeping stored images small and in a universally displayable format.
async function downscaleToJpeg(blob: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(blob)
  const scale = Math.min(
    1,
    IMAGE_MAX_EDGE / Math.max(bitmap.width, bitmap.height),
  )
  const width = Math.max(1, Math.round(bitmap.width * scale))
  const height = Math.max(1, Math.round(bitmap.height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('canvas 2d context unavailable')
  ctx.drawImage(bitmap, 0, 0, width, height)
  bitmap.close()
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (out) => (out ? resolve(out) : reject(new Error('encode failed'))),
      'image/jpeg',
      IMAGE_JPEG_QUALITY,
    )
  })
}

// Prepares any picked image (including iPhone HEIC) as a small JPEG File ready
// to upload. HEIC can't be drawn by the browser, so it's converted first via a
// lazy-loaded decoder; the result is then downscaled like any other image.
export async function prepareImageForUpload(
  file: File,
  fallbackName = 'photo',
): Promise<File> {
  let source: Blob = file
  if (isHeic(file)) {
    const { default: heic2any } = await import('heic2any')
    const converted = await heic2any({
      blob: file,
      toType: 'image/jpeg',
      quality: 0.9,
    })
    source = Array.isArray(converted) ? converted[0] : converted
  }
  const jpeg = await downscaleToJpeg(source)
  const baseName = file.name.replace(/\.[^.]+$/, '') || fallbackName
  return new File([jpeg], `${baseName}.jpg`, { type: 'image/jpeg' })
}

// Полный размер HEIC → JPEG: для чата, где фото должно остаться фото, а не
// превью. Браузер HEIC не рисует, а сервер (sharp из npm) его не читает.
const HEIC_TO_JPEG_QUALITY = 0.9

export async function convertHeicToJpeg(file: File): Promise<File> {
  const { default: heic2any } = await import('heic2any')
  const converted = await heic2any({
    blob: file,
    toType: 'image/jpeg',
    quality: HEIC_TO_JPEG_QUALITY,
  })
  const blob = Array.isArray(converted) ? converted[0] : converted
  const base = file.name.replace(/\.(heic|heif)$/i, '') || 'photo'
  return new File([blob], `${base}.jpg`, { type: 'image/jpeg' })
}

// Чат: длинная сторона — как у сервера (дальше он всё равно не хранит), а
// сжатие — до загрузки: скриншот или фото из буфера обмена приходит PNG по
// 10–15 МБ, и столько же ушло бы в сеть.
const CHAT_IMAGE_MAX_EDGE = 2560
const CHAT_IMAGE_QUALITY = 0.9
// Мелкое не трогаем: небольшой скриншот сервер сохранит без потерь.
const CHAT_COMPRESS_FROM_BYTES = 1024 * 1024
// WebP уже сжат, GIF и WebP бывают анимацией — их отдаём как есть.
const CHAT_COMPRESSIBLE_TYPES = new Set(['image/png', 'image/jpeg', 'image/bmp'])
// APNG объявляет анимацию чанком acTL до первых данных картинки.
const APNG_HEADER_BYTES = 4096
const ALPHA_SAMPLE_EDGE = 64

async function isAnimatedPng(file: File): Promise<boolean> {
  if (file.type !== 'image/png') return false
  const head = new Uint8Array(await file.slice(0, APNG_HEADER_BYTES).arrayBuffer())
  return new TextDecoder('latin1').decode(head).includes('acTL')
}

function encodeCanvas(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob> {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (out) => (out ? resolve(out) : reject(new Error('encode failed'))),
      type,
      quality,
    )
  })
}

// Прозрачность — по уменьшенной копии: весь кадр в 2560 px читать незачем.
function hasTransparency(bitmap: ImageBitmap): boolean {
  const canvas = document.createElement('canvas')
  canvas.width = ALPHA_SAMPLE_EDGE
  canvas.height = ALPHA_SAMPLE_EDGE
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('canvas 2d context unavailable')
  ctx.drawImage(bitmap, 0, 0, ALPHA_SAMPLE_EDGE, ALPHA_SAMPLE_EDGE)
  const { data } = ctx.getImageData(0, 0, ALPHA_SAMPLE_EDGE, ALPHA_SAMPLE_EDGE)
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] < 255) return true
  }
  return false
}

/**
 * Картинка для чата перед загрузкой: не больше 2560 px и в WebP (прозрачность
 * сохраняется). Safari WebP в canvas не кодирует — там JPEG на белом фоне, а
 * картинка с прозрачностью остаётся PNG. Результат берётся, только если он
 * меньше исходника; мелкое, анимация и уже сжатые форматы уходят как есть.
 */
export async function compressImageForChat(file: File): Promise<File> {
  if (!CHAT_COMPRESSIBLE_TYPES.has(file.type) || (await isAnimatedPng(file))) return file
  const bitmap = await createImageBitmap(file)
  try {
    const longest = Math.max(bitmap.width, bitmap.height)
    if (file.size < CHAT_COMPRESS_FROM_BYTES && longest <= CHAT_IMAGE_MAX_EDGE) return file
    const scale = Math.min(1, CHAT_IMAGE_MAX_EDGE / longest)
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(bitmap.width * scale))
    canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('canvas 2d context unavailable')
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)

    let blob = await encodeCanvas(canvas, 'image/webp', CHAT_IMAGE_QUALITY)
    if (blob.type !== 'image/webp' && !(file.type === 'image/png' && hasTransparency(bitmap))) {
      ctx.globalCompositeOperation = 'destination-over'
      ctx.fillStyle = '#fff'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      blob = await encodeCanvas(canvas, 'image/jpeg', CHAT_IMAGE_QUALITY)
    }
    if (blob.size >= file.size) return file
    const extension = blob.type === 'image/webp' ? 'webp' : blob.type === 'image/jpeg' ? 'jpg' : 'png'
    const base = file.name.replace(/\.[^.]+$/, '') || 'image'
    return new File([blob], `${base}.${extension}`, { type: blob.type })
  } finally {
    bitmap.close()
  }
}
