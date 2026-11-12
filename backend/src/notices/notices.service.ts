import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';
import type { AuthenticatedUser } from '../auth/auth.types';
import { isUniqueViolation } from '../common/db.constants';
import type { CreateNoticeDto } from './dto/create-notice.dto';
import {
  MandatoryNotice,
  MandatoryNoticeAck,
  type NoticeKind,
} from './entities/mandatory-notice.entity';
import {
  ACCOUNT_OF_SESSION_SQL,
  CANDIDATES_SQL,
  KNOWN_CANDIDATES_SQL,
  KNOWN_POSITIONS_SQL,
  NOTICE_RECIPIENTS_SQL,
  NOTICES_SQL,
  PENDING_SQL,
} from './notices.sql';

export interface NoticeView {
  id: number;
  kind: NoticeKind;
  title: string;
  body: string;
  linkUrl: string | null;
  positions: string[];
  accountIds: number[];
  createdAt: Date;
  archivedAt: Date | null;
  createdBy: string | null;
  startsAt: Date | null;
  endsAt: Date | null;
  zoomReportAt: Date | null;
  zoomReportError: string | null;
  total: number;
  /** Нажали «Сделал»; у Zoom-встречи — были на встрече по отчёту Zoom. */
  acked: number;
  /** Zoom: перешли по личной ссылке с сайта. */
  clicked: number;
}

export interface NoticeRecipient {
  accountId: number;
  fullName: string | null;
  position: string | null;
  pssiName: string | null;
  phone: string | null;
  ackedAt: Date | null;
  /** Zoom: когда перешёл по личной ссылке; `null` — не переходил. */
  clickedAt: Date | null;
  /** Zoom: был ли на встрече по отчёту Zoom; у обычных — `null`. */
  attended: boolean | null;
}

/** Кого можно выбрать получателем поимённо. */
export interface NoticeCandidate {
  accountId: number;
  fullName: string | null;
  position: string | null;
  pssiName: string | null;
}

export interface PendingNotice {
  id: number;
  kind: NoticeKind;
  title: string;
  body: string;
  linkUrl: string | null;
  createdAt: Date;
  startsAt: Date | null;
  endsAt: Date | null;
}

/**
 * Обязательные уведомления: админ создаёт для должностей, человек при входе
 * видит модальное окно и закрывает его только кнопкой «Сделал»; админ видит,
 * кто принял, а кто нет.
 */
@Injectable()
export class NoticesService {
  private readonly logger = new Logger(NoticesService.name);

  constructor(
    @InjectRepository(MandatoryNotice)
    private readonly notices: Repository<MandatoryNotice>,
    @InjectRepository(MandatoryNoticeAck)
    private readonly acks: Repository<MandatoryNoticeAck>,
  ) {}

  candidates(): Promise<NoticeCandidate[]> {
    return this.notices.query<NoticeCandidate[]>(CANDIDATES_SQL);
  }

  list(): Promise<NoticeView[]> {
    return this.notices.query<NoticeView[]>(NOTICES_SQL);
  }

  async detail(
    id: number,
  ): Promise<{ notice: NoticeView; recipients: NoticeRecipient[] }> {
    const notice = (await this.list()).find((row) => row.id === id);
    if (!notice) throw new NotFoundException('Уведомление не найдено');
    const recipients = await this.notices.query<NoticeRecipient[]>(
      NOTICE_RECIPIENTS_SQL,
      [id],
    );
    return { notice, recipients };
  }

  async create(
    dto: CreateNoticeDto,
    actor: AuthenticatedUser,
  ): Promise<NoticeView> {
    const body = dto.body ?? '';
    const linkUrl = dto.linkUrl ?? null;
    if (body === '' && linkUrl === null) {
      throw new BadRequestException('Нужен текст или ссылка');
    }
    const { positions, accountIds } = await this.resolveRecipients(dto);
    const saved = await this.notices.save(
      this.notices.create({
        title: dto.title,
        body,
        linkUrl,
        positions,
        accountIds,
        createdById: actor.id,
      }),
    );
    this.logger.log(
      `Обязательное уведомление #${saved.id} «${saved.title}» для ${positions.length} должностей и ${accountIds.length} сотрудников; ${actor.username}`,
    );
    return (await this.list()).find((row) => row.id === saved.id)!;
  }

