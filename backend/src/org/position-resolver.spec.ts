import type { Repository } from 'typeorm';
import { PG_UNIQUE_VIOLATION } from '../common/db.constants';
import type { OrgPosition } from './entities/org-position.entity';
import {
  isSeatTaken,
  ONE_HOLDER_PER_POSITION,
  positionKey,
  resolvePositionId,
} from './position-resolver';

describe('resolvePositionId', () => {
  const positions = {
    findOne: jest.fn(),
    query: jest.fn(),
    create: jest.fn((row: object) => row),
    save: jest.fn(),
  };
  const repository = positions as unknown as Repository<OrgPosition>;

  beforeEach(() => {
    jest.resetAllMocks();
    positions.create.mockImplementation((row: object) => row);
  });

  it('should_drop_the_position_when_the_title_is_empty', async () => {
    await expect(
      resolvePositionId(repository, { positionId: 7 }, 'ПССИ Нарын', '  '),
    ).resolves.toBeNull();
    expect(positions.findOne).not.toHaveBeenCalled();
    expect(positions.query).not.toHaveBeenCalled();
  });

  // Карточка уже стоит на месте с той же парой — с места не сходит: правка
  // телефона в карточке не должна пересаживать человека на соседнее место.
  it('should_keep_the_held_position_when_the_pair_did_not_change', async () => {
    positions.findOne.mockResolvedValue({
      id: 7,
      title: 'Инспектор',
      pssiName: 'ПССИ Нарын',
    });

    await expect(
      resolvePositionId(
        repository,
        { positionId: 7 },
        'ПССИ Нарын',
        ' Инспектор ',
      ),
    ).resolves.toBe(7);
    expect(positions.query).not.toHaveBeenCalled();
    expect(positions.save).not.toHaveBeenCalled();
  });

  // Сменилась пара — прежнее место отпускается, а человек садится на
  // свободное с новой парой: преемник наследует место ушедшего вместе с
  // подчинёнными, а не заводит рядом ещё одно.
  it('should_take_a_vacant_position_when_the_pair_changed', async () => {
    positions.findOne.mockResolvedValue({
      id: 7,
      title: 'Инспектор',
      pssiName: 'ПССИ Нарын',
    });
    positions.query.mockResolvedValue([{ id: 12 }]);

    await expect(
      resolvePositionId(repository, { positionId: 7 }, 'ПССИ Ош', 'Инспектор'),
    ).resolves.toBe(12);
    expect(positions.query).toHaveBeenCalledWith(expect.any(String), [
      'ПССИ Ош',
      'Инспектор',
    ]);
    expect(positions.save).not.toHaveBeenCalled();
  });

  it('should_take_a_vacant_position_for_a_card_that_held_none', async () => {
    positions.query.mockResolvedValue([{ id: 12 }]);

    await expect(
      resolvePositionId(repository, null, 'ПССИ Ош', 'Инспектор'),
    ).resolves.toBe(12);
    expect(positions.findOne).not.toHaveBeenCalled();
  });

  // Свободного места нет — заводится новое, корнем: кому оно подчиняется,
  // скажет кадровик, угадывать по названию нельзя.
  it('should_create_a_root_position_when_nothing_is_vacant', async () => {
    positions.query.mockResolvedValue([]);
    positions.save.mockResolvedValue({ id: 30 });

    await expect(
      resolvePositionId(repository, null, 'ПССИ Ош', 'Инспектор'),
    ).resolves.toBe(30);
    expect(positions.save).toHaveBeenCalledWith({
      pssiName: 'ПССИ Ош',
      title: 'Инспектор',
    });
  });

  // Держатель, чьё место удалили мимо приложения, — как без места вовсе.
  it('should_search_afresh_when_the_held_position_no_longer_exists', async () => {
    positions.findOne.mockResolvedValue(null);
    positions.query.mockResolvedValue([{ id: 12 }]);

    await expect(
      resolvePositionId(repository, { positionId: 7 }, 'ПССИ Ош', 'Инспектор'),
    ).resolves.toBe(12);
  });
});

describe('positionKey', () => {
  it('should_trim_the_title_and_refuse_an_empty_one', () => {
    expect(positionKey('ПССИ Нарын', ' Инспектор ')).toEqual({
      pssiName: 'ПССИ Нарын',
      title: 'Инспектор',
    });
    expect(positionKey('ПССИ Нарын', '')).toBeNull();
    expect(positionKey('ПССИ Нарын', null)).toBeNull();
  });
});

describe('isSeatTaken', () => {
  it('should_recognise_the_one_holder_index_wherever_the_driver_put_it', () => {
    expect(
      isSeatTaken({
        code: PG_UNIQUE_VIOLATION,
        constraint: ONE_HOLDER_PER_POSITION,
      }),
    ).toBe(true);
    expect(
      isSeatTaken({
        driverError: {
          code: PG_UNIQUE_VIOLATION,
          constraint: ONE_HOLDER_PER_POSITION,
        },
      }),
    ).toBe(true);
  });

  // Уникальность логина — другой ответ (409), и глотать её под видом гонки за
  // место нельзя.
  it('should_ignore_other_unique_violations', () => {
    expect(
      isSeatTaken({
        code: PG_UNIQUE_VIOLATION,
        constraint: 'UQ_account_username',
      }),
    ).toBe(false);
    expect(isSeatTaken(new Error('boom'))).toBe(false);
    expect(isSeatTaken(null)).toBe(false);
  });
});
