import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { InstagramModule } from '../instagram/instagram.module';
import { ScrapeTask } from './entities/scrape-task.entity';
import { ScrapedVideo } from './entities/scraped-video.entity';
import { ScraperController } from './scraper.controller';
import { ScraperService } from './scraper.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([ScrapeTask, ScrapedVideo]),
    InstagramModule,
  ],
  controllers: [ScraperController],
  providers: [ScraperService],
})
export class ScraperModule {}
