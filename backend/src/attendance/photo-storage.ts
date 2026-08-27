import { Injectable, Logger } from '@nestjs/common';
import { mkdir, rename, unlink, writeFile } from 'node:fs/promises';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { randomUUID } from 'node:crypto';
import { AttendanceConfig } from './attendance.config';
import { JPEG_MAGIC, MAX_PHOTO_BYTES } from './attendance.constants';
import { workDateOf } from './work-date';

export class PhotoError extends Error {}

export interface StagedPhoto {
  relativePath: string;
  tempPath: string;
}

/**
 * Кадры на диске.
 *
 * Файл сначала пишется под временным именем и переносится на постоянное место только
 * после того, как строка смены реально создана. Иначе двойной тап — самый частый
 * сценарий — оставлял бы на диске кадр, на который никто уже не сошлётся: строку не
 * создал частичный уникальный индекс, а файл остался бы навсегда.
 */
@Injectable()
export class PhotoStorage {
  private readonly logger = new Logger(PhotoStorage.name);

  constructor(private readonly config: AttendanceConfig) {}

  get root(): string {
    return resolve(this.config.photoDir);
  }

  /** Каталог создаётся при старте модуля; ошибка возвращается вызывающему, чтобы
   *  учёт ответил 503, а остальное приложение продолжило работать. */
  async ensureRoot(): Promise<void> {
    await mkdir(this.root, { recursive: true });
  }

  async stage(data: Buffer, now: Date): Promise<StagedPhoto> {
    if (data.length === 0) {
      throw new PhotoError('Кадр пустой');
    }
    if (data.length > MAX_PHOTO_BYTES) {
      throw new PhotoError(
        `Кадр больше ${Math.floor(MAX_PHOTO_BYTES / 1024 / 1024)} МБ`,
      );
    }
    if (!data.subarray(0, JPEG_MAGIC.length).equals(JPEG_MAGIC)) {
      // content-type выставляет клиент, подпись формата — нет.
      throw new PhotoError('Кадр не является JPEG');
    }

    const relativePath = this.buildRelativePath(now);
    const target = join(this.root, relativePath);
    await mkdir(dirname(target), { recursive: true });

    const tempPath = `${target}.part`;
    await writeFile(tempPath, data);
    return { relativePath, tempPath };
  }

  /** Перенос в пределах одного каталога — атомарный rename, не копирование. */
  async commit(staged: StagedPhoto): Promise<string> {
    await rename(staged.tempPath, join(this.root, staged.relativePath));
    return staged.relativePath;
  }

  async discard(staged: StagedPhoto): Promise<void> {
    try {
      await unlink(staged.tempPath);
    } catch (cause) {
      // Единственный случай, когда временный файл переживает откат: сообщаем и живём
      // дальше — отметка сотрудника важнее одного осиротевшего кадра.
      this.logger.warn(
        `Не удалось удалить временный кадр ${staged.tempPath}: ${String(cause)}`,
      );
    }
  }

  /** Удалить кадр удалённой смены. Отсутствующий файл — не ошибка: цель достигнута. */
  async deleteByRelativePath(relativePath: string): Promise<void> {
    try {
      await unlink(this.resolvePath(relativePath));
    } catch (cause) {
      if (cause instanceof PhotoError) {
        this.logger.warn(`Не удаляю кадр вне хранилища: ${relativePath}`);
        return;
      }
      const code = (cause as { code?: string }).code;
      if (code === 'ENOENT') return;
      this.logger.warn(
        `Не удалось удалить кадр ${relativePath}: ${String(cause)}`,
      );
    }
  }

  /** Абсолютный путь к кадру с защитой от выхода за корень хранилища. */
  resolvePath(relativePath: string): string {
    const candidate = resolve(this.root, relativePath);
    const inside = relative(this.root, candidate);
    if (
      inside === '' ||
      inside.startsWith('..') ||
      inside.startsWith(`${sep}`)
    ) {
      throw new PhotoError(
        `Путь к кадру выходит за пределы хранилища: ${relativePath}`,
      );
    }
    return candidate;
  }

  /**
   * Каталог — день смены в зоне приложения, тот же `workDate`, что и в строке.
   * По UTC отметка раньше шести утра по Бишкеку легла бы в папку вчерашнего
   * дня, и ручной разбор архива на диске вводил бы в заблуждение.
   */
  private buildRelativePath(now: Date): string {
    return `${workDateOf(now).replaceAll('-', '/')}/${randomUUID()}.jpg`;
  }
}
