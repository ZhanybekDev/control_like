import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { AuthenticatedUser } from '../auth/auth.types';
import {
  effectiveSubdivision,
  type SecondmentFields,
} from '../accounts/lib/secondment';
import { isUniqueViolation } from '../common/db.constants';
import { todayIsoInAppZone } from '../common/time.constants';
import { ZoomClient } from '../zoom/zoom.client';
import { ZoomCredentialsService } from '../zoom/zoom-credentials.service';
import { ZoomApiError } from '../zoom/zoom.errors';
import { parseZoomLink } from '../zoom/zoom-link';
import type { CreateNoticeDto } from './dto/create-notice.dto';
import { MandatoryNotice } from './entities/mandatory-notice.entity';
import { ZoomRegistrant } from './entities/zoom-registrant.entity';
import { NoticesService, type NoticeView } from './notices.service';
import {
  ACCOUNT_SUBDIVISION_SQL,
  MARK_ATTENDED_SQL,
  ZOOM_JOINABLE_SQL,
  ZOOM_REPORTS_DUE_SQL,
  ZOOM_TARGETS_SQL,
} from './notices.sql';

// Разовая запланированная встреча — единственный тип, у которого регистрация
// и отчёт относятся к одному разу (PMI — 4, повторяющиеся — 3 и 8).
const SCHEDULED_MEETING = 2;
// Ограничение Zoom на имя регистранта.
const ZOOM_NAME_MAX = 64;
const MINUTE_MS = 60_000;
// Как окно показа (`ZOOM_WINDOW_BEFORE` в SQL): хост может начать пораньше.
const ZOOM_WINDOW_BEFORE_MS = 30 * MINUTE_MS;

type SubdivisionRow = SecondmentFields & { id: number };

/**
 * Zoom-встречи в обязательных уведомлениях: при создании сайт включает у
 * встречи регистрацию и регистрирует каждого получателя под названием его
 * подразделения — у каждого своя ссылка, в Zoom он входит уже подписанным.
 * Получателя, появившегося после создания (должность проставили позже),
 * регистрирует при первом клике.
 */
@Injectable()
export class ZoomNoticesService {
  private readonly logger = new Logger(ZoomNoticesService.name);
  // Двойной клик / два окна: одна регистрация на человека. Бэкенд — один
  // процесс, очереди в памяти достаточно; уникальный индекс — страховка.
  private readonly joining = new Map<string, Promise<string>>();

  constructor(
    private readonly db: DataSource,
    private readonly notices: NoticesService,
    private readonly zoom: ZoomClient,
    private readonly credentials: ZoomCredentialsService,
  ) {}

  /**
   * Сначала всё в Zoom (регистрация включена, получатели зарегистрированы),
   * потом одной транзакцией в базу: сбой Zoom — уведомления нет вовсе.
   */
  async create(
    dto: CreateNoticeDto,
    actor: AuthenticatedUser,
  ): Promise<NoticeView> {
    if (dto.pssiRoster === true) {
      throw new BadRequestException(
        'Сверка состава ПССИ бывает только у обычного уведомления, не у Zoom-встречи',
      );
    }
    const link = dto.linkUrl ? parseZoomLink(dto.linkUrl) : null;
    if (link === null) {
      throw new BadRequestException(
        'Нужна ссылка на встречу Zoom вида https://…zoom.us/j/… — личная комната не подойдёт',
      );
    }
    const { positions, accountIds } = await this.notices.resolveRecipients(dto);
    const creds = this.credentials.requireCredentials();

    const meeting = await zoomCall(() =>
      this.zoom.getMeeting(creds, link.meetingId),
    );
    if (meeting.type !== SCHEDULED_MEETING || meeting.startTime === null) {
      throw new BadRequestException(
        'Нужна разовая запланированная встреча Zoom с датой и временем — личная комната и повторяющиеся встречи не подойдут',
      );
    }
    const startsAt = meeting.startTime;
    const endsAt = new Date(
      startsAt.getTime() + meeting.durationMinutes * MINUTE_MS,
    );
    if (endsAt.getTime() <= Date.now()) {
      throw new BadRequestException(
        'Встреча в Zoom уже закончилась — нужна предстоящая встреча',
      );
    }
    const onDate = todayIsoInAppZone(startsAt);

    const targets = await this.db.query<SubdivisionRow[]>(ZOOM_TARGETS_SQL, [
      positions,
      accountIds,
    ]);
    const byEmail = new Map(
      targets.map((row) => [registrantEmail(row.id), row]),
    );
    const registered = await zoomCall(async () => {
      await this.zoom.enableRegistration(creds, link.meetingId);
      return this.zoom.addRegistrants(
        creds,
        link.meetingId,
        targets.map((row) => ({
          email: registrantEmail(row.id),
          firstName: zoomName(row, onDate),
        })),
      );
    });

    const id = await this.db.transaction(async (manager) => {
      const saved = await manager.getRepository(MandatoryNotice).save(
        manager.getRepository(MandatoryNotice).create({
          kind: 'zoom',
          title: dto.title,
          body: dto.body ?? '',
          titleKy: dto.titleKy ?? null,
          bodyKy: dto.bodyKy ?? null,
          linkUrl: dto.linkUrl ?? null,
          positions,
          accountIds,
          zoomMeetingId: link.meetingId,
          startsAt,
          endsAt,
          createdById: actor.id,
        }),
      );
      const rows = registered.flatMap((r) => {
        const account = byEmail.get(r.email.toLowerCase());
        return account === undefined
          ? []
          : [
              {
                noticeId: saved.id,
                accountId: Number(account.id),
                registrantId: r.registrantId,
                joinUrl: r.joinUrl,
              },
            ];
      });
      if (rows.length > 0) {
        await manager.getRepository(ZoomRegistrant).insert(rows);
      }
      return saved.id;
    });
    this.logger.log(
      `Zoom-уведомление #${id} «${dto.title}», встреча ${link.meetingId}, зарегистрировано ${registered.length}; ${actor.username}`,
    );
    return (await this.notices.list()).find((row) => row.id === id)!;
  }

