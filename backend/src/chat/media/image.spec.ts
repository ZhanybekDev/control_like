import { mkdir, mkdtemp, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { sha256Of } from './hash';
import { IMAGE_MAX_EDGE, makeImage } from './image';
import { MediaError } from './media-error';

// Кодирование кадра 4000×3000 идёт около секунды на свободном процессоре, но
// рядом с другими сьютами, линтером и сборкой вылезает за 5 с по умолчанию.
jest.setTimeout(30_000);

// Шумный кадр похож на фото: однотонную заливку любой кодек сожмёт в ноль.
function noisyPhoto(width: number, height: number): sharp.Sharp {
  return sharp({
    create: {
      width,
      height,
      channels: 3,
      background: { r: 120, g: 160, b: 200 },
      noise: { type: 'gaussian', mean: 128, sigma: 40 },
    },
  });
}

describe('makeImage', () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'nod-image-'));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it('should_shrink_a_phone_photo_upright_to_webp_without_metadata', async () => {
    const input = join(dir, 'IMG_1.jpg');
    // Кадр хранится альбомным, а EXIF велит повернуть его на 90°.
    await noisyPhoto(4000, 3000)
      .jpeg({ quality: 95 })
      .withMetadata({ orientation: 6 })
      .withExif({ IFD0: { Make: 'Phone', Copyright: 'someone' } })
      .toFile(input);

    const out = join(dir, 'out');
    await mkdir(out);
    const image = await makeImage(input, out);

    const stored = await sharp(image.path).metadata();
    expect(stored.format).toBe('webp');
    expect(stored.exif).toBeUndefined();
    expect(image.height).toBe(IMAGE_MAX_EDGE);
    expect(image.width).toBe(1920);
    expect(stored.width).toBe(image.width);

    const thumb = await sharp(image.thumbPath).metadata();
    expect(Math.max(thumb.width ?? 0, thumb.height ?? 0)).toBe(480);
  });

  it('should_not_enlarge_a_small_picture', async () => {
    const input = join(dir, 'icon.png');
    await noisyPhoto(300, 200).png().toFile(input);

    const out = join(dir, 'out');
    await mkdir(out);
    const image = await makeImage(input, out);

    expect(image.width).toBe(300);
    expect(image.height).toBe(200);
  });

  // На этом держится хранение без дублей: одинаковый исходник должен дать
  // байт в байт одинаковый результат.
  it('should_turn_the_same_photo_into_the_same_bytes_every_time', async () => {
    const input = join(dir, 'IMG_2.jpg');
    await noisyPhoto(1200, 900).jpeg().toFile(input);

    const first = join(dir, 'first');
    const second = join(dir, 'second');
    await mkdir(first);
    await mkdir(second);
    const a = await makeImage(input, first);
    const b = await makeImage(input, second);

    await expect(sha256Of(a.path)).resolves.toBe(await sha256Of(b.path));
  });

  // Скриншот: крупные плоские области и резкие края — без потерь и меньше.
  it('should_keep_a_screenshot_lossless', async () => {
    const input = join(dir, 'screen.png');
    const bands = Buffer.alloc(800 * 600 * 3);
    for (let i = 0; i < bands.length; i += 3) {
      const row = Math.floor(i / 3 / 800);
      bands[i] = row % 40 < 20 ? 255 : 30;
      bands[i + 1] = 90;
      bands[i + 2] = row % 7 === 0 ? 0 : 220;
    }
    await sharp(bands, { raw: { width: 800, height: 600, channels: 3 } })
      .png()
      .toFile(input);

    const out = join(dir, 'out');
    await mkdir(out);
    const image = await makeImage(input, out);

    const stored = await sharp(image.path).raw().toBuffer();
    const original = await sharp(input).raw().toBuffer();
    expect(stored.equals(original)).toBe(true);
  });

  // Фото, вставленное из буфера обмена, приходит PNG — хранить его без
  // потерь значило бы мегабайты вместо сотен килобайт.
  it('should_compress_a_photo_that_came_as_png', async () => {
    const input = join(dir, 'pasted.png');
    await noisyPhoto(1600, 1200).png().toFile(input);

    const out = join(dir, 'out');
    await mkdir(out);
    const image = await makeImage(input, out);

    const exact = await sharp(input).webp({ lossless: true }).toBuffer();
    const { size } = await stat(image.path);
    expect(size * 2).toBeLessThan(exact.length);
  });

  it('should_explain_that_a_broken_file_is_not_a_picture', async () => {
    const input = join(dir, 'broken.jpg');
    await writeFile(input, 'not an image at all');
    await expect(makeImage(input, dir)).rejects.toBeInstanceOf(MediaError);
  });
});
