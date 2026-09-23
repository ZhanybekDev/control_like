import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Public } from '../auth/decorators/public.decorator';
import { KpdService } from './kpd.service';
import { KpdActivityService, type MyDay } from './kpd-activity.service';
import { KpdReceiptService } from './kpd-receipt.service';
import { SaveReportDto } from './dto/save-report.dto';
import { InitDataGuard, type RequestWithTelegramUser } from './init-data.guard';
import { workDateOf } from './work-date';

interface MiniAppState {
  employee: { fullName: string };
  today: MyDay;
}

/**
 * Mini App сотрудника. Личность подтверждается подписью Telegram, а не JWT:
 * сотрудник открывает приложение из бота и в веб-интерфейс Control Like не
 * залогинен.
 */
@Public()
@UseGuards(InitDataGuard)
@Controller('kpd')
export class KpdController {
  constructor(
    private readonly kpd: KpdService,
    private readonly activity: KpdActivityService,
    private readonly receipt: KpdReceiptService,
  ) {}

  @Get('state')
  async state(@Req() request: RequestWithTelegramUser): Promise<MiniAppState> {
    const account = await this.resolve(request);
    return {
      employee: { fullName: account.fullName ?? account.username },
      today: await this.activity.ownDay(account.id, workDateOf(new Date())),
    };
  }

  /**
   * Написать или переписать свой КПД.
   *
   * `PUT`, а не `POST`: результат один и тот же, сколько раз ни повтори, а
   * повторы здесь обычное дело — связь в телефоне рвётся на полуслове.
   */
  @Put('report')
  @HttpCode(HttpStatus.OK)
  async saveReport(
    @Req() request: RequestWithTelegramUser,
    @Body() dto: SaveReportDto,
  ): Promise<MyDay> {
    const account = await this.resolve(request);
    // «Записал» и «Обновил» — разные расписки, а различить их можно только до
    // записи: `INSERT ... ON CONFLICT DO UPDATE` стирает разницу.
    const had = await this.activity.ownDay(
      account.id,
      dto.day ?? workDateOf(new Date()),
    );
    const saved = await this.kpd.saveReport({
      account,
      day: dto.day,
      report: dto.report,
      doc: dto.doc,
    });

    // Без `await`: отправка идёт к Telegram и упирается в его задержки, а на
    // экране в это время висело бы «Отправляю…» над уже сохранённым КПД. Служба
    // ошибок не бросает — ждать её, чтобы поймать нечего, незачем.
    void this.receipt.confirm(account, { updated: had.report !== null });

    return this.activity.ownDay(account.id, saved.workDate);
  }

  private async resolve(request: RequestWithTelegramUser) {
    // Гард уже проверил подпись, поэтому пользователь здесь есть. Приведение
    // без проверки было бы обещанием на будущее: гард когда-нибудь снимут.
    const telegramUser = request.telegramUser;
    if (telegramUser === undefined) {
      throw new Error('InitDataGuard не выставил telegramUser');
    }
    return this.kpd.resolveAccount(telegramUser.id);
  }
}