  /**
   * Личная ссылка человека: регистрирует в Zoom, если его ещё нет, отмечает
   * переход. Встреча не его, снята или закончилась — 404.
   */
  async join(id: number, user: AuthenticatedUser): Promise<string> {
    const account = await this.notices.accountOf(user);
    if (account === null) {
      throw new ForbiddenException('К логину не привязана карточка сотрудника');
    }
    const key = `${id}:${account.id}`;
    const running = this.joining.get(key);
    if (running) return running;
    const work = this.joinNow(id, account).finally(() =>
      this.joining.delete(key),
    );
    this.joining.set(key, work);
    return work;
  }

  /**
   * Забирает у Zoom отчёт об участниках и отмечает, кто был. Отчёт ещё не
   * готов или Zoom недоступен — ошибка записывается в уведомление, прежние
   * отметки остаются; повтор — по крону или кнопкой.
   */
  async fetchReport(id: number): Promise<void> {
    const notice = await this.db
      .getRepository(MandatoryNotice)
      .findOne({ where: { id, kind: 'zoom' } });
    if (
      notice === null ||
      notice.zoomMeetingId === null ||
      notice.startsAt === null ||
      notice.endsAt === null
    ) {
      throw new NotFoundException('Zoom-встреча не найдена');
    }
    const repo = this.db.getRepository(MandatoryNotice);
    let participants: { registrantId: string | null }[];
    try {
      participants = await this.zoom.listParticipants(
        this.credentials.requireCredentials(),
        notice.zoomMeetingId,
        // Сеансы, начавшиеся в окне встречи: пробный запуск накануне не в счёт.
        {
          from: new Date(notice.startsAt.getTime() - ZOOM_WINDOW_BEFORE_MS),
          to: notice.endsAt,
        },
      );
    } catch (error) {
      if (!(error instanceof ZoomApiError)) throw error;
      await repo.update({ id }, { zoomReportError: error.message });
      return;
    }
    const registrantIds = participants
      .map((p) => p.registrantId)
      .filter((value): value is string => value !== null);
    await this.db.transaction(async (manager) => {
      await manager.query(MARK_ATTENDED_SQL, [id, registrantIds]);
      await manager
        .getRepository(MandatoryNotice)
        .update({ id }, { zoomReportAt: new Date(), zoomReportError: null });
    });
  }

  /** Отчёты закончившихся встреч; сбой одной не останавливает остальные. */
  async fetchDueReports(now: Date): Promise<number> {
    const due = await this.db.query<{ id: number }[]>(ZOOM_REPORTS_DUE_SQL, [
      now,
    ]);
    let fetched = 0;
    for (const { id } of due) {
      try {
        await this.fetchReport(Number(id));
        fetched += 1;
      } catch (error) {
        this.logger.error(`Отчёт Zoom для уведомления #${id} не забран`, error);
      }
    }
    return fetched;
  }

  private async joinNow(
    id: number,
    account: { id: number; position: string | null },
  ): Promise<string> {
    const [notice] = await this.db.query<
      { id: number; zoomMeetingId: string }[]
    >(ZOOM_JOINABLE_SQL, [id, account.id, account.position ?? '']);
    if (notice === undefined) {
      throw new NotFoundException('Встреча не найдена или уже закончилась');
    }
    const repo = this.db.getRepository(ZoomRegistrant);
    let row = await repo.findOne({
      where: { noticeId: id, accountId: account.id },
    });
    if (row === null) {
      row = await this.register(id, notice.zoomMeetingId, account.id);
    }
    if (row.clickedAt === null) {
      await repo.update({ id: row.id }, { clickedAt: new Date() });
    }
    return row.joinUrl;
  }

  private async register(
    noticeId: number,
    meetingId: string,
    accountId: number,
  ): Promise<ZoomRegistrant> {
    const creds = this.credentials.requireCredentials();
    const [target] = await this.db.query<SubdivisionRow[]>(
      ACCOUNT_SUBDIVISION_SQL,
      [accountId],
    );
    const registered = await zoomCall(
      () =>
        this.zoom.addRegistrant(creds, meetingId, {
          email: registrantEmail(accountId),
          firstName: zoomName(target, todayIsoInAppZone()),
        }),
      (message) => new ServiceUnavailableException(`Zoom: ${message}`),
    );
    const repo = this.db.getRepository(ZoomRegistrant);
    try {
      await repo.insert({
        noticeId,
        accountId,
        registrantId: registered.registrantId,
        joinUrl: registered.joinUrl,
      });
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
    }
    return repo.findOneOrFail({ where: { noticeId, accountId } });
  }
}

/** Служебный адрес регистранта: однозначно привязан к карточке, писем на него нет. */
function registrantEmail(accountId: number): string {
  return `acc-${accountId}@zoom.ssi-dev.com`;
}

/** Имя в Zoom — действующее подразделение, как записано в «Конфигурации». */
function zoomName(row: SubdivisionRow, onDate: string): string {
  return effectiveSubdivision(row, onDate).slice(0, ZOOM_NAME_MAX);
}

/** Ошибка Zoom — понятным текстом администратору, а не 500. */
async function zoomCall<T>(
  run: () => Promise<T>,
  wrap: (message: string) => Error = (message) =>
    new BadRequestException(`Zoom: ${message}`),
): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof ZoomApiError) throw wrap(error.message);
    throw error;
  }
}
