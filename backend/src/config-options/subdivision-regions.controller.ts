import {
  Controller,
  Get,
} from '@nestjs/common';
import { Public } from '../auth/decorators/public.decorator';
import { ConfigOptionsService } from './config-options.service';
import { SubdivisionRegion } from './entities/subdivision-region.entity';

@Controller('subdivision-regions')
export class SubdivisionRegionsController {
  constructor(private readonly options: ConfigOptionsService) {}

  @Public()
  @Get()
  findAll(): Promise<SubdivisionRegion[]> {
    return this.options.findRegions();
  }
}