  /** Снять: больше никому не показывается, отчёт остаётся. */
  async archive(id: number, actor: AuthenticatedUser): Promise<void> {
    const result = await this.notices.update(
      { id, archivedAt: IsNull() },
      { archivedAt: new Date() },
    );
    if (!result.affected) {
      throw new NotFoundException('Уведомление не найдено или уже снято');
    }
    this.logger.log(`Обязательное уведомление #${id} снято; ${actor.username}`);
  }

  /** Что ещё не принято. Логин без карточки (служебный) — ничего. */
  async pending(user: AuthenticatedUser): Promise<PendingNotice[]> {
    const account = await this.accountOf(user);
    if (account === null) return [];
    return this.notices.query<PendingNotice[]>(PENDING_SQL, [
      account.id,
      account.position,
    ]);
  }

  /**
   * «Сделал». Принять можно только то, что адресовано тебе и не снято;
   * повторное нажатие (два окна, двойной клик) — не ошибка.
   */
  async ack(id: number, user: AuthenticatedUser): Promise<void> {
    const account = await this.accountOf(user);
    if (account === null) {
      throw new ForbiddenException('К логину не привязана карточка сотрудника');
    }
    const kind = await this.notices.findOne({
      where: { id },
      select: { id: true, kind: true },
    });
    if (kind?.kind === 'zoom') {
      throw new BadRequestException(
        'У Zoom-встречи нет «Сделал» — в неё входят по кнопке «Войти в Zoom»',
      );
    }
    const pending = await this.pending(user);
    if (!pending.some((notice) => notice.id === id)) {
      const already = await this.acks.exists({
        where: { noticeId: id, accountId: account.id },
      });
      if (already) return;
      throw new NotFoundException('Уведомление не найдено');
    }
    try {
      await this.acks.insert({ noticeId: id, accountId: account.id });
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
    }
  }

  async accountOf(
    user: AuthenticatedUser,
  ): Promise<{ id: number; position: string | null } | null> {
    const [row] = await this.notices.query<
      { id: number; position: string | null }[]
    >(ACCOUNT_OF_SESSION_SQL, [user.id]);
    return row === undefined
      ? null
      : { id: Number(row.id), position: row.position };
  }

  /**
   * Получатели: должности из справочника и/или сотрудники, которым
   * уведомление дойдёт (действующие, с логином). Пусто и то и другое —
   * отказ: разослать некому.
   */
  async resolveRecipients(dto: {
    positions?: readonly string[];
    accountIds?: readonly number[];
  }): Promise<{ positions: string[]; accountIds: number[] }> {
    const positions = await this.knownPositions(dto.positions ?? []);
    const accountIds = [...new Set(dto.accountIds ?? [])];
    if (positions.length === 0 && accountIds.length === 0) {
      throw new BadRequestException('Выберите должности или сотрудников');
    }
    if (accountIds.length > 0) {
      const rows = await this.notices.query<{ id: number }[]>(
        KNOWN_CANDIDATES_SQL,
        [accountIds],
      );
      if (rows.length !== accountIds.length) {
        throw new BadRequestException(
          'Среди выбранных есть уволенные или сотрудники без логина на сайте',
        );
      }
    }
    return { positions, accountIds: accountIds.sort((a, b) => a - b) };
  }

  /** Должности — только из справочника: опечатка разослала бы никому. */
  private async knownPositions(
    positions: readonly string[],
  ): Promise<string[]> {
    const unique = [...new Set(positions)];
    const rows = await this.notices.query<{ value: string }[]>(
      KNOWN_POSITIONS_SQL,
      [unique],
    );
    const known = new Set(rows.map((row) => row.value));
    const unknown = unique.filter((title) => !known.has(title));
    if (unknown.length > 0) {
      throw new BadRequestException(
        `Нет в справочнике должностей: ${unknown.join(', ')}`,
      );
    }
    return unique.sort((a, b) => a.localeCompare(b, 'ru'));
  }
}
