import { Body, Controller, Get, Put } from '@nestjs/common';
import { RequirePermission } from '../auth/decorators/require-permission.decorator';
import { UpdateGraphTokenDto } from './dto/update-graph-token.dto';
import {
  InstagramGraphTokenService,
  type InstagramGraphStatus,
} from './instagram-graph-token.service';

// Только администратору: статус называет аккаунт компании и показывает ошибки
// синхронизации, а запись токена — это доступ к комментариям аккаунта.
@Controller('instagram/graph')
export class InstagramGraphController {
  constructor(private readonly tokens: InstagramGraphTokenService) {}

  @RequirePermission('monitoring.manage')
  @Get('status')
  status(): InstagramGraphStatus {
    return this.tokens.getStatus();
  }

  @RequirePermission('monitoring.manage')
  @Put('token')
  saveToken(@Body() dto: UpdateGraphTokenDto): Promise<InstagramGraphStatus> {
    return this.tokens.save(dto.token);
  }
}
