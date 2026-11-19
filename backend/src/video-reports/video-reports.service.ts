import {
  ConflictException,
  ForbiddenException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  DataSource,
  EntityManager,
  Repository,
  type SelectQueryBuilder,
} from 'typeorm';
import type { Account } from '../accounts/entities/account.entity';
import { MediaError } from '../chat/media/media-error';
import { isUniqueViolation } from '../common/db.constants';
import { SubdivisionRegion } from '../config-options/entities/subdivision-region.entity';
import { KpdService } from '../kpd/kpd.service';
import { workDateOf } from '../kpd/work-date';
import { StorageService } from '../storage/storage.service';
import { isBailiff } from './bailiff';
import { normalizeCaseNumber } from './case-number';
import type { SubmitVideoReportDto } from './dto/submit-video-report.dto';
import type {
  ListVideoReportsQuery,
  VideoReportFilterQuery,
  VideoVisitMapQuery,
} from './dto/video-report.queries';
import { VideoCase } from './entities/video-case.entity';
import { VideoReport } from './entities/video-report.entity';
import { issueSession, sessionKeyOf, verifySession } from './recording-session';
import {
  CASE_CLOSED,
  CASE_NUMBER_MAX_LENGTH,
  CASE_OPEN,
  DAILY_VIDEO_TARGET,
  MAP_POINTS_MAX,
  MAP_TOO_MANY,
  POSITION_REQUIRED,
  POSTER_CONTENT_TYPE,
  SESSION_USED,
  STORAGE_PREFIX,
  VIDEO_CONTENT_TYPE,
  type MediaVariant,
} from './video-reports.constants';
import * as texts from './video-reports.texts';
import {
  adminVideoReportView,
  videoCaseView,
  videoReportView,
  type OwnVideoDay,
  type StartedSession,
  type VideoCaseView,
  type VideoReportPage,
  type VideoReportView,
  type VideoVisitMap,
} from './video-reports.views';
import { overlayLines, summaryText } from './video-summary';
import { ReportVideoTranscoder, type ReportVideo } from './video-transcode';

const SESSION_UNIQUE_CONSTRAINT = 'UQ_video_report_sessionId';
const TEMP_DIR_PREFIX = 'video-report-';
const INPUT_FILE = 'input';

/** Файл, принятый multer в память. */
export interface UploadedVideo {
  buffer: Buffer;
  mimetype: string;
  size: number;
}

export interface StoredMedia {
  key: string;
  contentType: string;
}

/** Колонки нового выезда; дело — по номеру, его строка находится в транзакции. */
type NewVideoReport = Omit<
  VideoReport,
  | 'account'
  | 'case'
  | 'caseId'
  | 'createdAt'
  | 'mediaDeletedAt'
  | 'mediaDeletedBy'
>;

/** Координаты выезда — проверенные, без пропусков. */
interface TripPosition {
  latitude: number;
  longitude: number;
  accuracyM: number;
}

/** Фильтры выборки руководства: день и общие фильтры списка и карты. */
type ReportFilters = VideoReportFilterQuery & { day?: string };

const conflict = (code: string, message: string): ConflictException =>
  new ConflictException({ statusCode: HttpStatus.CONFLICT, code, message });

const unprocessable = (
  code: string,
  message: string,
): UnprocessableEntityException =>
  new UnprocessableEntityException({
    statusCode: HttpStatus.UNPROCESSABLE_ENTITY,
    code,
    message,
  });

/**
 * Геопозиция выезда обязательна. DTO проверяет только формат координат (и
 * держит широту с долготой парой, но не точность), а их отсутствие — правило
 * приёма видео: 422 с кодом, по которому интерфейс объясняет, как включить
 * геопозицию.
 */
function requirePosition(dto: SubmitVideoReportDto): TripPosition {
  const { latitude, longitude, accuracyM } = dto;
  if (
    latitude === undefined ||
    longitude === undefined ||
    accuracyM === undefined
  ) {
    throw unprocessable(POSITION_REQUIRED, texts.POSITION_REQUIRED);
  }
  return { latitude, longitude, accuracyM: Math.round(accuracyM) };
}

@Injectable()
export class VideoReportsService {
  private readonly logger = new Logger(VideoReportsService.name);
  private readonly sessionKey: Buffer;

  constructor(
    @InjectRepository(VideoReport)
    private readonly reports: Repository<VideoReport>,
    @InjectRepository(VideoCase)
    private readonly cases: Repository<VideoCase>,
    @InjectRepository(SubdivisionRegion)
    private readonly regions: Repository<SubdivisionRegion>,
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly storage: StorageService,
    private readonly kpd: KpdService,
    private readonly transcoder: ReportVideoTranscoder,
    config: ConfigService,
  ) {
    this.sessionKey = sessionKeyOf(config.getOrThrow<string>('JWT_SECRET'));
  }

