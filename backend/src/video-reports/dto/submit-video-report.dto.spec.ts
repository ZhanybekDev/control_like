import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { VALIDATION_PIPE_OPTIONS } from '../../common/validation-pipe.options';
import { StartSessionDto } from './start-session.dto';
import { SubmitVideoReportDto } from './submit-video-report.dto';
import {
  ListVideoReportsQuery,
  VideoVisitMapQuery,
} from './video-report.queries';

const pipe = new ValidationPipe(VALIDATION_PIPE_OPTIONS);

const body = (
  value: Record<string, unknown>,
  metatype: new () => object = SubmitVideoReportDto,
): Promise<unknown> =>
  pipe.transform(value, { type: 'body', metatype, data: '' });

// Поля multipart приходят строками — так их и подаём.
const FIELDS = {
  region: 'Чуйская область',
  locality: 'Аламедин',
  street: 'ул. Ленина 5',
};

describe('SubmitVideoReportDto', () => {
  it('приводит строковые координаты к числам', async () => {
    const dto = (await body({
      ...FIELDS,
      latitude: '42.87',
      longitude: '74.59',
      accuracyM: '12.5',
    })) as SubmitVideoReportDto;

    expect(dto.latitude).toBe(42.87);
    expect(dto.longitude).toBe(74.59);
    expect(dto.accuracyM).toBe(12.5);
  });

  // Отсутствие координат — не ошибка формата: его отбивает сервис 422
  // `POSITION_REQUIRED` (см. `video-reports.service.spec.ts`).
  it('без координат проходит', async () => {
    const dto = (await body(FIELDS)) as SubmitVideoReportDto;

    expect(dto.latitude).toBeUndefined();
  });

  // Дело берётся только из подписанной сессии.
  it('поле caseNumber — 400', async () => {
    await expect(
      body({ ...FIELDS, caseNumber: 'ДРУГОЕ-1' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('пустое поле координаты — 400, а не ноль', async () => {
    await expect(
      body({ ...FIELDS, latitude: '', longitude: '' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('широта без долготы — 400', async () => {
    await expect(body({ ...FIELDS, latitude: '42.8' })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('координата вне диапазона — 400', async () => {
    await expect(
      body({ ...FIELDS, latitude: '91', longitude: '74' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  // Перевод строки в адресе ломал бы строки на кадре и сводку КПД.
  it('перевод строки в адресе — 400', async () => {
    await expect(
      body({ ...FIELDS, street: 'Ленина 5\n\nРанее написанный КПД:' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('пустая область — 400', async () => {
    await expect(body({ ...FIELDS, region: '  ' })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });
});

describe('StartSessionDto', () => {
  it('номер длиннее колонки — 400', async () => {
    await expect(
      body({ caseNumber: '1'.repeat(65) }, StartSessionDto),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  // Пустой номер — забота сервиса (422 после нормализации), не DTO.
  it('пустой номер пропускает дальше', async () => {
    await expect(body({ caseNumber: '' }, StartSessionDto)).resolves.toEqual({
      caseNumber: '',
    });
  });
});

describe('ListVideoReportsQuery', () => {
  const query = (value: Record<string, unknown>): Promise<unknown> =>
    pipe.transform(value, {
      type: 'query',
      metatype: ListVideoReportsQuery,
      data: '',
    });

  it('по умолчанию первая страница из 20', async () => {
    const dto = (await query({})) as ListVideoReportsQuery;

    expect(dto.limit).toBe(20);
    expect(dto.offset).toBe(0);
  });

  it('страница больше 50 — 400', async () => {
    await expect(query({ limit: '51' })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('несуществующая дата — 400', async () => {
    await expect(query({ day: '2026-02-31' })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });
});

describe('VideoVisitMapQuery', () => {
  const query = (value: Record<string, unknown>): Promise<unknown> =>
    pipe.transform(value, {
      type: 'query',
      metatype: VideoVisitMapQuery,
      data: '',
    });

  it('день и фильтры списка проходят', async () => {
    const dto = (await query({
      day: ' 2026-11-18 ',
      pssi: ' Ленинский ПССИ ',
      case: '12-34',
    })) as VideoVisitMapQuery;

    expect(dto).toEqual({
      day: '2026-11-18',
      pssi: 'Ленинский ПССИ',
      case: '12-34',
    });
  });

  // Без дня карта стала бы всей историей выездов.
  it('без дня — 400', async () => {
    await expect(query({ pssi: 'Ленинский ПССИ' })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('несуществующая дата — 400', async () => {
    await expect(query({ day: '2026-02-31' })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  // Карта без постраничности: параметры списка ей чужие.
  it.each([['limit'], ['offset'], ['accountId']])(
    'параметр списка %s — 400',
    async (field) => {
      await expect(
        query({ day: '2026-11-18', [field]: '1' }),
      ).rejects.toBeInstanceOf(BadRequestException);
    },
  );
});
