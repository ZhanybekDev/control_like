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
import { todayIsoInAppZone } from '../common/time.constants';
import type { CreateNoticeDto } from './dto/create-notice.dto';
import {
  MandatoryNotice,
  MandatoryNoticeAck,
  type NoticeAnswer,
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
  PSSI_ROSTER_SQL,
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
  titleKy: string | null;
  bodyKy: string | null;
  pssiRoster: boolean;
  total: number;
  /** Нажали «Сделал»; у Zoom-встречи — были на встрече по отчёту Zoom. */
  acked: number;
  /** Zoom: перешли по личной ссылке с сайта. */
  clicked: number;
  /** Сверка состава: ответили «Есть расхождения». */
  mismatched: number;
}

export interface NoticeRecipient {
  accountId: number;
  fullName: string | null;
  position: string | null;
  pssiName: string | null;
  phone: string | null;
  ackedAt: Date | null;
  /** Ответ на сверку состава ПССИ; `null` — не ответил или уведомление обычное. */
  answer: NoticeAnswer | null;
  /** Zoom: когда перешёл по личной ссылке; `null` — не переходил. */
  clickedAt: Date | null;
  /** Сверка: когда последний раз прислал правки к списку; `null` — не присылал. */
  rosterChangesAt: Date | null;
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

/** Сотрудник в списке состава ПССИ. */
/**
 * Командировка сотрудника из списка: `out` — наш, работает в другом ПССИ;
 * `in` — из другого ПССИ, работает у нас. `pssiName` — второй ПССИ.
 */
export interface RosterSecondment {
  direction: 'out' | 'in';
  pssiName: string;
  from: string;
  until: string | null;
}

export interface RosterEntry {
  accountId: number;
  fullName: string | null;
  position: string | null;
  phone: string | null;
  secondment: RosterSecondment | null;
}

interface RosterRow {
  accountId: number;
  fullName: string | null;
  position: string | null;
  phone: string | null;
  secondment: 'out' | 'in' | null;
  secondmentPssi: string | null;
  secondedFrom: string | null;
  secondedUntil: string | null;
}

interface PendingNoticeRow {
  id: number;
  kind: NoticeKind;
  title: string;
  body: string;
  titleKy: string | null;
  bodyKy: string | null;
  linkUrl: string | null;
  createdAt: Date;
  startsAt: Date | null;
  endsAt: Date | null;
  pssiRoster: boolean;
}

/** У сверки состава — ПССИ получателя и его действующие сотрудники. */
export type PendingNotice = Omit<PendingNoticeRow, 'pssiRoster'> &
  (
    | { pssiRoster: true; pssiName: string; roster: RosterEntry[] }
    | { pssiRoster: false; pssiName: null; roster: null }
  );

interface SessionAccount {
  id: number;
  position: string | null;
  pssiName: string;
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
    if (dto.pssiRoster === true && linkUrl === null) {
      throw new BadRequestException(
        'Для сверки нужна ссылка, куда отправлять исправленный список',
      );
    }
    const { positions, accountIds } = await this.resolveRecipients(dto);
    const saved = await this.notices.save(
      this.notices.create({
        title: dto.title,
        body,
        titleKy: dto.titleKy ?? null,
        bodyKy: dto.bodyKy ?? null,
        pssiRoster: dto.pssiRoster ?? false,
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

  /**
   * Что ещё не принято. Логин без карточки (служебный) — ничего. У сверки
   * состава — список ПССИ получателя: тот, где он числится сейчас.
   */
  async pending(user: AuthenticatedUser): Promise<PendingNotice[]> {
    const account = await this.accountOf(user);
    if (account === null) return [];
    const rows = await this.notices.query<PendingNoticeRow[]>(PENDING_SQL, [
      account.id,
      account.position,
    ]);
    // Состав один на все сверки получателя — запрашивается не больше раза.
    let roster: RosterEntry[] | undefined;
    const result: PendingNotice[] = [];
    for (const row of rows) {
      if (row.pssiRoster) {
        roster ??= await this.roster(account.pssiName);
        result.push({
          ...row,
          pssiRoster: true,
          pssiName: account.pssiName,
          roster,
        });
      } else {
        result.push({
          ...row,
          pssiRoster: false,
          pssiName: null,
          roster: null,
        });
      }
    }
    return result;
  }

  private async roster(pssiName: string): Promise<RosterEntry[]> {
    const rows = await this.notices.query<RosterRow[]>(PSSI_ROSTER_SQL, [
      pssiName,
      todayIsoInAppZone(),
    ]);
    return rows.map((row) => ({
      accountId: Number(row.accountId),
      fullName: row.fullName,
      position: row.position,
      phone: row.phone,
      secondment: rosterSecondment(row),
    }));
  }

  /**
   * «Сделал». Принять можно только то, что адресовано тебе и не снято;
   * повторное нажатие (два окна, двойной клик) — не ошибка, первый ответ
   * остаётся. У сверки состава ПССИ ответ обязателен, у остальных — запрещён.
   */
  async ack(
    id: number,
    user: AuthenticatedUser,
    answer?: NoticeAnswer,
  ): Promise<void> {
    const account = await this.accountOf(user);
    if (account === null) {
      throw new ForbiddenException('К логину не привязана карточка сотрудника');
    }
    const notice = await this.notices.findOne({
      where: { id },
      select: { id: true, kind: true, pssiRoster: true },
    });
    if (notice?.kind === 'zoom') {
      throw new BadRequestException(
        'У Zoom-встречи нет «Сделал» — в неё входят по кнопке «Войти в Zoom»',
      );
    }
    if (notice?.pssiRoster === true && answer === undefined) {
      throw new BadRequestException(
        'Ответьте, верен ли список сотрудников ПССИ',
      );
    }
    if (notice?.pssiRoster === false && answer !== undefined) {
      throw new BadRequestException('У этого уведомления нет вопроса');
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
      await this.acks.insert({
        noticeId: id,
        accountId: account.id,
        answer: answer ?? null,
      });
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
    }
  }

  async accountOf(user: AuthenticatedUser): Promise<SessionAccount | null> {
    const [row] = await this.notices.query<SessionAccount[]>(
      ACCOUNT_OF_SESSION_SQL,
      [user.id],
    );
    return row === undefined
      ? null
      : { id: Number(row.id), position: row.position, pssiName: row.pssiName };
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

/** Командировка из строки запроса; SQL ставит направление только действующей. */
function rosterSecondment(row: RosterRow): RosterSecondment | null {
  if (row.secondment === null) return null;
  if (row.secondmentPssi === null || row.secondedFrom === null) {
    throw new Error(
      `Командировка карточки #${row.accountId} без ПССИ или даты начала`,
    );
  }
  return {
    direction: row.secondment,
    pssiName: row.secondmentPssi,
    from: row.secondedFrom,
    until: row.secondedUntil,
  };
}