  /**
   * Сессия записи: серверное время старта и проверенное дело.
   *
   * Закрытое дело отбивается здесь, до камеры: человек узнаёт об этом на
   * форме, а не после съёмки. Новое дело не ошибка — его строка появится с
   * первым видео, здесь в базу ничего не пишется.
   */
  async startSession(
    account: Account,
    rawCaseNumber: string,
    now = new Date(),
  ): Promise<StartedSession> {
    this.assertBailiff(account);
    const caseNumber = normalizeCaseNumber(rawCaseNumber);
    if (caseNumber === '') {
      throw new UnprocessableEntityException(texts.EMPTY_CASE_NUMBER);
    }
    if (caseNumber.length > CASE_NUMBER_MAX_LENGTH) {
      throw new UnprocessableEntityException(
        texts.caseNumberTooLong(CASE_NUMBER_MAX_LENGTH),
      );
    }
    const existing = await this.cases.findOneBy({ number: caseNumber });
    if (existing?.closedAt) {
      throw conflict(CASE_CLOSED, texts.CASE_CLOSED);
    }

    const session = issueSession(this.sessionKey, account.id, caseNumber, now);
    return {
      token: session.token,
      startedAt: session.startedAt.toISOString(),
      expiresInMs: session.expiresInMs,
      caseNumber,
    };
  }

