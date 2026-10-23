import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { Public } from '../auth/decorators/public.decorator';
import { RequirePermission } from '../auth/decorators/require-permission.decorator';
import { ConfigOptionsService } from './config-options.service';
import { SubdivisionRegionDto } from './dto/subdivision-region.dto';
import { SubdivisionRegion } from './entities/subdivision-region.entity';

@Controller('subdivision-regions')
export class SubdivisionRegionsController {
  constructor(private readonly options: ConfigOptionsService) {}

  @Public()
  @Get()
  findAll(): Promise<SubdivisionRegion[]> {
    return this.options.findRegions();
  }

  @RequirePermission('configuration.manage')
  @Post()
  create(@Body() dto: SubdivisionRegionDto): Promise<SubdivisionRegion> {
    return this.options.createRegion(dto);
  }

  @RequirePermission('configuration.manage')
  @Patch(':id')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: SubdivisionRegionDto,
  ): Promise<SubdivisionRegion> {
    return this.options.updateRegion(id, dto);
  }

  @RequirePermission('configuration.manage')
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id', ParseIntPipe) id: number): Promise<void> {
    return this.options.removeRegion(id);
  }
}
