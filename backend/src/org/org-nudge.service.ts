import {
  ForbiddenException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AccountsService } from '../accounts/accounts.service';
import { Account } from '../accounts/entities/account.entity';
import type { AuthenticatedUser } from '../auth/auth.types';
import {
  TELEGRAM_SENDER,
  type TelegramSender,
} from '../telegram/telegram-sender';
import { todayIsoInAppZone } from '../common/time.constants';
import type { NudgeResponse } from './dto/nudge-response.dto';
import { OrgNudge } from './entities/org-nudge.entity';
import { nudgeText } from './nudge-texts';
import { OrgMetricsService } from './org-metrics.service';
import { OrgService } from './org.service';
import { LAST_NUDGE_SQL, LOCK_NUDGE_PAIR_SQL } from './org.sql';

/**
 * Пауза между двумя оповещениями одной и той же пары.
 *
 * Час: достаточно, чтобы три нажатия подряд не превратились в три одинаковых
 * сообщения, и мало, чтобы не мешать напомнить ещё раз к концу дня.
 *
 * Значение переопределяется переменной `ORG_NUDGE_COOLDOWN_MINUTES`. Неверное
 * значение переменной — ошибка при старте, а не тихий возврат к умолчанию:
 * опечатка в конфиге не должна молча отключать защиту (см. no-fallbacks.md).
 */
const DEFAULT_COOLDOWN_MINUTES = 60;
const COOLDOWN_ENV = 'ORG_NUDGE_COOLDOWN_MINUTES';

@Injectable()
export class OrgNudgeService {
  private readonly logger = new Logger(OrgNudgeService.name);
  private readonly cooldownMs: number;

  constructor(
    @InjectRepository(OrgNudge)
    private readonly nudges: Repository<OrgNudge>,
    @InjectRepository(Account)
    private readonly accounts: Repository<Account>,
    @Inject(TELEGRAM_SENDER)
    private readonly telegram: TelegramSender,
    private readonly org: OrgService,
    private readonly metrics: OrgMetricsService,
    private readonly accountsService: AccountsService,
    config: ConfigService,
  ) {
    this.cooldownMs = OrgNudgeService.cooldownMinutes(config) * 60_000;
  }

  private static cooldownMinutes(config: ConfigService): number {
    const raw = config.get<string>(COOLDOWN_ENV);
    if (raw === undefined || raw === '') return DEFAULT_COOLDOWN_MINUTES;
    const minutes = Number(raw);
    if (!Number.isFinite(minutes) || minutes <= 0) {
      throw new Error(
        `${COOLDOWN_ENV} должен быть положительным числом минут, получено «${raw}»`,
      );
    }
    return minutes;
  }

