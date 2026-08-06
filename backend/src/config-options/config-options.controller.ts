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
  UseGuards,
} from '@nestjs/common';
import { Public } from '../auth/decorators/public.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import { ConfigOptionsService } from './config-options.service';
import { CreateConfigOptionDto } from './dto/create-config-option.dto';
import { UpdateConfigOptionDto } from './dto/update-config-option.dto';
import { ConfigOption } from './entities/config-option.entity';

// Reading the option lists is public — the registration form needs them before
// anyone logs in. Managing them (add/edit/delete) is admin-only.
@UseGuards(RolesGuard)
@Controller('config-options')
export class ConfigOptionsController {
  constructor(private readonly options: ConfigOptionsService) {}

  @Public()
  @Get()
  findAll(): Promise<ConfigOption[]> {
    return this.options.findAll();
  }

  @Roles('admin')
  @Post()
  create(@Body() dto: CreateConfigOptionDto): Promise<ConfigOption> {
    return this.options.create(dto);
  }

  @Roles('admin')
  @Patch(':id')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateConfigOptionDto,
  ): Promise<ConfigOption> {
    return this.options.update(id, dto);
  }

  @Roles('admin')
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id', ParseIntPipe) id: number): Promise<void> {
    return this.options.remove(id);
  }
}
