import { Body, Controller, Get, Put } from '@nestjs/common';
import { RequirePermission } from '../auth/decorators/require-permission.decorator';
import { SaveZoomCredentialsDto } from './dto/save-zoom-credentials.dto';
import {
  ZoomCredentialsService,
  type ZoomStatus,
} from './zoom-credentials.service';

// Подключение Zoom — тем, кто создаёт уведомления: ключи нужны ровно для
// Zoom-уведомлений, а отдельный раздел прав ради одной формы — лишний.
@Controller('zoom')
export class ZoomController {
  constructor(private readonly credentials: ZoomCredentialsService) {}

  @RequirePermission('notices.manage')
  @Get('status')
  status(): ZoomStatus {
    return this.credentials.getStatus();
  }

  @RequirePermission('notices.manage')
  @Put('credentials')
  save(@Body() dto: SaveZoomCredentialsDto): Promise<ZoomStatus> {
    return this.credentials.save(dto);
  }
}
