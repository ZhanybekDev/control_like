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
