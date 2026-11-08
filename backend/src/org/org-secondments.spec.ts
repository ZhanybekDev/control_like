import { OrgService } from './org.service';
import { OrgController } from './org.controller';
import { OrgMetricsService } from './org-metrics.service';
import { OrgNudgeService } from './org-nudge.service';
import { OrgPosition } from './entities/org-position.entity';
import { Account } from '../accounts/entities/account.entity';
import { ConfigOption } from '../config-options/entities/config-option.entity';
import { Repository } from 'typeorm';
import type { AuthenticatedUser } from '../auth/auth.types';
import { secondmentPeriod } from './month-range';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { OrgSecondmentsQuery } from './dto/org-secondments.query';
import { OrgMetricsQuery } from './dto/org-metrics.query';

const actor = (
  permissions: string[] = [],
  isSuperuser = false,
): AuthenticatedUser => ({
  id: 1,
  username: 'test',
  role: 'user',
  roleName: 'User',
  permissions,
  isSuperuser,
  mustChangePassword: false,
});
describe('secondment period and authorization', () => {
  const positions = { query: jest.fn().mockResolvedValue([]) };
  const service = new OrgService(
    positions as unknown as Repository<OrgPosition>,
    {} as Repository<Account>,
    {} as Repository<ConfigOption>,
  );
  const controller = new OrgController(
    service,
    {} as OrgMetricsService,
    {} as OrgNudgeService,
  );
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-10-21T20:00:00Z'));
    positions.query.mockClear();
  });
  afterEach(() => jest.useRealTimers());
  it('uses the app date, caps the current month and leaves a future interval empty', () => {
    expect(secondmentPeriod()).toEqual({
      first: '2026-10-22',
      last: '2026-10-22',
    });
    expect(secondmentPeriod('2026-10')).toEqual({
      first: '2026-10-01',
      last: '2026-10-22',
    });
    expect(secondmentPeriod('2026-09')).toEqual({
      first: '2026-09-01',
      last: '2026-09-30',
    });
    expect(secondmentPeriod('2026-11')).toEqual({
      first: '2026-11-01',
      last: '2026-10-22',
    });
  });
  it.each([
    [actor(), '2026-10', false, false],
    [actor(['accounts.view']), '2026-10', true, false],
    [actor(['org.view']), '2026-10', false, true],
    [actor([], true), '2026-10', true, true],
    [actor([], true), undefined, true, false],
  ])(
    'the server controls both role and metric fields',
    async (user, month, withRole, withMetrics) => {
      await controller.secondments(user, { month });
      const parameters = (
        positions.query.mock.calls as unknown as [string, unknown[]][]
      )[0][1];
      expect(parameters[2]).toBe(withRole);
      expect(parameters[5]).toBe(withMetrics);
    },
  );
  it('rejects malformed months and boolean query values, while preserving positive real position IDs', async () => {
    expect(
      await validate(
        plainToInstance(OrgSecondmentsQuery, { month: '2026-13' }),
      ),
    ).not.toEqual([]);
    expect(
      await validate(
        plainToInstance(OrgMetricsQuery, {
          month: '2026-10',
          nodeIds: '1,2',
          includeSecondments: 'true',
        }),
      ),
    ).toEqual([]);
    expect(
      await validate(
        plainToInstance(OrgMetricsQuery, {
          month: '2026-10',
          nodeIds: '-31',
          includeSecondments: 'false',
        }),
      ),
    ).not.toEqual([]);
    expect(
      await validate(
        plainToInstance(OrgMetricsQuery, {
          month: '2026-10',
          nodeIds: '1',
          includeSecondments: 'yes',
        }),
      ),
    ).not.toEqual([]);
  });
});
