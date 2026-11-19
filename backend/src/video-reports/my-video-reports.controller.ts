import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Logger,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  Res,
  UnprocessableEntityException,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Request, Response } from 'express';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { KpdService } from '../kpd/kpd.service';
import { workDateOf } from '../kpd/work-date';
import { sendStoredObject } from '../storage/send-object';
import { StorageService } from '../storage/storage.service';
import { StartSessionDto } from './dto/start-session.dto';
import { SubmitVideoReportDto } from './dto/submit-video-report.dto';
import { OwnDayQuery } from './dto/video-report.queries';
import {
  MAX_UPLOAD_BYTES,
  MEDIA_CACHE_CONTROL,
  UPLOAD_MAX_FIELD_BYTES,
  UPLOAD_MAX_FIELDS,
  MEDIA_VARIANTS,
  type MediaVariant,
} from './video-reports.constants';
import {
  VideoReportsService,
  type UploadedVideo,
} from './video-reports.service';
import * as texts from './video-reports.texts';
import type {
  OwnVideoDay,
  StartedSession,
  VideoReportView,
} from './video-reports.views';

const VIDEO_MIME_PREFIX = 'video/';

/**
 * Свои видеоотчёты судисполнителя — только на сайте: запись идёт с камеры
 * браузера, в Mini App её нет.
 *
 * Прав не требуется, как у своего КПД. Маршруты не принимают идентификатор
 * сотрудника: аккаунт берётся из сессии, чужое видео по устройству маршрута
 * не открыть.
 */
@Controller('video-reports/me')
export class MyVideoReportsController {
  private readonly logger = new Logger(MyVideoReportsController.name);

  constructor(
    private readonly videoReports: VideoReportsService,
    private readonly kpd: KpdService,
    private readonly storage: StorageService,
  ) {}

  @Post('sessions')
  async startSession(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: StartSessionDto,
  ): Promise<StartedSession> {
    const account = await this.kpd.resolveAccountByLogin(user.username);
    return this.videoReports.startSession(account, dto.caseNumber);
  }

  /**
   * Видео по сессии записи. Пределы стоят в multer: большой поток
   * обрывается при приёме (413), а не после буферизации, лишние или
   * раздутые поля — 400 до того, как файл ляжет в память. Тип `video/*` —
   * только первичный фильтр, решает проба ffmpeg.
   */
  @Post('sessions/:token/video')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: {
        fileSize: MAX_UPLOAD_BYTES,
        files: 1,
        fields: UPLOAD_MAX_FIELDS,
        fieldSize: UPLOAD_MAX_FIELD_BYTES,
      },
    }),
  )
  async submit(
    @CurrentUser() user: AuthenticatedUser,
    @Param('token') token: string,
    @Body() dto: SubmitVideoReportDto,
    @UploadedFile() file: UploadedVideo | undefined,
  ): Promise<VideoReportView> {
    if (file === undefined) throw new BadRequestException(texts.NO_FILE);
    if (!file.mimetype.startsWith(VIDEO_MIME_PREFIX)) {
      throw new UnprocessableEntityException(texts.NOT_A_VIDEO_FILE);
    }
    const account = await this.kpd.resolveAccountByLogin(user.username);
    return this.videoReports.submit(account, token, dto, file);
  }

  @Get()
  async day(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: OwnDayQuery,
  ): Promise<OwnVideoDay> {
    const account = await this.kpd.resolveAccountByLogin(user.username);
    return this.videoReports.ownDay(
      account.id,
      query.day ?? workDateOf(new Date()),
    );
  }

  @Get(':id/:variant')
  async media(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('variant') variant: string,
    @Req() request: Request,
    @Res() response: Response,
  ): Promise<void> {
    if (!MEDIA_VARIANTS.includes(variant as MediaVariant)) {
      throw new NotFoundException(texts.REPORT_NOT_FOUND);
    }
    const account = await this.kpd.resolveAccountByLogin(user.username);
    const media = await this.videoReports.openOwnMedia(
      account.id,
      id,
      variant as MediaVariant,
    );
    await sendStoredObject(
      this.storage,
      media.key,
      media.contentType,
      request,
      response,
      MEDIA_CACHE_CONTROL,
      { logger: this.logger, label: `видеоотчёта ${id} (${variant})` },
    );
  }
}
