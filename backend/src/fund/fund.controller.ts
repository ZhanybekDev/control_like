import {
  Body,
  Controller,
  Delete,
  FileTypeValidator,
  Get,
  HttpCode,
  HttpStatus,
  MaxFileSizeValidator,
  Param,
  ParseFilePipe,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { RequirePermission } from '../auth/decorators/require-permission.decorator';
import { ListContributionsQuery } from './dto/list-contributions.query';
import { UpdateFundSettingDto } from './dto/update-fund-setting.dto';
import {
  FundCollectionService,
  type NotifyOutcome,
} from './fund-collection.service';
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

// Весь сбор администрируется с дашборда мониторинга, поэтому чтение здесь под
// `fund.view` на классе, а всё, что меняет деньги и QR, — под `fund.manage`.
// Рядовому сотруднику эти данные не нужны: сумму и QR он получает от бота в
// личке.
@RequirePermission('fund.view')
@Controller('fund')
export class FundController {
  constructor(
    private readonly settings: FundSettingsService,
    private readonly contributions: FundContributionsService,
    private readonly collection: FundCollectionService,
  ) {}

  // Ручная рассылка. Отметку периода, в отличие от крона, не проверяет: письмо
  // уходит только тем, кто ещё не скинулся, поэтому повторное нажатие никого не
  // потревожит дважды за один взнос.
  @RequirePermission('fund.manage')
  @Post('notify')
  @HttpCode(HttpStatus.OK)
  notify(): Promise<NotifyOutcome> {
    return this.collection.notifyForPeriod(new Date());
  }

  // null, пока администратор не задал сумму.
  @Get('settings')
  getSettings(): Promise<FundSettingView | null> {
    return this.settings.get();
  }

  @RequirePermission('fund.manage')
  @Patch('settings')
  updateSettings(@Body() dto: UpdateFundSettingDto): Promise<FundSettingView> {
    return this.settings.setAmount(dto.amount);
  }

  @RequirePermission('fund.manage')
  @Post('settings/qr')
  @UseInterceptors(FileInterceptor('file'))
  @HttpCode(HttpStatus.NO_CONTENT)
  async uploadQr(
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
    await this.settings.setQr(file.buffer, file.mimetype);
  }

  @RequirePermission('fund.manage')
  @Delete('settings/qr')
  @HttpCode(HttpStatus.NO_CONTENT)
  async removeQr(): Promise<void> {
    await this.settings.removeQr();
  }

  @Get('settings/qr')
  async qr(@Res() res: Response): Promise<void> {
    const qr = await this.settings.getQr();
    if (!qr) {
      res.status(HttpStatus.NOT_FOUND).end();
      return;
    }
    res.setHeader('Content-Type', qr.mime);
    // no-cache, а не max-age: URL у QR постоянный, и закэшированная картинка
    // после замены показывала бы старые реквизиты — администратор решил бы, что
    // загрузка не сработала. Чеки такого не требуют: их байты не меняются.
    res.setHeader('Cache-Control', 'private, no-cache');
    res.send(qr.buffer);
  }

  @Get('contributions')
  listContributions(
    @Query() query: ListContributionsQuery,
  ): Promise<ContributionView[]> {
    return this.contributions.listForPeriod(query.period);
  }

  @Get('contributions/:id/receipt')
  async receipt(
    @Param('id', ParseIntPipe) id: number,
    @Res() res: Response,
  ): Promise<void> {
    const receipt = await this.contributions.receipt(id);
    if (!receipt) {
      res.status(HttpStatus.NOT_FOUND).end();
      return;
    }
    res.setHeader('Content-Type', receipt.mime);
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.send(receipt.buffer);
  }
}