  /**
   * Написать руководителю в Telegram о задачах его направления.
   *
   * Порядок проверок не случаен. Сначала право («кто спрашивает» дешевле всего
   * и отказ тут не должен ничего разглашать), затем доставимость, затем пауза,
   * и только потом отправка. Перестановка паузы вперёд доставимости означала бы
   * запретить повтор человеку, которому ничего и не ушло.
   */
  async nudge(
    recipientId: number,
    actor: AuthenticatedUser,
    now = new Date(),
  ): Promise<NudgeResponse> {
    const sender = await this.accountsService.findByLoginUsername(
      actor.username,
    );
    if (!sender) {
      // Служебный логин без карточки (например, `admin`) в иерархии не стоит,
      // и «предком» ему быть негде. Отказ явный, а не тихая отправка от никого.
      throw new ForbiddenException(
        'Ваш логин не привязан к карточке сотрудника — оповещать некому и не от кого',
      );
    }

    const recipient = await this.accounts.findOne({
      where: { id: recipientId },
      select: {
        id: true,
        fullName: true,
        telegramChatId: true,
        language: true,
        positionId: true,
      },
    });
    if (!recipient) {
      throw new NotFoundException('Сотрудник не найден');
    }
    if (recipient.positionId === null) {
      // 422, а не 403: дело не в правах отправителя, а в карточке получателя
      // — без должности ему нечего «направление», о котором писать.
      throw new UnprocessableEntityException(
        `У сотрудника ${recipient.fullName ?? `#${recipient.id}`} не проставлена должность — он не стоит в оргструктуре`,
      );
    }

    // Полный доступ проверку предка проходит: это роль, которой доверено всё,
    // и требовать от неё места в иерархии значило бы запереть администратора
    // за справочником, который он же и ведёт.
    if (
      !actor.isSuperuser &&
      !(await this.org.isAncestor(sender.id, recipientId))
    ) {
      throw new ForbiddenException(
        'Оповестить можно только того, кто находится ниже вас в оргструктуре',
      );
    }

    if (!this.telegram.isConfigured()) {
      throw new ServiceUnavailableException(
        'Бот не настроен: отправить сообщение нечем',
      );
    }
    if (!recipient.telegramChatId) {
      // 422, а не 404: сотрудник есть, просто он не нажимал /start у бота, и
      // чинится это им самим, а не администратором.
      throw new UnprocessableEntityException(
        `У сотрудника ${recipient.fullName ?? `#${recipient.id}`} не привязан Telegram — сообщение доставить некуда`,
      );
    }

    // Место в журнале занимается ДО отправки и под замком на пару: иначе два
    // нажатия подряд проходят паузу оба — каждое читает журнал раньше, чем
    // другое успело в него записать, — и человек получает два одинаковых
    // сообщения. Неудачная отправка занятое место освобождает (ниже).
    const claimed = await this.claimSlot(sender.id, recipientId, now);
    if (claimed instanceof Date) {
      const retryAfterSeconds = Math.ceil(
        (claimed.getTime() - now.getTime()) / 1000,
      );
      throw new HttpException(
        {
          statusCode: HttpStatus.TOO_MANY_REQUESTS,
          message: 'Этому сотруднику уже отправлено оповещение — подождите',
          retryAfterSeconds,
          nextAllowedAt: claimed,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    // Направление руководителя — поддерево его ДОЛЖНОСТИ: те, кто под ней,
    // остаются его людьми, кто бы ни сменился на самой должности.
    const [metrics] = await this.metrics.forNodes(
      [recipient.positionId],
      todayIsoInAppZone(now).slice(0, 7),
    );
    const text = nudgeText(recipient.language)({
      recipientName: recipient.fullName ?? 'коллега',
      senderName: sender.fullName ?? actor.username,
      done: metrics.subtree.done,
      total: metrics.subtree.total,
    });

    const result = await this.telegram.sendReminders([
      { chatId: recipient.telegramChatId, text },
    ]);
    if (result.sent === 0) {
      // Неудача паузы не создаёт: молчащий бот не должен заодно запрещать
      // повторить попытку. Занятое место поэтому освобождается.
      await this.nudges.delete({ id: claimed.id });
      throw new ServiceUnavailableException(
        'Telegram не принял сообщение — попробуйте ещё раз',
      );
    }

    this.logger.log(
      `Оповещение: #${sender.id} → #${recipientId}, принято ${metrics.subtree.done} из ${metrics.subtree.total}`,
    );

    return {
      sentAt: claimed.sentAt,
      nextAllowedAt: new Date(claimed.sentAt.getTime() + this.cooldownMs),
    };
  }

  /**
   * Занять место в журнале, если пауза прошла.
   *
   * Возвращает запись — место занято и можно отправлять, — либо дату, до
   * которой этой паре нельзя. Проверка и запись в одной транзакции под замком
   * на пару: порознь они пропускают два одновременных нажатия.
   */
  private async claimSlot(
    senderId: number,
    recipientId: number,
    now: Date,
  ): Promise<OrgNudge | Date> {
    return this.nudges.manager.transaction(async (manager) => {
      await manager.query(LOCK_NUDGE_PAIR_SQL, [senderId, recipientId]);
      const rows = await manager.query<{ sentAt: Date }[]>(LAST_NUDGE_SQL, [
        senderId,
        recipientId,
      ]);
      if (rows.length > 0) {
        const nextAllowedAt = new Date(
          new Date(rows[0].sentAt).getTime() + this.cooldownMs,
        );
        if (nextAllowedAt > now) return nextAllowedAt;
      }
      return manager.save(
        OrgNudge,
        manager.create(OrgNudge, {
          senderAccountId: senderId,
          recipientAccountId: recipientId,
          sentAt: now,
        }),
      );
    });
  }
}
