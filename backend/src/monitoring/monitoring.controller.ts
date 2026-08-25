import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { RequirePermission } from '../auth/decorators/require-permission.decorator';
import { AddPostDto } from './dto/add-post.dto';
import {
  MonitoringService,
  type MonitoredPostDetail,
  type MonitoredPostHistoryItem,
  type MonitoredPostSummary,
  type RemindCommentsOutcome,
  type RemindResult,
  type SyncResult,
} from './monitoring.service';

// Reads are open to any authenticated user; every mutation is admin-only.
@Controller('monitoring')
export class MonitoringController {
  constructor(private readonly service: MonitoringService) {}

  @RequirePermission('monitoring.manage')
  @Post()
  create(@Body() dto: AddPostDto): Promise<MonitoredPostDetail> {
    return this.service.create(dto.postUrl);
  }

  // Imports the org account's latest posts/reels from Instagram into monitoring.
  @RequirePermission('monitoring.manage')
  @Post('sync')
  @HttpCode(200)
  sync(): Promise<SyncResult> {
    return this.service.sync();
  }

  @Get()
  findAll(): Promise<MonitoredPostSummary[]> {
    return this.service.findAll();
  }

  @Get(':id')
  findOne(@Param('id', ParseIntPipe) id: number): Promise<MonitoredPostDetail> {
    return this.service.findOne(id);
  }

  @Get(':id/history')
  history(
    @Param('id', ParseIntPipe) id: number,
  ): Promise<MonitoredPostHistoryItem[]> {
    return this.service.history(id);
  }

  @RequirePermission('monitoring.manage')
  @Post(':id/refresh')
  @HttpCode(200)
  refresh(@Param('id', ParseIntPipe) id: number): Promise<MonitoredPostDetail> {
    return this.service.refresh(id);
  }

  @RequirePermission('monitoring.manage')
  @Post(':id/remind')
  @HttpCode(200)
  remind(@Param('id', ParseIntPipe) id: number): Promise<RemindResult> {
    return this.service.remind(id);
  }

  // Напоминание только тем, кто не оставил комментарий. Считается по последнему
  // снимку — в Instagram запрос не ходит, свежесть даёт «Обновить».
  @RequirePermission('monitoring.manage')
  @Post(':id/remind-comments')
  @HttpCode(200)
  remindComments(
    @Param('id', ParseIntPipe) id: number,
  ): Promise<RemindCommentsOutcome> {
    return this.service.remindNonCommenters(id);
  }

  @RequirePermission('monitoring.manage')
  @Delete(':id')
  @HttpCode(204)
  remove(@Param('id', ParseIntPipe) id: number): Promise<void> {
    return this.service.remove(id);
  }

  @Get(':id/thumbnail')
  async thumbnail(
    @Param('id', ParseIntPipe) id: number,
    @Res() res: Response,
  ): Promise<void> {
    const thumbnail = await this.service.getThumbnail(id);
    if (!thumbnail) {
      res.status(404).end();
      return;
    }
    res.setHeader('Content-Type', thumbnail.mime);
    res.setHeader('Cache-Control', 'private, max-age=86400');
    res.send(thumbnail.buffer);
  }
}
