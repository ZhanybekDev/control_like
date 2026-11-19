import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Logger,
  NotFoundException,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Patch,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { RequirePermission } from '../auth/decorators/require-permission.decorator';
import { sendStoredObject } from '../storage/send-object';
import { StorageService } from '../storage/storage.service';
import {
  ListVideoReportsQuery,
  SetCaseClosedDto,
  VideoVisitMapQuery,
} from './dto/video-report.queries';
import {
  MEDIA_CACHE_CONTROL,
  MEDIA_VARIANTS,
  type MediaVariant,
} from './video-reports.constants';
import { VideoReportsService } from './video-reports.service';
import * as texts from './video-reports.texts';
import type {
  VideoCaseView,
  VideoReportPage,
  VideoVisitMap,
} from './video-reports.views';

/**
 * Видеоотчёты глазами руководства — по правам роли: `videoReports.view`
 * смотрит список и карту выездов, `manage` закрывает и открывает дела, `delete` удаляет видео
 * закрытых дел.
 */
@Controller()
export class VideoReportsAdminController {
  private readonly logger = new Logger(VideoReportsAdminController.name);

  constructor(
    private readonly videoReports: VideoReportsService,
    private readonly storage: StorageService,
  ) {}

  @RequirePermission('videoReports.view')
  @Get('video-reports')
  list(@Query() query: ListVideoReportsQuery): Promise<VideoReportPage> {
    return this.videoReports.list(query);
  }

  /**
   * Карта выездов на странице КПД. Право — `videoReports.view`, а не
   * `kpd.view`: на карте GPS и видео сотрудников, это данные видеоотчётов.
   */
  @RequirePermission('videoReports.view')
  @Get('video-reports/map')
  visitMap(@Query() query: VideoVisitMapQuery): Promise<VideoVisitMap> {
    return this.videoReports.visitMap(query);
  }

  @RequirePermission('videoReports.view')
  @Get('video-reports/:id/:variant')
  async media(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('variant') variant: string,
    @Req() request: Request,
    @Res() response: Response,
  ): Promise<void> {
    if (!MEDIA_VARIANTS.includes(variant as MediaVariant)) {
      throw new NotFoundException(texts.REPORT_NOT_FOUND);
    }
    const media = await this.videoReports.openMedia(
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

  @RequirePermission('videoReports.manage')
  @Patch('video-cases/:id')
  setCaseClosed(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: SetCaseClosedDto,
  ): Promise<VideoCaseView> {
    return this.videoReports.setCaseClosed(id, dto.closed, user.username);
  }

  @RequirePermission('videoReports.delete')
  @Delete('video-reports/:id/media')
  @HttpCode(HttpStatus.NO_CONTENT)
  deleteMedia(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    return this.videoReports.deleteMedia(id, user.username);
  }
}
