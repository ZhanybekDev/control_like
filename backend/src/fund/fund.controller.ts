import {
  Body,
  Controller,
  Delete,
  FileTypeValidator,
  ForbiddenException,
  Get,
  HttpCode,
  HttpStatus,
  MaxFileSizeValidator,
  Param,
  ParseFilePipe,
  ParseIntPipe,
  Query,
  Post,
  Patch,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import type { AuthenticatedUser } from '../auth/auth.types';
import { UpdateFundSettingDto } from './dto/update-fund-setting.dto';
import {
  FundSettingsService,
  type FundSettingView,
} from './fund-settings.service';
import {
  FundContributionsService,
  type ContributionView,
} from './fund-contributions.service';

// Тот же лимит и тот же набор форматов, что у аватаров — QR это такая же
// пользовательская картинка.
const MAX_QR_BYTES = 3 * 1024 * 1024;
const QR_MIME = /^image\/(jpeg|png|webp)$/;

interface UploadedImage {
  buffer: Buffer;
  mimetype: string;
  size: number;
}

// Читать настройки может любой авторизованный, но только своего подразделения;
// менять — только админ.
@UseGuards(RolesGuard)
@Controller('fund')
export class FundController {
  constructor(
    private readonly settings: FundSettingsService,
    private readonly contributions: FundContributionsService,
  ) {}

  @Get('settings')
  listSettings(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<FundSettingView[]> {
    return this.settings.listVisible(user.username, user.role === 'admin');
  }

  @Roles('admin')
  @Patch('settings/:pssiName')
  updateSetting(
    @Param('pssiName') pssiName: string,
    @Body() dto: UpdateFundSettingDto,
  ): Promise<FundSettingView> {
    return this.settings.upsert(pssiName, dto.amount);
  }

  @Roles('admin')
  @Post('settings/:pssiName/qr')
  @UseInterceptors(FileInterceptor('file'))
  @HttpCode(HttpStatus.NO_CONTENT)
  async uploadQr(
    @Param('pssiName') pssiName: string,
    @UploadedFile(
      new ParseFilePipe({
        validators: [
          new MaxFileSizeValidator({ maxSize: MAX_QR_BYTES }),
          new FileTypeValidator({ fileType: QR_MIME }),
        ],
      }),
    )
    file: UploadedImage,
  ): Promise<void> {
    await this.settings.setQr(pssiName, file.buffer, file.mimetype);
  }

  @Roles('admin')
  @Delete('settings/:pssiName/qr')
  @HttpCode(HttpStatus.NO_CONTENT)
  async removeQr(@Param('pssiName') pssiName: string): Promise<void> {
    await this.settings.removeQr(pssiName);
  }

  @Get('settings/:pssiName/qr')
  async qr(
    @Param('pssiName') pssiName: string,
    @CurrentUser() user: AuthenticatedUser,
    @Res() res: Response,
  ): Promise<void> {
    await this.assertMayRead(user, pssiName);

    const qr = await this.settings.getQr(pssiName);
    if (!qr) {
      res.status(HttpStatus.NOT_FOUND).end();
      return;
    }
    res.setHeader('Content-Type', qr.mime);
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.send(qr.buffer);
  }

  // Взносы своего подразделения за период. Период приходит параметром, но
  // подразделение — нет: его определяет сервер по вызывающему.
  @Get('contributions')
  listContributions(
    @CurrentUser() user: AuthenticatedUser,
    @Query('period') period: string,
    @Query('pssiName') pssiName?: string,
  ): Promise<ContributionView[]> {
    return this.contributions.listForCaller(
      user.username,
      user.role === 'admin',
      period,
      pssiName,
    );
  }

  @Get('contributions/:id/receipt')
  async receipt(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: AuthenticatedUser,
    @Res() res: Response,
  ): Promise<void> {
    const receipt = await this.contributions.receiptForCaller(
      user.username,
      user.role === 'admin',
      id,
    );
    if (!receipt) {
      res.status(HttpStatus.NOT_FOUND).end();
      return;
    }
    res.setHeader('Content-Type', receipt.mime);
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.send(receipt.buffer);
  }

  // Чужой QR читать нельзя: заплатив по нему, человек отправит деньги другому
  // подразделению. Админу видно всё.
  private async assertMayRead(
    user: AuthenticatedUser,
    pssiName: string,
  ): Promise<void> {
    if (user.role === 'admin') return;

    const own = await this.settings.callerPssiName(user.username);
    if (own !== pssiName) {
      throw new ForbiddenException('Доступен только сбор своего подразделения');
    }
  }
}
