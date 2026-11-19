import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpException,
  Param,
  ParseIntPipe,
  Post,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { RequirePermission } from '../auth/decorators/require-permission.decorator';
import { AckNoticeDto } from './dto/ack-notice.dto';
import { CreateNoticeDto } from './dto/create-notice.dto';
import {
  NoticesService,
  type NoticeCandidate,
  type NoticeRecipient,
  type NoticeView,
  type PendingNotice,
} from './notices.service';
import { RosterChangesDto } from './dto/roster-changes.dto';
import { JSON_MIME, RosterChangesService } from './roster-changes.service';
import { ZoomNoticesService } from './zoom-notices.service';

/**
 * Обязательные уведомления.
 *
 * `pending` и `ack` — любому авторизованному: это его собственные
 * уведомления. Список, отчёт «кто принял» — `notices.view`; создать и снять
 * — `notices.manage`.
 *
 * Порядок маршрутов: `pending` и `candidates` объявлены раньше `:id`, иначе Nest принял бы
 * слово за идентификатор.
 */
@Controller('notices')
export class NoticesController {
  constructor(
    private readonly notices: NoticesService,
    private readonly zoomNotices: ZoomNoticesService,
    private readonly rosterChanges: RosterChangesService,
  ) {}

  @Get('pending')
  pending(@CurrentUser() user: AuthenticatedUser): Promise<PendingNotice[]> {
    return this.notices.pending(user);
  }

  /**
   * «Войти в Zoom»: отметка перехода и редирект на личную ссылку Zoom.
   * Открывается в новой вкладке, поэтому ошибка — короткой страницей с
   * текстом, а не JSON.
   */
  @Get(':id/zoom')
  async joinZoom(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: AuthenticatedUser,
    @Res() res: Response,
  ): Promise<void> {
    let url: string;
    try {
      url = await this.zoomNotices.join(id, user);
    } catch (error) {
      if (!(error instanceof HttpException)) throw error;
      res.status(error.getStatus()).type('html').send(joinErrorPage(error));
      return;
    }
    res.redirect(302, url);
  }

  @Post(':id/ack')
  @HttpCode(204)
  ack(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: AckNoticeDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<void> {
    return this.notices.ack(id, user, dto.answer);
  }

  /** Правки к списку, с которыми получатель скачал исправленный Word. */
  @Post(':id/roster-changes')
  @HttpCode(204)
  saveRosterChanges(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: RosterChangesDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<void> {
    return this.rosterChanges.save(id, user, dto);
  }

  @RequirePermission('notices.view')
  @Get(':id/roster-changes/:accountId')
  async rosterChangesFile(
    @Param('id', ParseIntPipe) id: number,
    @Param('accountId', ParseIntPipe) accountId: number,
    @Res() res: Response,
  ): Promise<void> {
    const { object, fileName } = await this.rosterChanges.latest(id, accountId);
    res.setHeader('Content-Type', JSON_MIME);
    res.setHeader('Content-Length', String(object.contentLength));
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="roster-changes.json"; filename*=UTF-8''${encodeURIComponent(fileName)}`,
    );
    res.setHeader('Cache-Control', 'private, no-store');
    object.body.pipe(res);
  }

  @RequirePermission('notices.manage')
  @Get('candidates')
  candidates(): Promise<NoticeCandidate[]> {
    return this.notices.candidates();
  }

  @RequirePermission('notices.view')
  @Get()
  list(): Promise<NoticeView[]> {
    return this.notices.list();
  }

  @RequirePermission('notices.view')
  @Get(':id')
  detail(
    @Param('id', ParseIntPipe) id: number,
  ): Promise<{ notice: NoticeView; recipients: NoticeRecipient[] }> {
    return this.notices.detail(id);
  }

  @RequirePermission('notices.manage')
  @Post()
  create(
    @Body() dto: CreateNoticeDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<NoticeView> {
    return dto.kind === 'zoom'
      ? this.zoomNotices.create(dto, actor)
      : this.notices.create(dto, actor);
  }

  /** Забрать отчёт Zoom об участниках сейчас, не дожидаясь крона. */
  @RequirePermission('notices.manage')
  @Post(':id/zoom-report')
  async refreshZoomReport(
    @Param('id', ParseIntPipe) id: number,
  ): Promise<{ notice: NoticeView; recipients: NoticeRecipient[] }> {
    await this.zoomNotices.fetchReport(id);
    return this.notices.detail(id);
  }

  @RequirePermission('notices.manage')
  @Delete(':id')
  @HttpCode(204)
  archive(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<void> {
    return this.notices.archive(id, actor);
  }
}

function joinErrorPage(error: HttpException): string {
  const body = error.getResponse();
  const raw =
    typeof body === 'object' && body !== null && 'message' in body
      ? body.message
      : error.message;
  const message = escapeHtml(
    Array.isArray(raw) ? raw.map(String).join('. ') : String(raw),
  );
  return `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Не удалось войти в Zoom</title></head><body style="font-family:system-ui,sans-serif;max-width:32rem;margin:15vh auto;padding:0 1rem;line-height:1.5"><h1 style="font-size:1.25rem">Не удалось войти в Zoom</h1><p>${message}</p><p style="color:#666">Закройте вкладку и попробуйте ещё раз с сайта. Если не получается — сообщите организатору встречи.</p></body></html>`;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
