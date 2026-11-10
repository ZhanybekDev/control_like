import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { Test } from '@nestjs/testing';
import { PERMISSIONS_KEY } from '../auth/auth.constants';
import { VALIDATION_PIPE_OPTIONS } from '../common/validation-pipe.options';
import { UpdateGraphTokenDto } from './dto/update-graph-token.dto';
import { InstagramGraphController } from './instagram-graph.controller';
import { InstagramGraphProfileService } from './instagram-graph-profile.service';
import { InstagramGraphTokenService } from './instagram-graph-token.service';

const STATUS = {
  configured: true,
  userId: '1784',
  username: 'ssi.gp.kg',
  tokenRefreshedAt: '2026-11-08T04:00:00.000Z',
  tokenExpiresAt: null,
  lastSyncAt: null,
  lastError: null,
  refreshError: null,
};

// Так же, как глобальный ValidationPipe в main.ts.
async function validated(
  payload: object,
): Promise<{ dto: UpdateGraphTokenDto; errors: string[] }> {
  const dto = plainToInstance(UpdateGraphTokenDto, payload);
  const errors = await validate(dto, {
    whitelist: VALIDATION_PIPE_OPTIONS.whitelist,
    forbidNonWhitelisted: VALIDATION_PIPE_OPTIONS.forbidNonWhitelisted,
  });
  return { dto, errors: errors.map((error) => error.property) };
}

describe('InstagramGraphController', () => {
  let controller: InstagramGraphController;
  const tokens = {
    getStatus: jest.fn(() => STATUS),
    save: jest.fn(() => Promise.resolve(STATUS)),
  };
  const profile = {
    getProfile: jest.fn(),
    getPicture: jest.fn(),
  };

  interface FakeResponse {
    status: jest.Mock<FakeResponse, [number]>;
    end: jest.Mock<FakeResponse, []>;
    setHeader: jest.Mock<FakeResponse, [string, string]>;
    send: jest.Mock<FakeResponse, [Buffer]>;
  }

  function fakeResponse(): FakeResponse {
    const res = {} as FakeResponse;
    res.status = jest.fn<FakeResponse, [number]>(() => res);
    res.end = jest.fn<FakeResponse, []>(() => res);
    res.setHeader = jest.fn<FakeResponse, [string, string]>(() => res);
    res.send = jest.fn<FakeResponse, [Buffer]>(() => res);
    return res;
  }

  beforeEach(async () => {
    jest.clearAllMocks();
    const module = await Test.createTestingModule({
      controllers: [InstagramGraphController],
      providers: [
        { provide: InstagramGraphTokenService, useValue: tokens },
        { provide: InstagramGraphProfileService, useValue: profile },
      ],
    }).compile();
    controller = module.get(InstagramGraphController);
  });

  it('should_return_the_status', () => {
    expect(controller.status()).toEqual(STATUS);
  });

  it('should_save_the_token_and_answer_with_the_fresh_status', async () => {
    await expect(
      controller.saveToken({ token: 'IGAA-long-lived-token-0001' }),
    ).resolves.toEqual(STATUS);
    expect(tokens.save).toHaveBeenCalledWith('IGAA-long-lived-token-0001');
  });

  // Забытый декоратор открыл бы статус и запись токена любому сотруднику.
  it.each(['status', 'saveToken'] as const)(
    'should_restrict_%s_to_monitoring_managers',
    (handler) => {
      expect(
        Reflect.getMetadata(
          PERMISSIONS_KEY,
          InstagramGraphController.prototype[handler],
        ),
      ).toEqual(['monitoring.manage']);
    },
  );

  // Профиль публичен в самом Instagram — его видит каждый, кому открыт
  // «Мониторинг», а не только администратор.
  it.each(['getProfile', 'getPicture'] as const)(
    'should_open_%s_to_monitoring_viewers',
    (handler) => {
      expect(
        Reflect.getMetadata(
          PERMISSIONS_KEY,
          InstagramGraphController.prototype[handler],
        ),
      ).toEqual(['monitoring.view']);
    },
  );

  it('should_send_the_cached_avatar_with_its_type', async () => {
    const buffer = Buffer.from('jpeg');
    profile.getPicture.mockResolvedValue({ buffer, mime: 'image/jpeg' });
    const res = fakeResponse();

    await controller.getPicture(res as never);

    expect(res.setHeader).toHaveBeenCalledWith('Content-Type', 'image/jpeg');
    expect(res.send).toHaveBeenCalledWith(buffer);
  });

  it('should_answer_404_when_there_is_no_avatar', async () => {
    profile.getPicture.mockResolvedValue(null);
    const res = fakeResponse();

    await controller.getPicture(res as never);

    expect(res.status).toHaveBeenCalledWith(404);
    expect(res.send).not.toHaveBeenCalled();
  });

  describe('UpdateGraphTokenDto', () => {
    it('should_trim_the_pasted_token', async () => {
      const { dto, errors } = await validated({
        token: '  IGAA-long-lived-token-0001\n',
      });
      expect(errors).toEqual([]);
      expect(dto.token).toBe('IGAA-long-lived-token-0001');
    });

    it.each([
      ['too short', { token: 'short' }],
      ['too long', { token: 'x'.repeat(1001) }],
      ['whitespace only', { token: ' '.repeat(30) }],
      ['not a string', { token: 12345 }],
      ['missing', {}],
    ])('should_reject_a_token_that_is_%s', async (_label, payload) => {
      const { errors } = await validated(payload);
      expect(errors).toEqual(['token']);
    });

    it('should_reject_unknown_fields', async () => {
      const { errors } = await validated({
        token: 'IGAA-long-lived-token-0001',
        userId: '1',
      });
      expect(errors).toEqual(['userId']);
    });
  });
});
