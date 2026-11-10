import { Body, Controller, Get, Put, Res } from '@nestjs/common';
import type { Response } from 'express';
import { RequirePermission } from '../auth/decorators/require-permission.decorator';
import { UpdateGraphTokenDto } from './dto/update-graph-token.dto';
import {
  InstagramGraphProfileService,
  type InstagramProfileView,
} from './instagram-graph-profile.service';
import {
  InstagramGraphTokenService,
  type InstagramGraphStatus,
} from './instagram-graph-token.service';

// Статус и запись токена — только администратору: статус показывает ошибки
// синхронизации, а запись токена — это доступ к комментариям аккаунта.
// Профиль (никнейм, аватар, подписчики) публичен в самом Instagram и открыт
// всем, кто видит «Мониторинг».
@Controller('instagram/graph')
export class InstagramGraphController {
  constructor(
    private readonly tokens: InstagramGraphTokenService,
    private readonly profile: InstagramGraphProfileService,
  ) {}

  @RequirePermission('monitoring.view')
  @Get('profile')
  getProfile(): Promise<InstagramProfileView> {
    return this.profile.getProfile();
  }

  @RequirePermission('monitoring.view')
  @Get('profile/picture')
  async getPicture(@Res() res: Response): Promise<void> {
    const picture = await this.profile.getPicture();
    if (!picture) {
      res.status(404).end();
      return;
    }
    res.setHeader('Content-Type', picture.mime);
    res.setHeader('Cache-Control', 'private, max-age=900');
    res.send(picture.buffer);
  }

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
