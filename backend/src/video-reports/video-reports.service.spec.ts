import {
  ConflictException,
  HttpException,
  Logger,
  ForbiddenException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { existsSync } from 'node:fs';
import type { DataSource } from 'typeorm';
import type { Account } from '../accounts/entities/account.entity';
import { probe, run, type ProbeResult } from '../chat/media/ffmpeg';
import { MediaError, MediaTimeoutError } from '../chat/media/media-error';
import type { KpdService } from '../kpd/kpd.service';
import type { StorageService } from '../storage/storage.service';
import type { SubmitVideoReportDto } from './dto/submit-video-report.dto';
import { VideoReportsService } from './video-reports.service';
import { ReportVideoTranscoder } from './video-transcode';
import * as texts from './video-reports.texts';

// ffmpeg подменён: проверяется, что сервис отдаёт человеку из его отказов. Сам
// ffmpeg — в `video-transcode.spec.ts`.
jest.mock('../chat/media/ffmpeg', () => ({
  ...jest.requireActual<object>('../chat/media/ffmpeg'),
  probe: jest.fn(),
  run: jest.fn(),
}));
const probeMock = probe as jest.MockedFunction<typeof probe>;
const runMock = run as jest.MockedFunction<typeof run>;

const NOW = new Date('2026-11-18T05:00:00Z');
const BAILIFF = { id: 7, position: 'Сот аткаруучу' } as Account;
const CLERK = { id: 8, position: 'Директор' } as Account;
const DTO: SubmitVideoReportDto = {
  region: 'Чуйская область',
  locality: 'Аламедин',
  street: 'ул. Ленина 5',
  latitude: 42.87,
  longitude: 74.59,
  accuracyM: 12.6,
};
const { latitude, longitude, accuracyM, ...DTO_WITHOUT_POSITION } = DTO;
const FILE = {
  buffer: Buffer.from('видео'),
  mimetype: 'video/webm',
  size: 10,
};

const codeOf = (error: unknown): unknown =>
  ((error as HttpException).getResponse() as { code?: string }).code;

function setup(realTranscoder = false) {
  const reports = {
    existsBy: jest.fn().mockResolvedValue(false),
    findOneBy: jest.fn(),
    findOne: jest.fn(),
    find: jest.fn().mockResolvedValue([]),
    update: jest.fn().mockResolvedValue({}),
  };
  const cases = {
    findOneBy: jest.fn().mockResolvedValue(null),
    save: jest.fn((row: unknown) => Promise.resolve(row)),
  };
  const regions = { existsBy: jest.fn().mockResolvedValue(true) };
  const dataSource = {
    transaction: jest.fn().mockResolvedValue({ id: 'saved' }),
  };
  const storage = {
    putFile: jest.fn().mockResolvedValue(undefined),
    deleteMany: jest.fn().mockResolvedValue(undefined),
  };
  const kpd = { upsertVideoSummary: jest.fn() };
  const transcoder = {
    make: jest.fn((_input: string, _overlay: unknown, dir: string) =>
      Promise.resolve({
        path: `${dir}/report.mp4`,
        posterPath: `${dir}/poster.jpg`,
        durationMs: 3000,
        sizeBytes: 1000,
      }),
    ),
  };
  const config = { getOrThrow: () => 'test-secret' };
  const service = new VideoReportsService(
    reports as never,
    cases as never,
    regions as never,
    dataSource as unknown as DataSource,
    storage as unknown as StorageService,
    kpd as unknown as KpdService,
    realTranscoder
      ? new ReportVideoTranscoder()
      : (transcoder as unknown as ReportVideoTranscoder),
    config as unknown as ConfigService,
  );
  return {
    service,
    reports,
    cases,
    regions,
    dataSource,
    storage,
    transcoder,
  };
}

describe('VideoReportsService.startSession', () => {
  it('не судисполнителю — 403', async () => {
    const { service } = setup();

    await expect(service.startSession(CLERK, '12-34', NOW)).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('пустой после нормализации номер — 422', async () => {
    const { service } = setup();

    await expect(service.startSession(BAILIFF, '   ', NOW)).rejects.toThrow(
      UnprocessableEntityException,
    );
  });

  it('закрытое дело — 409 CASE_CLOSED', async () => {
    const { service, cases } = setup();
    cases.findOneBy.mockResolvedValue({ id: 1, closedAt: new Date() });

    const error: unknown = await service
      .startSession(BAILIFF, '12-34', NOW)
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ConflictException);
    expect(codeOf(error)).toBe('CASE_CLOSED');
  });

  // Брошенная запись не должна заводить дел: строка появится с видео.
  it('новое дело — сессия без записи в базу', async () => {
    const { service, cases } = setup();

    const session = await service.startSession(BAILIFF, ' 12-34 а ', NOW);

    expect(session.caseNumber).toBe('12-34 А');
    expect(session.startedAt).toBe(NOW.toISOString());
    expect(session.token).toMatch(/\./);
    expect(cases.findOneBy).toHaveBeenCalledWith({ number: '12-34 А' });
    expect(cases.save).not.toHaveBeenCalled();
  });

  it('открытое дело — сессия', async () => {
    const { service, cases } = setup();
    cases.findOneBy.mockResolvedValue({ id: 1, closedAt: null });

    await expect(
      service.startSession(BAILIFF, '12-34', NOW),
    ).resolves.toMatchObject({ caseNumber: '12-34' });
  });
});

describe('VideoReportsService.submit', () => {
  const tokenFor = async (
    service: VideoReportsService,
    account = BAILIFF,
  ): Promise<string> =>
    (await service.startSession(account, '12-34', NOW)).token;

  it('не судисполнителю — 403 до перекодирования', async () => {
    const { service, transcoder } = setup();
    const token = await tokenFor(service);

    await expect(service.submit(CLERK, token, DTO, FILE, NOW)).rejects.toThrow(
      ForbiddenException,
    );
    expect(transcoder.make).not.toHaveBeenCalled();
  });

  it('повтор сессии — 409 SESSION_USED до перекодирования', async () => {
    const { service, reports, transcoder } = setup();
    const token = await tokenFor(service);
    reports.existsBy.mockResolvedValue(true);

    const error: unknown = await service
      .submit(BAILIFF, token, DTO, FILE, NOW)
      .catch((caught: unknown) => caught);

    expect(codeOf(error)).toBe('SESSION_USED');
    expect(transcoder.make).not.toHaveBeenCalled();
  });

  // Без геопозиции выезд на карту не поставить: отказ — до области, temp-папки
  // и ffmpeg, в хранилище ничего не ложится.
  it('без координат — 422 POSITION_REQUIRED до перекодирования', async () => {
    const { service, regions, transcoder, storage } = setup();
    const token = await tokenFor(service);

    const error: unknown = await service
      .submit(BAILIFF, token, DTO_WITHOUT_POSITION, FILE, NOW)
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(UnprocessableEntityException);
    expect(codeOf(error)).toBe('POSITION_REQUIRED');
    expect(regions.existsBy).not.toHaveBeenCalled();
    expect(transcoder.make).not.toHaveBeenCalled();
    expect(storage.putFile).not.toHaveBeenCalled();
  });

  // DTO держит парой только широту с долготой: точность без пары он пропускает.
  it('широта и долгота без точности — тоже 422 POSITION_REQUIRED', async () => {
    const { service, transcoder } = setup();
    const token = await tokenFor(service);

    const error: unknown = await service
      .submit(
        BAILIFF,
        token,
        { ...DTO_WITHOUT_POSITION, latitude, longitude },
        FILE,
        NOW,
      )
      .catch((caught: unknown) => caught);

    expect(codeOf(error)).toBe('POSITION_REQUIRED');
    expect(transcoder.make).not.toHaveBeenCalled();
  });

  it('точность без координат — 422 POSITION_REQUIRED', async () => {
    const { service } = setup();
    const token = await tokenFor(service);

    const error: unknown = await service
      .submit(BAILIFF, token, { ...DTO_WITHOUT_POSITION, accuracyM }, FILE, NOW)
      .catch((caught: unknown) => caught);

    expect(codeOf(error)).toBe('POSITION_REQUIRED');
  });

  it('область не из справочника — 422 до перекодирования', async () => {
    const { service, regions, transcoder } = setup();
    const token = await tokenFor(service);
    regions.existsBy.mockResolvedValue(false);

    await expect(
      service.submit(BAILIFF, token, DTO, FILE, NOW),
    ).rejects.toThrow(UnprocessableEntityException);
    expect(transcoder.make).not.toHaveBeenCalled();
  });

  it('отказ ffmpeg по содержимому — 422 с причиной, хранилище не тронуто', async () => {
    const { service, transcoder, storage } = setup();
    const token = await tokenFor(service);
    transcoder.make.mockRejectedValue(
      new MediaError('Видео длиннее 30 секунд'),
    );

    await expect(
      service.submit(BAILIFF, token, DTO, FILE, NOW),
    ).rejects.toThrow(
      new UnprocessableEntityException('Видео длиннее 30 секунд'),
    );
    expect(storage.putFile).not.toHaveBeenCalled();
  });

  it('кладёт видео и постер, пишет одной транзакцией, убирает временную папку', async () => {
    const { service, transcoder, storage, dataSource } = setup();
    const token = await tokenFor(service);

    await expect(
      service.submit(BAILIFF, token, DTO, FILE, NOW),
    ).resolves.toEqual({ id: 'saved' });

    const [input, overlay, dir] = transcoder.make.mock.calls[0];
    expect(input).toBe(`${dir}/input`);
    expect(overlay).toEqual({
      lines: [
        'Чуйская область, Аламедин, ул. Ленина 5',
        'Дело №12-34',
        '18.11.2026 11:00:00',
      ],
    });
    const keys = storage.putFile.mock.calls.map((call: unknown[]) => call[0]);
    expect(keys).toEqual([
      expect.stringMatching(/^video-reports\/[0-9a-f-]{36}\.mp4$/),
      expect.stringMatching(/^video-reports\/[0-9a-f-]{36}\.jpg$/),
    ]);
    expect(dataSource.transaction).toHaveBeenCalledTimes(1);
    expect(existsSync(dir)).toBe(false);
  });

  // Сироты в MinIO: файлы легли, а строка — нет.
  it('сбой записи в базу удаляет оба объекта и пробрасывает ошибку', async () => {
    const { service, storage, dataSource, transcoder } = setup();
    const token = await tokenFor(service);
    const failure = new Error('база недоступна');
    dataSource.transaction.mockRejectedValue(failure);

    await expect(service.submit(BAILIFF, token, DTO, FILE, NOW)).rejects.toBe(
      failure,
    );

    const uploaded = storage.putFile.mock.calls.map(
      (call: unknown[]) => call[0],
    );
    expect(storage.deleteMany).toHaveBeenCalledWith(uploaded);
    expect(uploaded).toHaveLength(2);
    expect(existsSync(transcoder.make.mock.calls[0][2])).toBe(false);
  });

  it('сбой уборки не подменяет исходную ошибку', async () => {
    const { service, storage, dataSource } = setup();
    const token = await tokenFor(service);
    const failure = new Error('база недоступна');
    dataSource.transaction.mockRejectedValue(failure);
    storage.deleteMany.mockRejectedValue(new Error('MinIO недоступен'));

    await expect(service.submit(BAILIFF, token, DTO, FILE, NOW)).rejects.toBe(
      failure,
    );
  });

  // Две параллельные загрузки одной сессии проходят быструю проверку обе;
  // вторую останавливает уникальный индекс.
  it('гонка по сессии — 409 SESSION_USED и уборка объектов', async () => {
    const { service, storage, dataSource } = setup();
    const token = await tokenFor(service);
    dataSource.transaction.mockRejectedValue({
      code: '23505',
      driverError: { code: '23505', constraint: 'UQ_video_report_sessionId' },
    });

    const error: unknown = await service
      .submit(BAILIFF, token, DTO, FILE, NOW)
      .catch((caught: unknown) => caught);

    expect(codeOf(error)).toBe('SESSION_USED');
    expect(storage.deleteMany).toHaveBeenCalled();
  });
});

describe('VideoReportsService — удаление и отдача видео', () => {
  const report = (
    closedAt: Date | null,
    mediaDeletedAt: Date | null = null,
  ) => ({
    id: 'r1',
    objectKey: mediaDeletedAt ? null : 'video-reports/r1.mp4',
    posterKey: mediaDeletedAt ? null : 'video-reports/r1.jpg',
    mediaDeletedAt,
    case: { id: 1, closedAt },
  });

  it('видео открытого дела не удаляет — 409 CASE_OPEN', async () => {
    const { service, reports, storage } = setup();
    reports.findOne.mockResolvedValue(report(null));

    const error: unknown = await service
      .deleteMedia('r1', 'boss', NOW)
      .catch((caught: unknown) => caught);

    expect(codeOf(error)).toBe('CASE_OPEN');
    expect(storage.deleteMany).not.toHaveBeenCalled();
  });

  it('у закрытого дела удаляет оба объекта и помечает строку', async () => {
    const { service, reports, storage } = setup();
    reports.findOne.mockResolvedValue(report(new Date()));

    await service.deleteMedia('r1', 'boss', NOW);

    expect(storage.deleteMany).toHaveBeenCalledWith([
      'video-reports/r1.mp4',
      'video-reports/r1.jpg',
    ]);
    expect(reports.update).toHaveBeenCalledWith(
      { id: 'r1' },
      {
        mediaDeletedAt: NOW,
        mediaDeletedBy: 'boss',
        objectKey: null,
        posterKey: null,
      },
    );
  });

  it('повторное удаление — тихо, без обращений к хранилищу', async () => {
    const { service, reports, storage } = setup();
    reports.findOne.mockResolvedValue(report(new Date(), new Date()));

    await service.deleteMedia('r1', 'boss', NOW);

    expect(storage.deleteMany).not.toHaveBeenCalled();
    expect(reports.update).not.toHaveBeenCalled();
  });

  it('удалённое видео не отдаётся — 404', async () => {
    const { service, reports } = setup();
    reports.findOneBy.mockResolvedValue(report(new Date(), new Date()));

    await expect(service.openOwnMedia(7, 'r1', 'video')).rejects.toThrow(
      NotFoundException,
    );
  });

  it('своё видео ищется только среди своих', async () => {
    const { service, reports } = setup();
    reports.findOneBy.mockResolvedValue(report(null));

    await expect(service.openOwnMedia(7, 'r1', 'poster')).resolves.toEqual({
      key: 'video-reports/r1.jpg',
      contentType: 'image/jpeg',
    });
    expect(reports.findOneBy).toHaveBeenCalledWith({ id: 'r1', accountId: 7 });
  });
});

describe('VideoReportsService — отказ ffmpeg глазами человека', () => {
  const STDERR =
    'ffmpeg завершился с кодом 1: /tmp/video-report-AbC123/input: Invalid data found when processing input';
  const SOURCE: ProbeResult = {
    durationMs: null,
    bitRate: null,
    video: {
      codec: 'vp8',
      width: 1280,
      height: 720,
      pixelFormat: 'yuv420p',
      frameRate: 30,
    },
    audio: null,
    formatName: 'matroska,webm',
  };

  beforeEach(() => {
    probeMock.mockReset();
    runMock.mockReset();
    probeMock.mockResolvedValue(SOURCE);
  });

  it('ffmpeg упал с кодом — 422 постоянным текстом, без stderr и путей', async () => {
    const { service, storage } = setup(true);
    const token = (await service.startSession(BAILIFF, '12-34', NOW)).token;
    runMock.mockRejectedValue(new MediaError(STDERR));
    const log = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);

    const error: unknown = await service
      .submit(BAILIFF, token, DTO, FILE, NOW)
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(UnprocessableEntityException);
    const message = (error as UnprocessableEntityException).message;
    expect(message).toBe(texts.TRANSCODE_FAILED);
    expect(message).not.toContain('/tmp');
    expect(log).toHaveBeenCalledWith(expect.stringContaining(STDERR));
    expect(storage.putFile).not.toHaveBeenCalled();
    log.mockRestore();
  });

  // Зависший ffmpeg — сбой сервера, а не плохой файл: не 422.
  it('таймаут ffmpeg — не 422, а ошибка сервера', async () => {
    const { service } = setup(true);
    const token = (await service.startSession(BAILIFF, '12-34', NOW)).token;
    runMock.mockRejectedValue(
      new MediaTimeoutError('ffmpeg не уложился в 180 с'),
    );
    const log = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);

    const error: unknown = await service
      .submit(BAILIFF, token, DTO, FILE, NOW)
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(HttpException);
    expect(error).not.toBeInstanceOf(MediaError);
    log.mockRestore();
  });
});
