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
import {
  ConfigOptionsService,
  type ConfigOptionWithHead,
} from './config-options.service';
import { CreateConfigOptionDto } from './dto/create-config-option.dto';
import { UpdateConfigOptionDto } from './dto/update-config-option.dto';
import { ConfigOption } from './entities/config-option.entity';

// Reading the option lists is public — the registration form needs them before
// anyone logs in. Managing them (add/edit/delete) is admin-only.
@Controller('config-options')
export class ConfigOptionsController {
  constructor(private readonly options: ConfigOptionsService) {}

  @Public()
  @Get()
  findAll(): Promise<ConfigOption[]> {
    return this.options.findAll();
  }

  @RequirePermission('configuration.view', 'configuration.manage')
  @Get('details')
  findDetails(): Promise<ConfigOptionWithHead[]> {
    return this.options.findAllWithHeads();
  }

  @RequirePermission('configuration.manage')
  @Post()
  create(@Body() dto: CreateConfigOptionDto): Promise<ConfigOption> {
    return this.options.create(dto);
  }

  @RequirePermission('configuration.manage')
  @Patch(':id')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateConfigOptionDto,
  ): Promise<ConfigOption> {
    return this.options.update(id, dto);
  }

  @RequirePermission('configuration.manage')
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id', ParseIntPipe) id: number): Promise<void> {
    return this.options.remove(id);
  }
}
