import { Notification } from '../notifications/notification.entity';
import { PushSubscription } from '../notifications/push-subscription.entity';
import { ConfigModule } from '@nestjs/config';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Test, TestingModule } from '@nestjs/testing';
import { AccountsService } from '../accounts/accounts.service';
import { Account } from '../accounts/entities/account.entity';
import { Cabinet } from '../cabinets/cabinet.entity';
import { OrgPosition } from '../org/entities/org-position.entity';
import { RolePermission } from '../roles/entities/role-permission.entity';
import { Role } from '../roles/entities/role.entity';
import { AppSetting } from '../settings/entities/app-setting.entity';
import { User } from '../users/entities/user.entity';
import { AuthModule } from './auth.module';
import { AuthService } from './auth.service';
import { LoginAttemptLimiter } from './login-attempt-limiter';

// Boots the real AuthModule dependency subgraph — Auth → Accounts/Users plus the
// Instagram/Settings modules AccountsModule pulls in — with only the leaf DB
// repositories and env config stubbed. Its job is to prove the DI graph resolves
// after AuthModule began importing AccountsModule: that the new
// AuthService → AccountsService edge introduces no circular dependency and no
// unresolved provider. `.compile()` instantiates every provider in the graph, so
// its success alone is the proof — AuthService cannot be constructed unless the
// concrete AccountsService is resolvable.
//
// The full-app e2e boot (test/app.e2e-spec.ts → imports AppModule) cannot verify
// this here: app.module also pulls in the WhatsApp module, whose `baileys`
// dependency is ESM-only and the default Jest transform rejects it — a
// pre-existing infra limitation unrelated to this change.
describe('AuthModule wiring', () => {
  let moduleRef: TestingModule;

  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [
            () => ({
              JWT_SECRET: 'test-secret',
              JWT_EXPIRES_IN: '3600',
              CHAT_TG_DIGEST_DELAY_MIN: '5',
            }),
          ],
        }),
        // Глобальный, как в AppModule: карточка сотрудника сообщает чату о
        // пересадке событием.
        EventEmitterModule.forRoot(),
        AuthModule,
      ],
    })
      .overrideProvider(getRepositoryToken(Notification))
      .useValue({})
      .overrideProvider(getRepositoryToken(PushSubscription))
      .useValue({})
      .overrideProvider(getRepositoryToken(Account))
      .useValue({})
      .overrideProvider(getRepositoryToken(OrgPosition))
      .useValue({})
      .overrideProvider(getRepositoryToken(Cabinet))
      .useValue({})
      .overrideProvider(getRepositoryToken(User))
      .useValue({})
      .overrideProvider(getRepositoryToken(AppSetting))
      .useValue({})
      .overrideProvider(getRepositoryToken(Role))
      .useValue({})
      .overrideProvider(getRepositoryToken(RolePermission))
      .useValue({})
      .compile();
  });

  afterAll(async () => {
    await moduleRef?.close();
  });

  it('should_resolve_AuthService_with_the_real_AccountsService_injected', () => {
    const auth = moduleRef.get(AuthService, { strict: false });
    const accounts = moduleRef.get(AccountsService, { strict: false });

    expect(auth).toBeInstanceOf(AuthService);
    expect(accounts).toBeInstanceOf(AccountsService);
  });

  // Лимитер — провайдер модуля без зависимостей конструктора: время приходит
  // параметром методов, иначе Nest не разрешил бы его и модуль не поднялся бы.
  it('should_resolve_the_login_attempt_limiter', () => {
    expect(
      moduleRef.get(LoginAttemptLimiter, { strict: false }),
    ).toBeInstanceOf(LoginAttemptLimiter);
  });
});
