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
import { RequirePermission } from '../auth/decorators/require-permission.decorator';
import { CabinetsService } from './cabinets.service';
import {
  CabinetResponse,
  CreateCabinetDto,
  UpdateCabinetDto,
} from './dto/cabinet.dto';

// Список открыт любому сотруднику: кабинеты — это адреса переписки, их видит
// каждый, кто пишет. Меняет справочник тот же, кто ведёт остальные
// справочники, — право «Конфигурация: управление».
@Controller('cabinets')
export class CabinetsController {
  constructor(private readonly cabinets: CabinetsService) {}

  @Get()
  list(): Promise<CabinetResponse[]> {
    return this.cabinets.list();
  }

  @Post()
  @RequirePermission('configuration.manage')
  create(@Body() dto: CreateCabinetDto): Promise<CabinetResponse> {
    return this.cabinets.create(dto);
  }

  @Patch(':id')
  @RequirePermission('configuration.manage')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateCabinetDto,
  ): Promise<CabinetResponse> {
    return this.cabinets.update(id, dto);
  }

  @Delete(':id')
  @RequirePermission('configuration.manage')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id', ParseIntPipe) id: number): Promise<void> {
    return this.cabinets.remove(id);
  }
}
