import { mkdtemp, readFile, readdir, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AttendanceConfig } from './attendance.config';
import { JPEG_MAGIC, MAX_PHOTO_BYTES } from './attendance.constants';
import { PhotoError, PhotoStorage } from './photo-storage';

const NOW = new Date('2026-08-17T09:12:00.000Z');
const JPEG = Buffer.concat([JPEG_MAGIC, Buffer.alloc(64)]);

const exists = async (path: string): Promise<boolean> => {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
};

describe('PhotoStorage', () => {
  let root: string;
  let storage: PhotoStorage;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'attendance-photos-'));
    storage = new PhotoStorage({ photoDir: root } as AttendanceConfig);
    await storage.ensureRoot();
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('до commit кадра на постоянном месте нет', async () => {
    const staged = await storage.stage(JPEG, NOW);

    expect(await exists(join(root, staged.relativePath))).toBe(false);
    expect(await exists(staged.tempPath)).toBe(true);
  });

  it('commit переносит кадр и убирает временный файл', async () => {
    const staged = await storage.stage(JPEG, NOW);
    const stored = await storage.commit(staged);

    expect(await readFile(join(root, stored))).toEqual(JPEG);
    expect(await exists(staged.tempPath)).toBe(false);
  });

  it('discard не оставляет сирот', async () => {
    // Двойной тап: строку не создал индекс, значит кадру на диске делать нечего.
    const staged = await storage.stage(JPEG, NOW);
    await storage.discard(staged);

    expect(await exists(staged.tempPath)).toBe(false);
    expect(await exists(join(root, staged.relativePath))).toBe(false);
  });

  it('путь содержит дату и уникален', async () => {
    const first = await storage.stage(JPEG, NOW);
    const second = await storage.stage(JPEG, NOW);

    expect(first.relativePath.startsWith('2026/08/17/')).toBe(true);
    expect(first.relativePath).not.toBe(second.relativePath);
  });

  // По UTC это ещё 26 августа, по Бишкеку — уже 27-е. Каталог обязан совпадать
  // с `workDate` смены, иначе ранние отметки лягут в папку вчерашнего дня и
  // ручной разбор архива на диске будет врать.
  it('каталог — день смены в зоне приложения, а не по UTC', async () => {
    const earlyMorning = new Date('2026-08-26T23:30:00.000Z');

    const staged = await storage.stage(JPEG, earlyMorning);

    expect(staged.relativePath.startsWith('2026/08/27/')).toBe(true);
  });

  it('отвергает не-JPEG', async () => {
    // content-type выставляет клиент, подпись формата — нет.
    await expect(
      storage.stage(Buffer.from('GIF89a и дальше'), NOW),
    ).rejects.toBeInstanceOf(PhotoError);
  });

  it('отвергает пустой и слишком большой кадр', async () => {
    await expect(storage.stage(Buffer.alloc(0), NOW)).rejects.toBeInstanceOf(
      PhotoError,
    );
    const huge = Buffer.concat([JPEG_MAGIC, Buffer.alloc(MAX_PHOTO_BYTES)]);
    await expect(storage.stage(huge, NOW)).rejects.toBeInstanceOf(PhotoError);
  });

  it('отвергнутый кадр не оставляет файлов в хранилище', async () => {
    await expect(
      storage.stage(Buffer.from('не jpeg'), NOW),
    ).rejects.toBeInstanceOf(PhotoError);

    expect(await readdir(root)).toEqual([]);
  });

  it.each([
    '../../../../etc/passwd',
    '2026/08/17/../../../../etc/passwd',
    '/etc/passwd',
    '',
  ])('не отдаёт путь за пределами хранилища: %s', (attack) => {
    expect(() => storage.resolvePath(attack)).toThrow(PhotoError);
  });

  it('отдаёт путь внутри хранилища', async () => {
    const staged = await storage.stage(JPEG, NOW);
    const stored = await storage.commit(staged);

    expect(storage.resolvePath(stored)).toBe(join(root, stored));
  });
});
