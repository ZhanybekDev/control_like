import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { RequirePermission } from '../auth/decorators/require-permission.decorator';
import { ScraperService } from './scraper.service';
import { CreateScrapeTaskDto } from './dto/create-scrape-task.dto';
import { ScrapeTask } from './entities/scrape-task.entity';
import { ScrapedVideo } from './entities/scraped-video.entity';

// Reads are open to any authenticated user; creating a scrape (which hits the
// shared Instagram session) is admin-only.
@Controller('scraper')
export class ScraperController {
  constructor(private readonly scraper: ScraperService) {}

  @RequirePermission('monitoring.manage')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('tasks')
  create(@Body() dto: CreateScrapeTaskDto): Promise<ScrapeTask> {
    return this.scraper.createAndStart(dto);
  }

  @Get('tasks')
  findTasks(): Promise<ScrapeTask[]> {
    return this.scraper.findTasks();
  }

  @Get('tasks/:id')
  getTask(@Param('id', ParseIntPipe) id: number): Promise<ScrapeTask> {
    return this.scraper.getTask(id);
  }

  @Get('videos')
  findVideos(@Query('taskId') taskId?: string): Promise<ScrapedVideo[]> {
    const parsed = taskId ? Number(taskId) : undefined;
    return this.scraper.findVideos(
      parsed !== undefined && Number.isInteger(parsed) ? parsed : undefined,
    );
  }
}
