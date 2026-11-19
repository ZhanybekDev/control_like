import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import type { AuthenticatedUser } from '../auth/auth.types';
import { StorageService, type StoredObject } from '../storage/storage.service';
import type { RosterChangesDto } from './dto/roster-changes.dto';
import { MandatoryNotice } from './entities/mandatory-notice.entity';
import {
  NoticesService,
  type RosterEntry,
  type RosterSecondment,
} from './notices.service';
import {
  INSERT_ROSTER_CHANGES_SQL,
  LATEST_ROSTER_CHANGES_SQL,
} from './notices.sql';

export const JSON_MIME = 'application/json; charset=utf-8';

/**
 * Что лежит в хранилище: правки старшего и список, к которому они сделаны.
 * Вычеркнутые и командированные — целыми строками списка, чтобы файл читался
 * сам по себе, даже когда карточки уже поправили.
 */
export interface StoredRosterChanges {
  version: 1;
  noticeId: number;
  submittedAt: string;
  sender: { accountId: number; pssiName: string };
  roster: RosterEntry[];
  removed: RosterEntry[];
  seconded: {
    person: RosterEntry;
    /** Что знает сайт; `null` — о командировке сайт не знает. */
    site: RosterSecondment | null;
    /** Что отметил старший: куда (у прикомандированного к нам — откуда). */
    pssiName: string;
  }[];
  added: { fullName: string; position: string; phone: string | null }[];
}

export interface RosterChangesDownload {
  object: StoredObject;
  fileName: string;
}

interface LatestRosterChangesRow {
  objectKey: string;
  createdAt: Date;
  pssiName: string | null;
  fullName: string | null;
}

/**
 * Правки к сверке состава ПССИ. Старший скачивает исправленный Word — его
 * правки тихо уходят сюда, в хранилище, чтобы ответственный видел их, даже
 * если файл в WhatsApp не прислали.
 */
@Injectable()
export class RosterChangesService {
  constructor(
    @InjectRepository(MandatoryNotice)
    private readonly notices: Repository<MandatoryNotice>,
    private readonly noticesService: NoticesService,
    private readonly storage: StorageService,
  ) {}

  /** Принять правки от получателя, у которого эта сверка ещё открыта. */
  async save(
    id: number,
    user: AuthenticatedUser,
    changes: RosterChangesDto,
  ): Promise<void> {
    const account = await this.noticesService.accountOf(user);
    if (account === null) {
      throw new ForbiddenException('К логину не привязана карточка сотрудника');
    }
    const notice = (await this.noticesService.pending(user)).find(
      (candidate) => candidate.id === id,
    );
    if (notice === undefined)
      throw new NotFoundException('Уведомление не найдено');
    if (!notice.pssiRoster) {
      throw new BadRequestException('У этого уведомления нет сверки списка');
    }
    const byId = new Map(
      notice.roster.map((entry) => [entry.accountId, entry]),
    );
    const inRoster = (accountId: number): RosterEntry => {
      const entry = byId.get(accountId);
      if (entry === undefined) {
        throw new BadRequestException(
          `Сотрудника #${accountId} нет в списке вашего ПССИ`,
        );
      }
      return entry;
    };

    const record: StoredRosterChanges = {
      version: 1,
      noticeId: id,
      submittedAt: new Date().toISOString(),
      sender: { accountId: account.id, pssiName: notice.pssiName },
      roster: notice.roster,
      removed: changes.removed.map(inRoster),
      seconded: changes.seconded.map((mark) => {
        const person = inRoster(mark.accountId);
        return { person, site: person.secondment, pssiName: mark.pssiName };
      }),
      added: changes.added.map((person) => ({
        fullName: person.fullName.trim(),
        position: person.position,
        phone: person.phone,
      })),
    };
    const objectKey = `notices/${id}/roster/${account.id}/${Date.now()}.json`;
    await this.storage.putBuffer(
      objectKey,
      Buffer.from(JSON.stringify(record, null, 2), 'utf8'),
      JSON_MIME,
    );
    await this.notices.query(INSERT_ROSTER_CHANGES_SQL, [
      id,
      account.id,
      objectKey,
    ]);
  }

  /** Последние правки получателя — админу. */
  async latest(id: number, accountId: number): Promise<RosterChangesDownload> {
    const [row] = await this.notices.query<LatestRosterChangesRow[]>(
      LATEST_ROSTER_CHANGES_SQL,
      [id, accountId],
    );
    if (row === undefined) throw new NotFoundException('Правок не присылали');
    const object = await this.storage.get(row.objectKey, null);
    const day = new Date(row.createdAt).toISOString().slice(0, 10);
    const who = [row.pssiName, row.fullName].filter(Boolean).join(' ');
    return { object, fileName: `${who || `account-${accountId}`} ${day}.json` };
  }
}
