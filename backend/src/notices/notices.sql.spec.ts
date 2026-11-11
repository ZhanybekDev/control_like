import { BadRequestException, NotFoundException } from '@nestjs/common';
import { randomBytes, randomInt } from 'node:crypto';
import { DataSource, In } from 'typeorm';
import { Account } from '../accounts/entities/account.entity';
import type { AuthenticatedUser } from '../auth/auth.types';
import { dataSourceOptions } from '../config/typeorm.config';
import { User } from '../users/entities/user.entity';
import {
  MandatoryNotice,
  MandatoryNoticeAck,
} from './entities/mandatory-notice.entity';
import { NoticesService } from './notices.service';

/**
 * Обязательные уведомления против настоящего PostgreSQL: кому показывается
 * (должность, действующая карточка, логин ↔ карточка по ключу логина),
 * «Сделал», отчёт «кто принял, кто нет», снятие.
 *
 * База: `control_like_test` (или TEST_DB_DATABASE).
 */
jest.setTimeout(120_000);

const TEST_DATABASE = process.env.TEST_DB_DATABASE ?? 'control_like_test';

describe('NoticesService (PostgreSQL)', () => {
  let db: DataSource;
  let notices: NoticesService;
  const suffix = randomBytes(4).toString('hex');
  const position = (base: string): string => `nt_${base}_${suffix}`;
  const accounts: number[] = [];
  const users: number[] = [];
  const created: number[] = [];
  let admin: AuthenticatedUser;

  /** Сотрудник с логином: возвращает сессию его логина. */
  const employee = async (
    fullName: string,
    title: string,
    isActive = true,
  ): Promise<AuthenticatedUser> => {
    const login = `nt_${randomBytes(4).toString('hex')}`;
    const { identifiers } = await db.getRepository(Account).insert({
      username: login,
      fullName,
      position: title,
      phone: `+996${randomInt(100000000, 999999999)}`,
      isActive,
    });
    accounts.push(Number(identifiers[0].id));
    const user = await db
      .getRepository(User)
      .save({ username: login, passwordHash: 'x', role: 'user' });
    users.push(user.id);
    return { id: user.id, username: login } as AuthenticatedUser;
  };

  beforeAll(async () => {
    if (!TEST_DATABASE.includes('test')) {
      throw new Error('Нужна тестовая база (имя содержит «test»)');
    }
    db = new DataSource({
      ...dataSourceOptions,
      database: TEST_DATABASE,
    } as typeof dataSourceOptions);
    await db.initialize();
    await db.runMigrations();
    notices = new NoticesService(
      db.getRepository(MandatoryNotice),
      db.getRepository(MandatoryNoticeAck),
    );
    for (const base of ['clerk', 'judge']) {
      await db.query(
        `INSERT INTO "config_option" ("category", "value") VALUES ('position', $1)`,
        [position(base)],
      );
    }
    admin = await employee('Админ', position('judge'));
  });

  afterAll(async () => {
    await db.getRepository(MandatoryNotice).delete({ id: In(created) });
    await db.getRepository(Account).delete({ id: In(accounts) });
    await db.getRepository(User).delete({ id: In(users) });
    await db.query(
      `DELETE FROM "config_option" WHERE "category" = 'position' AND "value" = ANY($1)`,
      [[position('clerk'), position('judge')]],
    );
    await db.destroy();
  });

  it('should_refuse_a_notice_without_text_and_link_or_with_an_unknown_position', async () => {
    await expect(
      notices.create(
        {
          title: 'Пусто',
          body: '',
          linkUrl: null,
          positions: [position('clerk')],
        },
        admin,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      notices.create(
        { title: 'Опечатка', body: 'Текст', positions: ['нет такой'] },
        admin,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  // Показывается тем, у кого должность из уведомления, пока не нажали
  // «Сделал»; после — больше не показывается, отчёт видит отметку.
  it('should_show_a_notice_by_position_until_acknowledged', async () => {
    const first = await employee('Бекова Бермет', position('clerk'));
    const second = await employee('Асанов Асан', position('clerk'));
    const other = await employee('Судья', position('judge'));
    await employee('Уволенный', position('clerk'), false);

    const notice = await notices.create(
      {
        title: 'Прочитать приказ',
        body: 'Ознакомьтесь до пятницы',
        linkUrl: 'https://example.com/order',
        positions: [position('clerk')],
      },
      admin,
    );
    created.push(notice.id);
    expect(notice).toMatchObject({ total: 2, acked: 0 });

    expect((await notices.pending(first)).map((n) => n.id)).toContain(
      notice.id,
    );
    expect((await notices.pending(other)).map((n) => n.id)).not.toContain(
      notice.id,
    );

    await notices.ack(notice.id, first);
    await notices.ack(notice.id, first); // повтор — не ошибка
    expect((await notices.pending(first)).map((n) => n.id)).not.toContain(
      notice.id,
    );
    expect((await notices.pending(second)).map((n) => n.id)).toContain(
      notice.id,
    );

    const { notice: stats, recipients } = await notices.detail(notice.id);
    expect(stats).toMatchObject({ total: 2, acked: 1 });
    // Не принявшие — первыми.
    expect(
      recipients.map((r) => [r.fullName, r.ackedAt === null ? 'нет' : 'да']),
    ).toEqual([
      ['Асанов Асан', 'нет'],
      ['Бекова Бермет', 'да'],
    ]);
  });

  it('should_refuse_to_acknowledge_someone_elses_notice', async () => {
    const [notice] = await notices.list();
    const outsider = await employee('Посторонний', position('judge'));

    await expect(notices.ack(notice.id, outsider)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  // Снятое уведомление больше не показывается, отчёт остаётся.
  it('should_stop_showing_an_archived_notice', async () => {
    const reader = await employee('Читатель', position('clerk'));
    const notice = await notices.create(
      { title: 'Временное', body: 'Текст', positions: [position('clerk')] },
      admin,
    );
    created.push(notice.id);
    expect((await notices.pending(reader)).map((n) => n.id)).toContain(
      notice.id,
    );

    await notices.archive(notice.id, admin);

    expect((await notices.pending(reader)).map((n) => n.id)).not.toContain(
      notice.id,
    );
    expect((await notices.detail(notice.id)).notice.archivedAt).not.toBeNull();
    await expect(notices.archive(notice.id, admin)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
