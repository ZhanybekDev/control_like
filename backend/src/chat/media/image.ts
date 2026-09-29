import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import { IMAGE_EXTENSION } from './formats';
import { MediaError } from './media-error';

/**
 * Длинная сторона фото в чате. Больше экран не покажет, а снимок телефона
 * 4032×3024 весит в JPEG мегабайты. Кому нужен оригинал без потерь,
 * отправляет его файлом.
 */
export const IMAGE_MAX_EDGE = 2560;
const PHOTO_QUALITY = 82;
const ENCODE_EFFORT = 4;
const THUMB_EDGE = 480;
const THUMB_QUALITY = 75;

// GIF — графика и анимация: пережатая с потерями, она плывёт на тексте и
// тонких линиях. Её WebP хранит без потерь и всё равно меньше GIF.
const LOSSLESS_FORMATS = new Set(['gif']);
// PNG бывает и скриншотом, и фото: из буфера обмена браузер отдаёт любую
// картинку в PNG, и снимок весит 10–15 МБ. Без потерь хранится, пока сжатие с
// потерями не выигрывает хотя бы вдвое, — графике так остаются чёткие края,
// а фото, вставленное как PNG, не хранится мегабайтами.
const LOSSY_ADVANTAGE = 2;

export interface MadeImage {
  path: string;
  thumbPath: string;
  width: number;
  height: number;
}

/**
 * Фото для хранения: WebP не больше `IMAGE_MAX_EDGE`, уже повёрнутый по EXIF.
 * Метаданные не переносятся (sharp пишет их только по явной просьбе), так что
 * GPS и модель телефона из снимка до хранилища не доходят. Анимация
 * сохраняется.
 */
export async function makeImage(
  input: string,
  dir: string,
): Promise<MadeImage> {
  let metadata: sharp.Metadata;
  try {
    metadata = await sharp(input).metadata();
  } catch (error) {
    throw new MediaError('Это не изображение или файл повреждён', {
      cause: error,
    });
  }
  if (!metadata.width || !metadata.height || !metadata.format) {
    throw new MediaError('Не удалось прочитать размеры изображения');
  }

  const animated = (metadata.pages ?? 1) > 1;
  const path = join(dir, `image${IMAGE_EXTENSION}`);
  const resized = () =>
    sharp(input, { animated, autoOrient: !animated }).resize({
      width: IMAGE_MAX_EDGE,
      height: IMAGE_MAX_EDGE,
      fit: 'inside',
      withoutEnlargement: true,
    });
  const lossless = () =>
    resized().webp({ lossless: true, effort: ENCODE_EFFORT }).toBuffer();
  const lossy = () =>
    resized()
      .webp({
        quality: PHOTO_QUALITY,
        effort: ENCODE_EFFORT,
        smartSubsample: true,
      })
      .toBuffer();
  try {
    let encoded: Buffer;
    if (animated || LOSSLESS_FORMATS.has(metadata.format)) {
      encoded = await lossless();
    } else if (metadata.format === 'png') {
      const [exact, compact] = await Promise.all([lossless(), lossy()]);
      encoded =
        compact.length * LOSSY_ADVANTAGE < exact.length ? compact : exact;
    } else {
      encoded = await lossy();
    }
    await writeFile(path, encoded);
  } catch (error) {
    throw new MediaError(
      'Изображение не удалось пережать — отправьте его файлом',
      { cause: error },
    );
  }

  const made = await sharp(path).metadata();
  if (!made.width || !made.height) {
    throw new MediaError('Не удалось прочитать размеры изображения');
  }

  const thumbPath = join(dir, 'thumb.webp');
  await sharp(path)
    .resize({
      width: THUMB_EDGE,
      height: THUMB_EDGE,
      fit: 'inside',
      withoutEnlargement: true,
    })
    .webp({ quality: THUMB_QUALITY })
    .toFile(thumbPath);

  return {
    path,
    thumbPath,
    width: made.width,
    // У анимации `height` — высота всех кадров стопкой, кадр — `pageHeight`.
    height: made.pageHeight ?? made.height,
  };
}
