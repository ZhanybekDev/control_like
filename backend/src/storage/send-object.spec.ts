import { Logger } from '@nestjs/common';
import type { Request, Response } from 'express';
import { PassThrough, Readable } from 'node:stream';
import { FILE_CSP, pipeStoredBody, sendStoredObject } from './send-object';
import type { StorageService, StoredObject } from './storage.service';

class FakeResponse extends PassThrough {
  readonly headers: Record<string, string> = {};
  statusCode = 0;

  setHeader(name: string, value: string): void {
    this.headers[name] = value;
  }

  status(code: number): this {
    this.statusCode = code;
    return this;
  }
}

const log = { logger: new Logger('spec'), label: 'файла' };

const storageWith = (object: Partial<StoredObject>) => {
  const get = jest.fn(() =>
    Promise.resolve({
      body: Readable.from([Buffer.from('байты')]),
      contentLength: 10,
      contentRange: null,
      etag: null,
      ...object,
    }),
  );
  return { storage: { get } as unknown as StorageService, get };
};

const request = (range?: string): Request =>
  ({ headers: range === undefined ? {} : { range } }) as Request;

describe('sendStoredObject', () => {
  it('отдаёт диапазон с 206 и заголовками диапазона', async () => {
    const { storage, get } = storageWith({
      contentRange: 'bytes 0-9/100',
      etag: '"abc"',
    });
    const response = new FakeResponse();

    await sendStoredObject(
      storage,
      'key',
      'video/mp4',
      request('bytes=0-9'),
      response as unknown as Response,
      'private, no-store',
      log,
    );

    expect(get).toHaveBeenCalledWith('key', 'bytes=0-9');
    expect(response.statusCode).toBe(206);
    expect(response.headers).toEqual({
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': FILE_CSP,
      'Content-Type': 'video/mp4',
      'Content-Length': '10',
      'Accept-Ranges': 'bytes',
      'Content-Range': 'bytes 0-9/100',
      ETag: '"abc"',
    });
  });

  it('неразборчивый Range игнорирует и отдаёт файл целиком', async () => {
    const { storage, get } = storageWith({});
    const response = new FakeResponse();

    await sendStoredObject(
      storage,
      'key',
      'image/jpeg',
      request('items=0-1'),
      response as unknown as Response,
      'private, no-store',
      log,
    );

    expect(get).toHaveBeenCalledWith('key', null);
    expect(response.statusCode).toBe(200);
    expect(response.headers['Content-Range']).toBeUndefined();
  });
});

describe('pipeStoredBody', () => {
  // Перемотка видео обрывает соединение — это штатный конец, не ошибка.
  it('обрыв со стороны читателя — тихий конец отдачи', async () => {
    const response = new FakeResponse();
    const error = jest.spyOn(log.logger, 'error').mockImplementation();
    const body = new Readable({ read() {} });

    const piping = pipeStoredBody(body, response as unknown as Response, log);
    response.emit('close');
    await piping;

    expect(error).not.toHaveBeenCalled();
    error.mockRestore();
  });

  it('сбой хранилища посреди отдачи логирует и обрывает ответ', async () => {
    const response = new FakeResponse();
    const error = jest.spyOn(log.logger, 'error').mockImplementation();
    const body = new Readable({
      read() {
        this.destroy(new Error('MinIO отвалился'));
      },
    });

    await pipeStoredBody(body, response as unknown as Response, log);

    expect(error).toHaveBeenCalledWith(
      'Отдача файла оборвалась',
      expect.stringContaining('MinIO отвалился'),
    );
    expect(response.destroyed).toBe(true);
    error.mockRestore();
  });
});