  /**
   * Принять видео по сессии записи.
   *
   * Дело — только из подписанной сессии, координаты обязательны. Закрытие дела после старта загрузку
   * не останавливает: гонка редкая, а терять снятый в поле ролик хуже.
   *
   * Тяжёлая работа (перекодирование, загрузка в MinIO) идёт после дешёвых
   * проверок и вне транзакции; запись в базу — одной транзакцией. Упала она —
   * объекты удаляются, сирот в хранилище не остаётся.
   */
  async submit(
    account: Account,
    token: string,
    dto: SubmitVideoReportDto,
    file: UploadedVideo,
    now = new Date(),
  ): Promise<VideoReportView> {
    this.assertBailiff(account);
    const session = verifySession(this.sessionKey, token, account.id, now);
    if (await this.reports.existsBy({ sessionId: session.sessionId })) {
      throw conflict(SESSION_USED, texts.SESSION_USED);
    }
    const position = requirePosition(dto);
    if (!(await this.regions.existsBy({ name: dto.region }))) {
      throw new UnprocessableEntityException(texts.UNKNOWN_REGION);
    }

    const trip = {
      startedAt: session.startedAt,
      caseNumber: session.caseNumber,
      region: dto.region,
      locality: dto.locality,
      street: dto.street,
    };
    const dir = await mkdtemp(join(tmpdir(), TEMP_DIR_PREFIX));
    try {
      const input = join(dir, INPUT_FILE);
      await writeFile(input, file.buffer);
      const video = await this.transcode(input, overlayLines(trip), dir);

      const id = randomUUID();
      const objectKey = `${STORAGE_PREFIX}${id}.mp4`;
      const posterKey = `${STORAGE_PREFIX}${id}.jpg`;
      try {
        await this.storage.putFile(objectKey, video.path, VIDEO_CONTENT_TYPE);
        await this.storage.putFile(
          posterKey,
          video.posterPath,
          POSTER_CONTENT_TYPE,
        );
        return await this.dataSource.transaction((manager) =>
          this.record(manager, session.caseNumber, {
            id,
            accountId: account.id,
            sessionId: session.sessionId,
            workDate: workDateOf(session.startedAt),
            startedAt: session.startedAt,
            region: dto.region,
            locality: dto.locality,
            street: dto.street,
            latitude: position.latitude,
            longitude: position.longitude,
            accuracyM: position.accuracyM,
            durationMs: video.durationMs,
            sizeBytes: video.sizeBytes,
            objectKey,
            posterKey,
          }),
        );
      } catch (error) {
        await this.removeObjects([objectKey, posterKey], error);
        if (isSessionReuse(error)) {
          throw conflict(SESSION_USED, texts.SESSION_USED);
        }
        throw error;
      }
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }

  /** Свои видео за день — по времени старта. */
  async ownDay(accountId: number, day: string): Promise<OwnVideoDay> {
    const rows = await this.reports.find({
      where: { accountId, workDate: day },
      relations: { case: true },
      order: { startedAt: 'ASC', id: 'ASC' },
    });
    return {
      day,
      target: DAILY_VIDEO_TARGET,
      reports: rows.map((row) => videoReportView(row, row.case)),
    };
  }

  /** Файл своего видео: чужое — как несуществующее. */
  async openOwnMedia(
    accountId: number,
    id: string,
    variant: MediaVariant,
  ): Promise<StoredMedia> {
    const report = await this.reports.findOneBy({ id, accountId });
    return this.mediaOf(report, variant);
  }

  async openMedia(id: string, variant: MediaVariant): Promise<StoredMedia> {
    const report = await this.reports.findOneBy({ id });
    return this.mediaOf(report, variant);
  }

  /** Список руководства — постранично, свежие сверху. */
  async list(query: ListVideoReportsQuery): Promise<VideoReportPage> {
    const builder = this.filtered(query);
    if (query.accountId !== undefined) {
      builder.andWhere('report.accountId = :accountId', {
        accountId: query.accountId,
      });
    }

    const [rows, total] = await builder
      .orderBy('report.startedAt', 'DESC')
      .addOrderBy('report.id', 'DESC')
      .offset(query.offset)
      .limit(query.limit)
      .getManyAndCount();

    return { items: rows.map(adminVideoReportView), total };
  }

  /**
   * Карта выездов — все выезды дня по времени, без постраничности. Сверх
   * предела — 422 `MAP_TOO_MANY`: обрезанная карта молча врала бы о дне.
   *
   * Сначала дешёвый подсчёт: при превышении строки не читаются и не
   * собираются в объекты. Чтение всё равно ограничено строкой сверх предела —
   * выезды, записанные между подсчётом и чтением, не протащат больше предела.
   */
  async visitMap(
    query: VideoVisitMapQuery,
    limit = MAP_POINTS_MAX,
  ): Promise<VideoVisitMap> {
    const tooMany = (): UnprocessableEntityException =>
      unprocessable(MAP_TOO_MANY, texts.mapTooMany(limit));
    if ((await this.filtered(query).getCount()) > limit) throw tooMany();

    const rows = await this.filtered(query)
      .orderBy('report.startedAt', 'ASC')
      .addOrderBy('report.id', 'ASC')
      .limit(limit + 1)
      .getMany();
    if (rows.length > limit) throw tooMany();
    return { day: query.day, items: rows.map(adminVideoReportView) };
  }

  /** Закрыть или снова открыть дело. Повторное закрытие не двигает дату. */
  async setCaseClosed(
    id: number,
    closed: boolean,
    actor: string,
    now = new Date(),
  ): Promise<VideoCaseView> {
    const videoCase = await this.cases.findOneBy({ id });
    if (videoCase === null) throw new NotFoundException(texts.CASE_NOT_FOUND);
    if (closed && videoCase.closedAt === null) {
      videoCase.closedAt = now;
      videoCase.closedBy = actor;
    }
    if (!closed) {
      videoCase.closedAt = null;
      videoCase.closedBy = null;
    }
    return videoCaseView(await this.cases.save(videoCase));
  }

  /**
   * Удалить файлы видео закрытого дела. Строка выезда остаётся с пометкой:
   * история выездов и сводка КПД не теряются.
   *
   * Сначала хранилище, потом отметка в базе: сбой между ними оставляет
   * отметку неснятой, и повтор безопасен — удаление отсутствующего ключа в
   * S3 не ошибка.
   */
  async deleteMedia(
    id: string,
    actor: string,
    now = new Date(),
  ): Promise<void> {
    const report = await this.reports.findOne({
      where: { id },
      relations: { case: true },
    });
    if (report === null) throw new NotFoundException(texts.REPORT_NOT_FOUND);
    if (report.mediaDeletedAt !== null) return;
    if (report.case.closedAt === null) {
      throw conflict(CASE_OPEN, texts.CASE_OPEN);
    }
    const keys = [report.objectKey, report.posterKey].filter(
      (key): key is string => key !== null,
    );
    if (keys.length > 0) await this.storage.deleteMany(keys);
    await this.reports.update(
      { id },
      {
        mediaDeletedAt: now,
        mediaDeletedBy: actor,
        objectKey: null,
        posterKey: null,
      },
    );
  }

  /**
   * Выборка руководства с делом и сотрудником — одна для списка и карты,
   * чтобы фильтры у них не разошлись. Связи — многие-к-одному, строк они не
   * размножают: `limit` здесь режет выезды, а не строки соединения.
   */
  private filtered(filters: ReportFilters): SelectQueryBuilder<VideoReport> {
    const builder = this.reports
      .createQueryBuilder('report')
      .innerJoinAndSelect('report.case', 'videoCase')
      .innerJoin('report.account', 'account')
      .addSelect([
        'account.id',
        'account.username',
        'account.fullName',
        'account.pssiName',
      ]);
    if (filters.day !== undefined) {
      builder.andWhere('report.workDate = :day', { day: filters.day });
    }
    const caseNumber =
      filters.case === undefined ? '' : normalizeCaseNumber(filters.case);
    if (caseNumber !== '') {
      builder.andWhere('videoCase.number = :caseNumber', { caseNumber });
    }
    if (filters.pssi !== undefined && filters.pssi !== '') {
      builder.andWhere('account.pssiName = :pssi', { pssi: filters.pssi });
    }
    return builder;
  }

  private assertBailiff(account: Account): void {
    if (!isBailiff(account)) throw new ForbiddenException(texts.NOT_A_BAILIFF);
  }

  private async transcode(
    input: string,
    lines: string[],
    dir: string,
  ): Promise<ReportVideo> {
    try {
      return await this.transcoder.make(input, { lines }, dir);
    } catch (error) {
      if (error instanceof MediaError) {
        throw new UnprocessableEntityException(error.message);
      }
      throw error;
    }
  }

  /**
   * Запись выезда и пересчёт сводки КПД — в одной транзакции.
   *
   * Строка сотрудника блокируется первой: два видео одного человека,
   * загруженные одновременно, иначе посчитали бы сводку каждое без другого,
   * и последнее записанное потеряло бы соседа.
   */
  private async record(
    manager: EntityManager,
    caseNumber: string,
    row: NewVideoReport,
  ): Promise<VideoReportView> {
    await manager.query(`SELECT 1 FROM "account" WHERE "id" = $1 FOR UPDATE`, [
      row.accountId,
    ]);
    await manager.query(
      `INSERT INTO "video_case" ("number") VALUES ($1) ON CONFLICT ("number") DO NOTHING`,
      [caseNumber],
    );
    const videoCase = await manager.findOneByOrFail(VideoCase, {
      number: caseNumber,
    });
    await manager.insert(VideoReport, {
      ...row,
      caseId: videoCase.id,
      mediaDeletedAt: null,
      mediaDeletedBy: null,
    });

    const dayReports = await manager.find(VideoReport, {
      where: { accountId: row.accountId, workDate: row.workDate },
      relations: { case: true },
    });
    await this.kpd.upsertVideoSummary(manager, {
      accountId: row.accountId,
      day: row.workDate,
      summary: summaryText(
        dayReports.map((report) => ({
          startedAt: report.startedAt,
          caseNumber: report.case.number,
          region: report.region,
          locality: report.locality,
          street: report.street,
        })),
        DAILY_VIDEO_TARGET,
      ),
      firstVideoOfDay: dayReports.length === 1,
    });

    const saved = await manager.findOneByOrFail(VideoReport, { id: row.id });
    return videoReportView(saved, videoCase);
  }

  private mediaOf(
    report: VideoReport | null,
    variant: MediaVariant,
  ): StoredMedia {
    if (report === null) throw new NotFoundException(texts.REPORT_NOT_FOUND);
    const key = variant === 'video' ? report.objectKey : report.posterKey;
    if (report.mediaDeletedAt !== null || key === null) {
      throw new NotFoundException(texts.MEDIA_DELETED);
    }
    return {
      key,
      contentType:
        variant === 'video' ? VIDEO_CONTENT_TYPE : POSTER_CONTENT_TYPE,
    };
  }

  /**
   * Уборка объектов после сбоя. Её собственная ошибка не заменяет исходную:
   * человеку важна причина отказа, а сирота в хранилище — повод для лога.
   */
  private async removeObjects(keys: string[], cause: unknown): Promise<void> {
    try {
      await this.storage.deleteMany(keys);
    } catch (cleanupError) {
      this.logger.error(
        `Не удалось убрать ${keys.join(', ')} после сбоя записи видеоотчёта: ${
          cause instanceof Error ? cause.message : String(cause)
        }`,
        cleanupError instanceof Error
          ? cleanupError.stack
          : String(cleanupError),
      );
    }
  }
}

function isSessionReuse(error: unknown): boolean {
  if (!isUniqueViolation(error)) return false;
  const candidate = error as {
    constraint?: string;
    driverError?: { constraint?: string };
  };
  return (
    (candidate.driverError?.constraint ?? candidate.constraint) ===
    SESSION_UNIQUE_CONSTRAINT
  );
}
