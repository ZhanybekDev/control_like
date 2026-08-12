import { ConfigService } from '@nestjs/config';
import { UnauthorizedException } from '@nestjs/common';
import { UsersService } from '../../users/users.service';
import { User } from '../../users/entities/user.entity';
import { JwtStrategy } from './jwt.strategy';

// Кука живёт до истечения срока, поэтому «отозвать доступ» — это решение на
// стороне сервера, принимаемое на КАЖДОМ запросе. Здесь проверяется именно оно.
describe('JwtStrategy', () => {
  const users = { findById: jest.fn() };
  const config = { getOrThrow: jest.fn().mockReturnValue('test-secret') };

  const strategy = new JwtStrategy(
    config as unknown as ConfigService,
    users as unknown as UsersService,
  );

  const login = (over: Partial<User> = {}): Partial<User> => ({
    id: 7,
    username: 'ivan',
    role: 'user',
    mustChangePassword: false,
    disabledAt: null,
    ...over,
  });

  beforeEach(() => jest.clearAllMocks());

  it('should_pass_an_active_login_through', async () => {
    users.findById.mockResolvedValue(login());

    await expect(
      strategy.validate({ sub: 7, username: 'ivan' }),
    ).resolves.toEqual({
      id: 7,
      username: 'ivan',
      role: 'user',
      mustChangePassword: false,
    });
  });

  it('should_reject_a_token_whose_login_is_gone', async () => {
    users.findById.mockResolvedValue(null);

    await expect(
      strategy.validate({ sub: 7, username: 'ivan' }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  // Удаление сотрудника отключает логин, а не удаляет его (на строку ссылаются
  // задачи). Без этой проверки уже открытая сессия удалённого человека жила бы
  // до истечения куки.
  it('should_reject_a_token_of_a_disabled_login', async () => {
    users.findById.mockResolvedValue(login({ disabledAt: new Date() }));

    await expect(
      strategy.validate({ sub: 7, username: 'ivan' }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });
});
